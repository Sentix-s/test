using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Linq;
using System.Runtime.CompilerServices;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Input;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using RemoteDesk.Host.Core.Core;
using RemoteDesk.Host.Core.Networking;
using RemoteDesk.Host.Core.Settings;
using RemoteDesk.Host.Core.Video;
using RemoteDesk.Host.Windows.Application;
using RemoteDesk.Shared.Crypto;
using RemoteDesk.Shared.Models;

namespace RemoteDesk.Host.Windows.UI;

public abstract class ObservableObject : INotifyPropertyChanged
{
    public event PropertyChangedEventHandler? PropertyChanged;

    protected void Raise([CallerMemberName] string? name = null) => PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(name));

    protected bool Set<T>(ref T field, T value, [CallerMemberName] string? name = null)
    {
        if (EqualityComparer<T>.Default.Equals(field, value)) return false;
        field = value;
        Raise(name);
        return true;
    }
}

public sealed class RelayCommand(Action<object?> execute, Func<object?, bool>? canExecute = null) : ICommand
{
    public event EventHandler? CanExecuteChanged
    {
        add => CommandManager.RequerySuggested += value;
        remove => CommandManager.RequerySuggested -= value;
    }

    public bool CanExecute(object? parameter) => canExecute?.Invoke(parameter) ?? true;

    public void Execute(object? parameter) => execute(parameter);
}

public sealed class SessionItem(RemoteSession session) : ObservableObject
{
    public RemoteSession Session { get; } = session;
    public string ClientName => Session.ClientName;
    public string Via => Session.Via;
    public string State => Session.State switch
    {
        SessionState.Negotiating => "Connecting…",
        SessionState.Authenticating => "Verifying identity…",
        SessionState.AwaitingApproval => "Waiting for your confirmation",
        SessionState.Active => "Controlling this PC",
        _ => "Ended",
    };
    public bool IsActive => Session.State == SessionState.Active;
    public string Duration => (DateTimeOffset.UtcNow - Session.StartedAt).ToString(@"hh\:mm\:ss");
    public string StatsText => Session.Stats is { } s && IsActive
        ? $"{s.Width}×{s.Height} · {s.Fps:F0} fps · {s.BitrateKbps / 1000.0:F1} Mbit/s · {s.Encoder}"
        : "";

    public void Refresh()
    {
        Raise(nameof(ClientName));
        Raise(nameof(State));
        Raise(nameof(IsActive));
        Raise(nameof(Duration));
        Raise(nameof(StatsText));
    }
}

public sealed record DeviceItem(string ClientKey, string Name, string Platform, string DeviceId, string Paired, string LastSeen);

public sealed record HistoryItem(string ClientName, string Via, string When, string Duration, string Reason);

public sealed record EncoderOption(string Id, string Label);

public sealed class MainViewModel : ObservableObject
{
    private readonly HostController _host;
    private readonly Dispatcher _dispatcher;
    private readonly DispatcherTimer _timer;
    private string _page = "overview";
    private BitmapSource? _qrImage;
    private string _lanStatus = "";
    private string _internetStatus = "";
    private bool _lanOk, _internetOk;
    private string _toast = "";

