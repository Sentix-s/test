using Microsoft.Extensions.Logging;
using RemoteDesk.Host.Core.Networking;
using RemoteDesk.Host.Core.Settings;

namespace RemoteDesk.Host.Core.Core;

/// <summary>
/// Top-level host engine shared by the Windows app and the automated tests: applies settings by
/// starting/stopping the LAN endpoint, mDNS announcement and Internet registration.
/// </summary>
public sealed class HostRuntime : IAsyncDisposable
{
    private readonly HostServices _services;
    private readonly ILogger _log;
    private readonly SemaphoreSlim _applyLock = new(1, 1);
    private HostSettings _settings;

    public HostRuntime(HostServices services, HostSettings initialSettings)
    {
        _settings = initialSettings.Clone();
        var settingsGetter = () => _settings;
        _services = new HostServices
        {
            Identity = services.Identity,
            TrustStore = services.TrustStore,
            PairingApprover = services.PairingApprover,
            Settings = settingsGetter,
            CaptureSourceFactory = services.CaptureSourceFactory,
            EncoderFactory = services.EncoderFactory,
            Monitors = services.Monitors,
            InputInjector = services.InputInjector,
            LoggerFactory = services.LoggerFactory,
            PairingGuard = services.PairingGuard,
            Capabilities = services.Capabilities,
            ServerIceServers = () => Internet?.IceServers ?? [],
        };
        _log = services.LoggerFactory.CreateLogger<HostRuntime>();
        Sessions = new SessionManager(_services);
        Local = new LocalSignalingServer(Sessions, () => HostInfoDocument.From(_services.Identity, _settings.DeviceName), services.LoggerFactory);
        Mdns = new MdnsAdvertiser(services.LoggerFactory);
        Internet = new RemoteSignalingClient(Sessions, _services.Identity, services.LoggerFactory);
    }

    public SessionManager Sessions { get; }
    public LocalSignalingServer Local { get; }
    public MdnsAdvertiser Mdns { get; }
    public RemoteSignalingClient Internet { get; }
    public HostServices Services => _services;
    public HostSettings Settings => _settings.Clone();
    public string? LocalError { get; private set; }

    public event Action? StatusChanged;

    /// <summary>Applies new settings: (re)starts or stops each network component as needed.</summary>
    public async Task ApplyAsync(HostSettings settings)
    {
        await _applyLock.WaitAsync();
        try
        {
            var old = _settings;
            _settings = settings.Clone();
            var enabled = settings.RemoteAccessEnabled;

            if (!enabled) await Sessions.DisconnectAllAsync("remote access turned off");

            // LAN endpoint
            var wantLocal = enabled && settings.LocalAccessEnabled;
            if (!wantLocal || Local.Port != settings.LocalSignalingPort) await Local.StopAsync();
            if (wantLocal && !Local.IsRunning)
            {
                try
                {
                    await Local.StartAsync(settings.LocalSignalingPort);
                    LocalError = null;
                }
                catch (Exception ex)
                {
                    LocalError = $"Port {settings.LocalSignalingPort} unavailable: {ex.Message}";
                    _log.LogError(ex, "Could not start LAN signaling");
                }
            }

            // mDNS
            var wantMdns = wantLocal && Local.IsRunning && settings.MdnsAdvertisementEnabled;
            if (!wantMdns || old.DeviceName != settings.DeviceName || !Mdns.IsRunning)
            {
                Mdns.Stop();
                if (wantMdns)
                    Mdns.Start(settings.DeviceName, (ushort)Local.Port, HostInfoDocument.From(_services.Identity, settings.DeviceName));
            }

            // Internet
            var wantInternet = enabled && settings.InternetAccessEnabled && !string.IsNullOrWhiteSpace(settings.SignalingServerUrl);
            var internetChanged = old.SignalingServerUrl != settings.SignalingServerUrl ||
                                  old.SignalingAccessKey != settings.SignalingAccessKey ||
                                  old.DeviceName != settings.DeviceName;
            if (!wantInternet) Internet.Stop();
            else if (internetChanged || Internet.Status == InternetStatus.Disabled)
                Internet.Start(settings.SignalingServerUrl.Trim(), settings.SignalingAccessKey, settings.DeviceName);
        }
        finally
        {
            _applyLock.Release();
        }
        StatusChanged?.Invoke();
    }

    public async ValueTask DisposeAsync()
    {
        await Sessions.DisposeAsync();
        await Internet.DisposeAsync();
        Mdns.Dispose();
        await Local.DisposeAsync();
    }
}
