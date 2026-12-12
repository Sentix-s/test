using RemoteDesk.Shared.Protocol;

namespace RemoteDesk.Host.Core.Networking;

/// <summary>
/// A bidirectional signaling path to one client: a direct WebSocket on the LAN, or a session
/// relayed by the Internet signaling server. Not trusted: it only carries SDP and ICE candidates.
/// </summary>
public interface ISignalingChannel
{
    /// <summary>"LAN 192.168.1.23" or "Internet".</summary>
    string Description { get; }

    bool IsLocal { get; }

    Task SendAsync(SignalMessage message);

    event Action<SignalMessage>? MessageReceived;

    event Action? Closed;

    Task CloseAsync();
}
