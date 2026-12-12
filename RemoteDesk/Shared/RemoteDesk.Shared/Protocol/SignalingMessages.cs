using System.Text.Json.Serialization;
using RemoteDesk.Shared.Models;

namespace RemoteDesk.Shared.Protocol;

/// <summary>
/// Messages exchanged over WebSocket, either directly with the host on the LAN or through the
/// signaling server on the Internet. JSON, discriminated by "type". See Documentation/PROTOCOL.md.
/// </summary>
[JsonPolymorphic(TypeDiscriminatorPropertyName = "type", UnknownDerivedTypeHandling = JsonUnknownDerivedTypeHandling.FailSerialization)]
// Session level (client <-> host, possibly relayed)
[JsonDerivedType(typeof(SessionRequest), "session-request")]
[JsonDerivedType(typeof(SdpOffer), "offer")]
[JsonDerivedType(typeof(SdpAnswer), "answer")]
[JsonDerivedType(typeof(IceCandidateMessage), "ice")]
[JsonDerivedType(typeof(SessionReject), "session-reject")]
[JsonDerivedType(typeof(Bye), "bye")]
// Server level (peer <-> signaling server)
[JsonDerivedType(typeof(ServerChallenge), "challenge")]
[JsonDerivedType(typeof(RegisterHost), "register")]
[JsonDerivedType(typeof(Registered), "registered")]
[JsonDerivedType(typeof(ClientHello), "hello")]
[JsonDerivedType(typeof(Welcome), "welcome")]
[JsonDerivedType(typeof(PresenceQuery), "presence-query")]
[JsonDerivedType(typeof(PresenceResult), "presence")]
[JsonDerivedType(typeof(ConnectRequest), "connect")]
[JsonDerivedType(typeof(Connecting), "connecting")]
[JsonDerivedType(typeof(IncomingSession), "incoming")]
[JsonDerivedType(typeof(Relay), "relay")]
[JsonDerivedType(typeof(EndSession), "end")]
[JsonDerivedType(typeof(SessionEnded), "ended")]
[JsonDerivedType(typeof(ErrorMessage), "error")]
[JsonDerivedType(typeof(Ping), "ping")]
[JsonDerivedType(typeof(Pong), "pong")]
public abstract record SignalMessage;

// ---------------------------------------------------------------- session level

/// <summary>Client asks the host to start a WebRTC session. Host answers with an offer.</summary>
public sealed record SessionRequest(int Protocol, string ClientKey, string ClientName, string Platform) : SignalMessage;

public sealed record SdpOffer(string Sdp) : SignalMessage;

public sealed record SdpAnswer(string Sdp) : SignalMessage;

public sealed record IceCandidateMessage(string Candidate, string? SdpMid, int? SdpMLineIndex) : SignalMessage;

public sealed record SessionReject(string Reason) : SignalMessage;

public sealed record Bye(string? Reason) : SignalMessage;

// ---------------------------------------------------------------- server level

/// <summary>First message the server sends on every connection: a nonce to sign.</summary>
public sealed record ServerChallenge(string Nonce, int Protocol) : SignalMessage;

/// <summary>Host registration. Signature = Ed25519(SignalingSignaturePrefix|nonce|hostId).</summary>
public sealed record RegisterHost(string HostId, string PublicKey, string Signature, string Name, string? AccessKey) : SignalMessage;

public sealed record Registered(string HostId, IReadOnlyList<IceServerConfig> IceServers) : SignalMessage;

/// <summary>Client hello. Signature = Ed25519(SignalingSignaturePrefix|nonce|client).</summary>
public sealed record ClientHello(string PublicKey, string Signature, string? AccessKey) : SignalMessage;

public sealed record Welcome(IReadOnlyList<IceServerConfig> IceServers) : SignalMessage;

public sealed record PresenceQuery(IReadOnlyList<string> HostIds) : SignalMessage;

public sealed record PresenceResult(IReadOnlyDictionary<string, bool> Online) : SignalMessage;

public sealed record ConnectRequest(string HostId) : SignalMessage;

public sealed record Connecting(string SessionId, string HostId) : SignalMessage;

/// <summary>Sent to a host when a client wants a session. Payloads follow as <see cref="Relay"/>.</summary>
public sealed record IncomingSession(string SessionId, string ClientKey) : SignalMessage;

/// <summary>Wraps a session-level message routed between the two ends of a session.</summary>
public sealed record Relay(string SessionId, SignalMessage Payload) : SignalMessage;

public sealed record EndSession(string SessionId) : SignalMessage;

public sealed record SessionEnded(string SessionId, string Reason) : SignalMessage;

public sealed record ErrorMessage(string Code, string Message) : SignalMessage;

public sealed record Ping(long T) : SignalMessage;

public sealed record Pong(long T) : SignalMessage;

/// <summary>Well-known error codes in <see cref="ErrorMessage.Code"/>.</summary>
public static class SignalErrorCodes
{
    public const string BadRequest = "bad-request";
    public const string Unauthorized = "unauthorized";
    public const string RateLimited = "rate-limited";
    public const string HostOffline = "host-offline";
    public const string IdInUse = "id-in-use";
    public const string TooManySessions = "too-many-sessions";
    public const string UnknownSession = "unknown-session";
    public const string ProtocolMismatch = "protocol-mismatch";
}
