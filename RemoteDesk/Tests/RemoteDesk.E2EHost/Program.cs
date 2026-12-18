// Headless RemoteDesk host used by the automated end-to-end tests (Linux CI, no desktop):
// the real HostRuntime (LAN signaling, Internet signaling, WebRTC, H.264 encoder, auth, pairing)
// with a synthetic screen and an input injector that prints what it would inject.
using System.Text.Json;
using Microsoft.Extensions.Logging;
using RemoteDesk.Host.Core.Core;
using RemoteDesk.Host.Core.InputControl;
using RemoteDesk.Host.Core.ScreenCapture;
using RemoteDesk.Host.Core.Security;
using RemoteDesk.Host.Core.Settings;
using RemoteDesk.Host.Core.Video;
using RemoteDesk.Shared.Models;

var opts = args.Select((a, i) => (a, i)).Where(x => x.a.StartsWith("--"))
    .ToDictionary(x => x.a[2..], x => x.i + 1 < args.Length && !args[x.i + 1].StartsWith("--") ? args[x.i + 1] : "true");
var port = int.Parse(opts.GetValueOrDefault("port", "47900"));
var dataDir = opts.GetValueOrDefault("data", Path.Combine(Path.GetTempPath(), "remotedesk-e2e-" + port));
var approve = opts.GetValueOrDefault("approve", "yes"); // yes | no
var server = opts.GetValueOrDefault("server", "");

using var loggerFactory = LoggerFactory.Create(b => b
    .AddSimpleConsole(o => { o.SingleLine = true; o.TimestampFormat = "HH:mm:ss.fff "; })
    .SetMinimumLevel(opts.ContainsKey("verbose") ? LogLevel.Debug : LogLevel.Information));

var protector = new EphemeralSecretProtector();
var identity = new HostIdentityStore(dataDir, protector).LoadOrCreate();
var trust = new TrustStore(dataDir);
var monitors = new FixedMonitors([new MonitorInfo(0, "Synthetic 1", 0, 0, 1280, 720, true), new MonitorInfo(1, "Synthetic 2", 1280, 0, 1024, 768, false)]);
var injector = new PrintingInjector();

var services = new HostServices
{
    Identity = identity,
    TrustStore = trust,
    PairingApprover = new ConsoleApprover(approve == "yes"),
    Settings = () => new HostSettings(),
    CaptureSourceFactory = () => new SyntheticCaptureSource(30),
    EncoderFactory = new FfmpegEncoderFactory(),
    Monitors = monitors,
    InputInjector = injector,
    LoggerFactory = loggerFactory,
};

var settings = new HostSettings
{
    DeviceName = "E2E Host",
    LocalSignalingPort = port,
    MdnsAdvertisementEnabled = opts.ContainsKey("mdns"),
    InternetAccessEnabled = server.Length > 0,
    SignalingServerUrl = server,
    SignalingAccessKey = opts.GetValueOrDefault("access-key", ""),
    PreferredEncoder = "libx264",
    MaxFps = 30,
};

await using var runtime = new HostRuntime(services, settings);
runtime.Sessions.SessionsChanged += () =>
{
    foreach (var s in runtime.Sessions.Sessions) Emit(new { evt = "session", id = s.Id, state = s.State.ToString(), client = s.ClientName, via = s.Via });
};
runtime.Internet.StatusChanged += () => Emit(new { evt = "internet", status = runtime.Internet.Status.ToString(), detail = runtime.Internet.StatusDetail });
if (opts.TryGetValue("webclient", out var webRoot)) runtime.Local.WebClientPath = webRoot;
await runtime.ApplyAsync(settings);
Emit(new { evt = "ready", hostId = identity.DeviceId, hostKey = identity.PublicKeyBase64Url, port });

var quit = new TaskCompletionSource();
Console.CancelKeyPress += (_, e) => { e.Cancel = true; quit.TrySetResult(); };
_ = Task.Run(async () =>
{
    // stdin commands: "revoke-all", "disconnect", "quit"
    while (await Console.In.ReadLineAsync() is { } line)
    {
        switch (line.Trim())
        {
            case "revoke-all": trust.RevokeAll(); Emit(new { evt = "revoked" }); break;
            case "disconnect": await runtime.Sessions.DisconnectAllAsync(); break;
            case "stats":
                foreach (var s in runtime.Sessions.Sessions) Emit(new { evt = "stats", s.Stats });
                break;
            case "quit": quit.TrySetResult(); return;
        }
    }
});
await quit.Task;

static void Emit(object o)
{
    lock (Console.Out) Console.WriteLine("@@" + JsonSerializer.Serialize(o));
}

sealed class FixedMonitors(IReadOnlyList<MonitorInfo> list) : IMonitorProvider
{
    public IReadOnlyList<MonitorInfo> GetMonitors() => list;
}

sealed class ConsoleApprover(bool accept) : IPairingApprover
{
    public async Task<bool> RequestApprovalAsync(PairingRequest r, CancellationToken ct)
    {
        Console.WriteLine("@@" + JsonSerializer.Serialize(new { evt = "pairing", r.ClientName, r.Sas, r.ClientDeviceId, r.Via }));
        await Task.Delay(300, ct);
        return accept;
    }
}

sealed class PrintingInjector : IInputInjector
{
    static void E(object o) { lock (Console.Out) Console.WriteLine("@@" + JsonSerializer.Serialize(o)); }
    public void MoveAbsolute(int x, int y) => E(new { evt = "input", kind = "abs", x, y });
    public void MoveRelative(int dx, int dy) => E(new { evt = "input", kind = "rel", dx, dy });
    public void Button(MouseButton b, bool down) => E(new { evt = "input", kind = "button", button = b.ToString(), down });
    public void Wheel(int dx, int dy) => E(new { evt = "input", kind = "wheel", dx, dy });
    public void Key(KeyMapping k, bool down) => E(new { evt = "input", kind = "key", sc = k.ScanCode, ext = k.Extended, vk = k.VirtualKey, down });
    public void Unicode(char c, bool down) => E(new { evt = "input", kind = "unicode", ch = c.ToString(), down });
}
