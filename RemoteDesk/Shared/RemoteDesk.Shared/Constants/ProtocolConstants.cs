namespace RemoteDesk.Shared.Constants;

/// <summary>
/// Values shared by the Windows host, the signaling server and (mirrored in Dart) the mobile client.
/// Any change here must be mirrored in MobileClient/lib/networking/protocol.dart.
/// </summary>
public static class ProtocolConstants
{
    /// <summary>Wire protocol version. Peers with a different major version refuse to talk.</summary>
    public const int ProtocolVersion = 1;

    /// <summary>DNS-SD service type announced on the LAN through mDNS.</summary>
    public const string MdnsServiceType = "_remotedesk._tcp";

    /// <summary>Default TCP port of the host's built-in LAN signaling endpoint.</summary>
    public const int DefaultLocalSignalingPort = 47800;

    /// <summary>Path of the WebSocket endpoint (both on the host and on the signaling server).</summary>
    public const string WebSocketPath = "/ws";

    /// <summary>Label of the single reliable, ordered WebRTC data channel used for control.</summary>
    public const string ControlChannelLabel = "control";

    /// <summary>Maximum size of a signaling or control message in bytes.</summary>
    public const int MaxMessageBytes = 64 * 1024;

    /// <summary>Maximum length of text sent in one "text" input command.</summary>
    public const int MaxTextInputLength = 2048;

    /// <summary>Domain-separation prefixes for signatures. Never reuse a prefix for another purpose.</summary>
    public const string AuthSignaturePrefix = "RemoteDesk-v1-auth";
    public const string SignalingSignaturePrefix = "RemoteDesk-v1-signal";
    public const string SasPrefix = "RemoteDesk-v1-sas";

    /// <summary>How long the host waits for the user to accept a new device.</summary>
    public static readonly TimeSpan PairingConfirmationTimeout = TimeSpan.FromSeconds(60);

    /// <summary>How long a peer may take to complete the data channel authentication.</summary>
    public static readonly TimeSpan AuthenticationTimeout = TimeSpan.FromSeconds(90);
}