    public MainViewModel(HostController host)
    {
        _host = host;
        _dispatcher = System.Windows.Application.Current.Dispatcher;
        LoadEditableSettings();

        NavigateCommand = new RelayCommand(p => Page = p as string ?? "overview");
        CopyIdCommand = new RelayCommand(_ => { Clipboard.SetText(HostIdRaw); ShowToast("Computer ID copied"); });
        DisconnectAllCommand = new RelayCommand(_ => _ = _host.Runtime.Sessions.DisconnectAllAsync());
        DisconnectCommand = new RelayCommand(p => { if (p is SessionItem s) _ = s.Session.EndAsync("disconnected by host"); });
        RevokeCommand = new RelayCommand(p =>
        {
            if (p is DeviceItem d && Confirm($"Remove “{d.Name}” from trusted devices? It will be disconnected and must be accepted again next time."))
                _host.TrustStore.Revoke(d.ClientKey);
        });
        RevokeAllCommand = new RelayCommand(_ =>
        {
            if (Confirm("Remove all trusted devices? Every phone will be disconnected and must be accepted again."))
                _host.TrustStore.RevokeAll();
        });
        SaveSettingsCommand = new RelayCommand(_ => _ = SaveSettingsAsync());
        RevertSettingsCommand = new RelayCommand(_ => LoadEditableSettings());
        OpenLogsCommand = new RelayCommand(_ => System.Diagnostics.Process.Start("explorer.exe", AppPaths.LogDirectory));
        RegenerateIdCommand = new RelayCommand(_ => RegenerateId());

        _host.Runtime.Sessions.SessionsChanged += () => _dispatcher.BeginInvoke(RefreshSessions);
        _host.Runtime.Internet.StatusChanged += () => _dispatcher.BeginInvoke(RefreshStatus);
        _host.Runtime.StatusChanged += () => _dispatcher.BeginInvoke(() => { RefreshStatus(); RefreshQr(); });
        _host.TrustStore.Changed += _ => _dispatcher.BeginInvoke(RefreshDevices);

        _timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1) };
        _timer.Tick += (_, _) =>
        {
            foreach (var s in Sessions) s.Refresh();
        };
        _timer.Start();

        RefreshStatus();
        RefreshQr();
        RefreshDevices();
        RefreshSessions();
    }

    // ------------------------------------------------------------------ navigation / identity

    public string Page
    {
        get => _page;
        set
        {
            if (Set(ref _page, value))
            {
                Raise(nameof(IsOverview));
                Raise(nameof(IsDevices));
                Raise(nameof(IsSettings));
                if (value == "settings") LoadEditableSettings();
                if (value == "devices") RefreshDevices();
            }
        }
    }

    public bool IsOverview => Page == "overview";
    public bool IsDevices => Page == "devices";
    public bool IsSettings => Page == "settings";

    public string HostIdRaw => _host.Identity.DeviceId;
    public string HostId => DeviceIds.Format(_host.Identity.DeviceId);
    public string DeviceName => _host.SettingsStore.Current.DeviceName;
    public string Version => "v" + (typeof(MainViewModel).Assembly.GetName().Version?.ToString(3) ?? "1.0.0");
    public string? StartupError => _host.StartupError;
    public bool HasStartupError => !string.IsNullOrEmpty(_host.StartupError);

    public BitmapSource? QrImage { get => _qrImage; private set => Set(ref _qrImage, value); }

    private string? _webClientUrl;

    /// <summary>Address of the built-in iPhone web client on this Wi-Fi (null if not available).</summary>
    public string? WebClientUrl { get => _webClientUrl; private set => Set(ref _webClientUrl, value); }

    public string QrCaption => WebClientUrl is null
        ? "Scan with the RemoteDesk app"
        : "Scan with the iPhone camera\nor open " + WebClientUrl + " in Safari";

    public string Toast { get => _toast; private set => Set(ref _toast, value); }

    // ------------------------------------------------------------------ master switch & status

    public bool RemoteAccessEnabled
    {
        get => _host.SettingsStore.Current.RemoteAccessEnabled;
        set
        {
            var s = _host.SettingsStore.Current.Clone();
            if (s.RemoteAccessEnabled == value) return;
            s.RemoteAccessEnabled = value;
            _ = _host.SaveSettingsAsync(s);
            Raise();
            Raise(nameof(AccessText));
        }
    }

    public string AccessText => RemoteAccessEnabled ? "Remote access is on" : "Remote access is off";

    public string LanStatus { get => _lanStatus; private set => Set(ref _lanStatus, value); }
    public string InternetStatus { get => _internetStatus; private set => Set(ref _internetStatus, value); }
    public bool LanOk { get => _lanOk; private set => Set(ref _lanOk, value); }
    public bool InternetOk { get => _internetOk; private set => Set(ref _internetOk, value); }

    public ObservableCollection<SessionItem> Sessions { get; } = [];
    public bool HasSessions => Sessions.Count > 0;
    public bool NoSessions => Sessions.Count == 0;
    public bool IsControlled => Sessions.Any(s => s.IsActive);
    public string ControlledBy => string.Join(", ", Sessions.Where(s => s.IsActive).Select(s => s.ClientName));

    public ObservableCollection<DeviceItem> TrustedDevices { get; } = [];
    public bool NoDevices => TrustedDevices.Count == 0;
    public ObservableCollection<HistoryItem> History { get; } = [];
    public bool NoHistory => History.Count == 0;

    // ------------------------------------------------------------------ commands

    public ICommand NavigateCommand { get; }
    public ICommand CopyIdCommand { get; }
    public ICommand DisconnectAllCommand { get; }
    public ICommand DisconnectCommand { get; }
    public ICommand RevokeCommand { get; }
    public ICommand RevokeAllCommand { get; }
    public ICommand SaveSettingsCommand { get; }
    public ICommand RevertSettingsCommand { get; }
    public ICommand OpenLogsCommand { get; }
    public ICommand RegenerateIdCommand { get; }

    /// <summary>Raised when the "remote control active" state flips (drives the on-screen indicator).</summary>
    public event Action<bool, string>? ControlStateChanged;

    // ------------------------------------------------------------------ editable settings

    private HostSettings _edit = new();

    public string EditDeviceName { get => _edit.DeviceName; set { _edit.DeviceName = value; Raise(); } }
    public bool EditStartWithWindows { get => _edit.StartWithWindows; set { _edit.StartWithWindows = value; Raise(); } }
    public bool EditStartMinimized { get => _edit.StartMinimized; set { _edit.StartMinimized = value; Raise(); } }
    public bool EditShowIndicator { get => _edit.ShowSessionIndicator; set { _edit.ShowSessionIndicator = value; Raise(); } }
    public bool EditLocalAccess { get => _edit.LocalAccessEnabled; set { _edit.LocalAccessEnabled = value; Raise(); } }
    public string EditPort { get => _edit.LocalSignalingPort.ToString(); set { if (int.TryParse(value, out var p)) _edit.LocalSignalingPort = p; Raise(); } }
    public bool EditMdns { get => _edit.MdnsAdvertisementEnabled; set { _edit.MdnsAdvertisementEnabled = value; Raise(); } }
    public bool EditInternet { get => _edit.InternetAccessEnabled; set { _edit.InternetAccessEnabled = value; Raise(); } }
    public string EditServerUrl { get => _edit.SignalingServerUrl; set { _edit.SignalingServerUrl = value; Raise(); } }
    public string EditAccessKey { get => _edit.SignalingAccessKey; set { _edit.SignalingAccessKey = value; Raise(); } }
    public bool EditRelayOnly { get => _edit.RelayOnly; set { _edit.RelayOnly = value; Raise(); } }
    public bool EditCaptureCursor { get => _edit.CaptureCursor; set { _edit.CaptureCursor = value; Raise(); } }
    public bool QualityEconomy { get => _edit.Quality == QualityProfile.Economy; set { if (value) { _edit.Quality = QualityProfile.Economy; RaiseQuality(); } } }
    public bool QualityBalanced { get => _edit.Quality == QualityProfile.Balanced; set { if (value) { _edit.Quality = QualityProfile.Balanced; RaiseQuality(); } } }
    public bool QualityHigh { get => _edit.Quality == QualityProfile.High; set { if (value) { _edit.Quality = QualityProfile.High; RaiseQuality(); } } }
    public bool Fps30 { get => _edit.MaxFps <= 30; set { if (value) { _edit.MaxFps = 30; Raise(); Raise(nameof(Fps60)); } } }
    public bool Fps60 { get => _edit.MaxFps > 30; set { if (value) { _edit.MaxFps = 60; Raise(); Raise(nameof(Fps30)); } } }

    public IReadOnlyList<EncoderOption> EncoderOptions { get; } = BuildEncoderOptions();
    public EncoderOption SelectedEncoder
    {
        get => EncoderOptions.FirstOrDefault(e => e.Id == _edit.PreferredEncoder) ?? EncoderOptions[0];
        set { _edit.PreferredEncoder = value?.Id ?? "auto"; Raise(); }
    }

    private void RaiseQuality()
    {
        Raise(nameof(QualityEconomy));
        Raise(nameof(QualityBalanced));
        Raise(nameof(QualityHigh));
    }

    private void LoadEditableSettings()
    {
        _edit = _host.SettingsStore.Current.Clone();
        foreach (var p in typeof(MainViewModel).GetProperties().Where(p => p.Name.StartsWith("Edit") || p.Name.StartsWith("Quality") || p.Name.StartsWith("Fps")))
            Raise(p.Name);
        Raise(nameof(SelectedEncoder));
    }

    private async Task SaveSettingsAsync()
    {
        try
        {
            await _host.SaveSettingsAsync(_edit.Clone());
            Raise(nameof(DeviceName));
            Raise(nameof(RemoteAccessEnabled));
            RefreshQr();
            ShowToast("Settings saved");
        }
        catch (Exception ex)
        {
            ShowToast("Could not save: " + ex.Message);
        }
    }

    private static IReadOnlyList<EncoderOption> BuildEncoderOptions()
    {
        var labels = new Dictionary<string, string>
        {
            ["h264_nvenc"] = "NVIDIA NVENC",
            ["h264_qsv"] = "Intel Quick Sync",
            ["h264_amf"] = "AMD AMF",
            ["h264_mf"] = "Windows Media Foundation",
            ["libx264"] = "x264 (software)",
            ["libopenh264"] = "OpenH264 (software)",
        };
        var list = new List<EncoderOption> { new("auto", "Automatic (best available)") };
        try
        {
            list.AddRange(FfmpegH264Encoder.AvailableEncoders().Select(e => new EncoderOption(e, labels.GetValueOrDefault(e, e))));
        }
        catch
        {
            // FFmpeg missing: the startup banner explains it
        }
        return list;
    }

    // ------------------------------------------------------------------ refresh

    private void RefreshStatus()
    {
        var s = _host.SettingsStore.Current;
        var rt = _host.Runtime;
        if (!s.RemoteAccessEnabled) { LanStatus = "Off"; LanOk = false; }
        else if (!s.LocalAccessEnabled) { LanStatus = "Disabled in settings"; LanOk = false; }
        else if (rt.LocalError is { } err) { LanStatus = err; LanOk = false; }
        else
        {
            var ip = NetworkInfo.LanAddresses().FirstOrDefault();
            LanStatus = ip is null ? $"Ready · port {rt.Local.Port}" : $"Ready · {ip}:{rt.Local.Port}";
            LanOk = rt.Local.IsRunning;
        }

        (InternetStatus, InternetOk) = rt.Internet.Status switch
        {
            Host.Core.Networking.InternetStatus.Online => ("Online · " + new Uri(s.SignalingServerUrl).Host, true),
            Host.Core.Networking.InternetStatus.Connecting => ("Connecting…", false),
            Host.Core.Networking.InternetStatus.Offline => ("Offline · retrying" + (rt.Internet.StatusDetail is { } d ? $" ({d})" : ""), false),
            Host.Core.Networking.InternetStatus.Rejected => ("Rejected by server: " + rt.Internet.StatusDetail, false),
            _ => (s.InternetAccessEnabled ? "Set a server address in Settings" : "Off", false),
        };
        Raise(nameof(AccessText));
        Raise(nameof(RemoteAccessEnabled));
    }

    private void RefreshQr()
    {
        var s = _host.SettingsStore.Current;
        var lan = NetworkInfo.LanAddresses().ToList();
        var link = PairingLink.Build(_host.Identity.DeviceId, _host.Identity.PublicKeyBase64Url, s.DeviceName,
            lan, s.LocalSignalingPort, s.InternetAccessEnabled ? s.SignalingServerUrl : null);
        if (lan.Count > 0 && _host.Runtime.Local.ServesWebClient)
        {
            WebClientUrl = $"http://{lan[0]}:{s.LocalSignalingPort}";
            QrImage = QrCodeRenderer.Render(PairingLink.BuildWebUrl(link, lan[0], s.LocalSignalingPort));
        }
        else
        {
            WebClientUrl = null;
            QrImage = QrCodeRenderer.Render(link);
        }
        Raise(nameof(QrCaption));
    }

    private void RefreshSessions()
    {
        var wasControlled = IsControlled;
        var current = _host.Runtime.Sessions.Sessions;
        foreach (var gone in Sessions.Where(i => !current.Contains(i.Session)).ToList()) Sessions.Remove(gone);
        foreach (var s in current.Where(s => Sessions.All(i => i.Session != s))) Sessions.Add(new SessionItem(s));
        foreach (var s in Sessions) s.Refresh();
        Raise(nameof(HasSessions));
        Raise(nameof(NoSessions));
        Raise(nameof(IsControlled));
        Raise(nameof(ControlledBy));

        History.Clear();
        foreach (var h in _host.Runtime.Sessions.History.Take(30))
            History.Add(new HistoryItem(h.ClientName, h.Via, h.StartedAt.ToLocalTime().ToString("g"),
                (h.EndedAt - h.StartedAt).ToString(@"hh\:mm\:ss"), h.Reason));
        Raise(nameof(NoHistory));

        if (wasControlled != IsControlled || IsControlled) ControlStateChanged?.Invoke(IsControlled, ControlledBy);
    }

    private void RefreshDevices()
    {
        TrustedDevices.Clear();
        foreach (var d in _host.TrustStore.Devices)
        {
            var id = Base64Url.TryDecode(d.ClientKey, out var k) ? DeviceIds.Format(DeviceIds.FromPublicKey(k)) : "?";
            TrustedDevices.Add(new DeviceItem(d.ClientKey, d.Name, d.Platform, id, d.PairedAt.ToLocalTime().ToString("d"), d.LastSeen.ToLocalTime().ToString("g")));
        }
        Raise(nameof(NoDevices));
    }

    private void RegenerateId()
    {
        if (!Confirm("Create a new computer ID? All phones will have to pair again and the old ID stops working.")) return;
        _host.TrustStore.RevokeAll();
        _host.IdentityStore.Regenerate();
        MessageBox.Show("RemoteDesk will restart to use the new ID.", "RemoteDesk", MessageBoxButton.OK, MessageBoxImage.Information);
        System.Diagnostics.Process.Start(AppPaths.ExecutablePath, "--restart");
        System.Windows.Application.Current.Shutdown();
    }

    private async void ShowToast(string text)
    {
        Toast = text;
        await Task.Delay(2500);
        if (Toast == text) Toast = "";
    }

    private static bool Confirm(string text) =>
        MessageBox.Show(text, "RemoteDesk", MessageBoxButton.YesNo, MessageBoxImage.Warning) == MessageBoxResult.Yes;
}
