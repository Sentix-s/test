using RemoteDesk.Shared.Constants;

namespace RemoteDesk.Shared.Crypto;

/// <summary>Proof of key possession towards the signaling server (prevents squatting on a host ID).</summary>
public static class SignalingAuth
{
    /// <summary>Hosts sign with subject = their host ID, clients with subject = "client".</summary>
    public static string Message(string serverNonce, string subject) =>
        string.Join('|', ProtocolConstants.SignalingSignaturePrefix, serverNonce, subject);
}
