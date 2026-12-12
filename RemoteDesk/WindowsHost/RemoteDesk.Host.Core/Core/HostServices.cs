using Microsoft.Extensions.Logging;
using RemoteDesk.Host.Core.Video;
using RemoteDesk.Host.Core.InputControl;
using RemoteDesk.Host.Core.ScreenCapture;
using RemoteDesk.Host.Core.Security;
using RemoteDesk.Host.Core.Settings;
using RemoteDesk.Shared.Crypto;
using RemoteDesk.Shared.Models;

namespace RemoteDesk.Host.Core.Core;

/// <summary>Everything a session needs from the host, bundled so platform code can plug in its parts.</summary>
public sealed class HostServices
{
    public required Ed25519Identity Identity { get; init; }
    public required TrustStore TrustStore { get; init; }
    public required IPairingApprover PairingApprover { get; init; }
    public required Func<HostSettings> Settings { get; init; }
    public required Func<IScreenCaptureSource> CaptureSourceFactory { get; init; }
    public required IVideoEncoderFactory EncoderFactory { get; init; }
    public required IMonitorProvider Monitors { get; init; }
    public required IInputInjector InputInjector { get; init; }
    public required ILoggerFactory LoggerFactory { get; init; }
    public PairingGuard PairingGuard { get; init; } = new();
    public HostCapabilities Capabilities { get; init; } = new(MultiMonitor: true, UnicodeText: true, Clipboard: false, FileTransfer: false, Audio: false);

    /// <summary>ICE servers learned from the signaling server (STUN/TURN with short-lived credentials).</summary>
    public Func<IReadOnlyList<IceServerConfig>> ServerIceServers { get; init; } = () => [];
}
