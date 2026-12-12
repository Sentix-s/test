using System;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Logging;
using RemoteDesk.Host.Core.Core;
using RemoteDesk.Host.Core.Security;
using RemoteDesk.Host.Core.Settings;
using RemoteDesk.Host.Core.Video;
using RemoteDesk.Host.Windows.InputControl;
using RemoteDesk.Host.Windows.ScreenCapture;
using RemoteDesk.Host.Windows.Security;
using RemoteDesk.Shared.Crypto;

namespace RemoteDesk.Host.Windows.Application;

/// <summary>
/// Composition root of the Windows host: wires the platform services (WGC capture, SendInput,
/// DPAPI, FFmpeg) into the shared <see cref="HostRuntime"/> and exposes it to the UI.
/// </summary>
public sealed class HostController : IPairingApprover, IAsyncDisposable
{
    private readonly FileLoggerProvider _fileLog;

    public HostController()
    {
        _fileLog = new FileLoggerProvider(AppPaths.LogDirectory, LogLevel.Information);
        LoggerFactory = Microsoft.Extensions.Logging.LoggerFactory.Create(b => b.AddProvider(_fileLog).SetMinimumLevel(LogLevel.Debug));
        Log = LoggerFactory.CreateLogger<HostController>();

        var protector = new DpapiSecretProtector();
        SettingsStore = new SettingsStore(AppPaths.DataDirectory, protector);
        var settings = SettingsStore.Load();
        IdentityStore = new HostIdentityStore(AppPaths.DataDirectory, protector);
        Identity = IdentityStore.LoadOrCreate();
        TrustStore = new TrustStore(AppPaths.DataDirectory);

        try
        {
            FfmpegLoader.Initialize();
            Log.LogInformation("FFmpeg {Version}; H.264 encoders: {Encoders}", FfmpegLoader.Version, string.Join(", ", FfmpegH264Encoder.AvailableEncoders()));
        }
        catch (Exception ex)
        {
            StartupError = ex.Message;
            Log.LogError(ex, "FFmpeg could not be loaded");
        }

        Monitors = new WindowsMonitorProvider();
        var services = new HostServices
        {
            Identity = Identity,
            TrustStore = TrustStore,
            PairingApprover = this,
            Settings = () => settings,
            CaptureSourceFactory = () => new WgcCaptureSource(LoggerFactory.CreateLogger<WgcCaptureSource>()),
            EncoderFactory = new FfmpegEncoderFactory(LoggerFactory.CreateLogger<FfmpegEncoderFactory>()),
            Monitors = Monitors,
            InputInjector = new SendInputInjector(LoggerFactory.CreateLogger<SendInputInjector>()),
            LoggerFactory = LoggerFactory,
        };
        Runtime = new HostRuntime(services, settings);
        Log.LogInformation("RemoteDesk host {Version} started, ID {Id}", typeof(HostController).Assembly.GetName().Version, Identity.DeviceId);
    }

    public ILoggerFactory LoggerFactory { get; }
    public ILogger Log { get; }
    public SettingsStore SettingsStore { get; }
    public HostIdentityStore IdentityStore { get; }
    public Ed25519Identity Identity { get; private set; }
    public TrustStore TrustStore { get; }
    public WindowsMonitorProvider Monitors { get; }
    public HostRuntime Runtime { get; }
    public string? StartupError { get; }
    public string LogFile => _fileLog.CurrentFile;

    /// <summary>Set by the UI: shows the confirmation dialog for a new device.</summary>
    public Func<PairingRequest, CancellationToken, Task<bool>>? ApprovalHandler { get; set; }

    public Task StartAsync() => Runtime.ApplyAsync(SettingsStore.Current);

    public async Task SaveSettingsAsync(HostSettings settings)
    {
        SettingsStore.Save(settings);
        AutoStart.Set(settings.StartWithWindows);
        await Runtime.ApplyAsync(SettingsStore.Current);
    }

    public Task<bool> RequestApprovalAsync(PairingRequest request, CancellationToken cancellationToken)
    {
        Log.LogInformation("Pairing request from {Name} ({Id}) via {Via}", request.ClientName, request.ClientDeviceId, request.Via);
        var handler = ApprovalHandler;
        return handler is null ? Task.FromResult(false) : handler(request, cancellationToken);
    }

    public async ValueTask DisposeAsync()
    {
        await Runtime.DisposeAsync();
        LoggerFactory.Dispose();
        _fileLog.Dispose();
    }
}
