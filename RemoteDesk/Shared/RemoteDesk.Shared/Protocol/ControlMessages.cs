using System.Text.Json.Serialization;
using RemoteDesk.Shared.Models;

namespace RemoteDesk.Shared.Protocol;

/// <summary>
/// Messages carried by the WebRTC "control" data channel (DTLS-encrypted, reliable, ordered).
/// Every message sent by the client carries a strictly increasing <see cref="Seq"/>; the host drops
/// anything that is not newer than the last accepted one (replay / duplication protection on top of
/// what DTLS and SCTP already provide).
/// </summary>
[JsonPolymorphic(TypeDiscriminatorPropertyName = "type", UnknownDerivedTypeHandling = JsonUnknownDerivedTypeHandling.FailSerialization)]
// authentication
[JsonDerivedType(typeof(AuthHello), "auth-hello")]
[JsonDerivedType(typeof(AuthChallenge), "auth-challenge")]
[JsonDerivedType(typeof(AuthResponse), "auth-response")]
[JsonDerivedType(typeof(AuthPending), "auth-pending")]
[JsonDerivedType(typeof(AuthOk), "auth-ok")]
[JsonDerivedType(typeof(AuthDenied), "auth-denied")]
// host -> client
[JsonDerivedType(typeof(HostInfo), "host-info")]
[JsonDerivedType(typeof(HostStats), "host-stats")]
[JsonDerivedType(typeof(SessionEnd), "session-end")]
[JsonDerivedType(typeof(PongControl), "pong")]
// client -> host: input
[JsonDerivedType(typeof(MouseMove), "mouse-move")]
[JsonDerivedType(typeof(MouseMoveRelative), "mouse-rel")]
[JsonDerivedType(typeof(MouseButtonEvent), "mouse-button")]
[JsonDerivedType(typeof(MouseClick), "click")]
[JsonDerivedType(typeof(MouseWheel), "wheel")]
[JsonDerivedType(typeof(KeyEvent), "key")]
[JsonDerivedType(typeof(TextInput), "text")]
[JsonDerivedType(typeof(Shortcut), "shortcut")]
[JsonDerivedType(typeof(ReleaseAll), "release-all")]
// client -> host: session control
[JsonDerivedType(typeof(SetMonitor), "set-monitor")]
[JsonDerivedType(typeof(SetQuality), "set-quality")]
[JsonDerivedType(typeof(RequestKeyFrame), "request-keyframe")]
[JsonDerivedType(typeof(PingControl), "ping")]
[JsonDerivedType(typeof(ClientStats), "client-stats")]
public abstract record ControlMessage
{
    /// <summary>Sender sequence number (client messages). Strictly increasing within a session.</summary>
    public long Seq { get; init; }
}

// ---------------------------------------------------------------- authentication

public sealed record AuthHello(int Protocol, string ClientKey, string ClientName, string ClientNonce) : ControlMessage;

/// <summary>Host proves its identity: Signature = Ed25519_host(Transcript("host", ...)).</summary>
public sealed record AuthChallenge(string HostId, string HostKey, string HostName, string HostNonce, string Signature) : ControlMessage;

/// <summary>Client proves its identity: Signature = Ed25519_client(Transcript("client", ...)).</summary>
public sealed record AuthResponse(string Signature) : ControlMessage;

/// <summary>The device is new; the user has to accept it on the computer. Both screens show the SAS.</summary>
public sealed record AuthPending(int TimeoutSeconds) : ControlMessage;

public sealed record AuthOk(string SessionId) : ControlMessage;

public sealed record AuthDenied(string Reason) : ControlMessage;

// ---------------------------------------------------------------- host -> client

public sealed record HostInfo(
    string HostName,
    IReadOnlyList<MonitorInfo> Monitors,
    int ActiveMonitor,
    QualityProfile Quality,
    string Encoder,
    HostCapabilities Capabilities) : ControlMessage;

public sealed record HostStats(string Encoder, double Fps, int BitrateKbps, int TargetBitrateKbps, int Width, int Height) : ControlMessage;

public sealed record SessionEnd(string Reason) : ControlMessage;

public sealed record PongControl(long T) : ControlMessage;

// ---------------------------------------------------------------- client -> host: input

/// <summary>Absolute pointer position, normalized to the streamed monitor (0..1 on both axes).</summary>
public sealed record MouseMove(double X, double Y) : ControlMessage;

/// <summary>Relative pointer movement in host pixels (trackpad mode, hardware mouse).</summary>
public sealed record MouseMoveRelative(double Dx, double Dy) : ControlMessage;

public sealed record MouseButtonEvent(MouseButton Button, bool Down) : ControlMessage;

/// <summary>A complete click (down+up) at the current position, Count = 1 or 2.</summary>
public sealed record MouseClick(MouseButton Button, int Count) : ControlMessage;

/// <summary>Wheel delta in Windows units (120 = one notch). Positive Dy scrolls up, positive Dx scrolls right.</summary>
public sealed record MouseWheel(int Dx, int Dy) : ControlMessage;

/// <summary>Key press/release identified by its USB HID usage, (page &lt;&lt; 16) | id: 0x00070004 = A, 0x000C00E9 = Volume Up.</summary>
public sealed record KeyEvent(int Usage, bool Down) : ControlMessage;

/// <summary>Unicode text typed on the phone keyboard.</summary>
public sealed record TextInput(string Text) : ControlMessage;

/// <summary>Key combination: presses Usages in order and releases them in reverse (e.g. Ctrl+Shift+Esc).</summary>
public sealed record Shortcut(IReadOnlyList<int> Usages) : ControlMessage;

/// <summary>Releases every key and button the session holds down.</summary>
public sealed record ReleaseAll : ControlMessage;

// ---------------------------------------------------------------- client -> host: session control

public sealed record SetMonitor(int Index) : ControlMessage;

public sealed record SetQuality(QualityProfile Profile) : ControlMessage;

public sealed record RequestKeyFrame : ControlMessage;

public sealed record PingControl(long T) : ControlMessage;

/// <summary>Receiver-side statistics the client measures with getStats(); feeds adaptive bitrate.</summary>
public sealed record ClientStats(double Fps, double RttMs, double LossPercent, double JitterMs, int BitrateKbps) : ControlMessage;
