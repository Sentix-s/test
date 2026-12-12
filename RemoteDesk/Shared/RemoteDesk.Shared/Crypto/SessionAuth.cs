using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using RemoteDesk.Shared.Constants;

namespace RemoteDesk.Shared.Crypto;

/// <summary>
/// Channel-bound mutual authentication run over the WebRTC data channel.
///
/// Both peers sign the same transcript, which contains both nonces, both identity keys and the
/// DTLS certificate fingerprints of the established WebRTC connection. A signaling server (or
/// anyone on the LAN) that swaps SDP to sit in the middle produces a connection whose fingerprints
/// differ from what the honest peer signs, so the signature check fails. The signaling path is
/// therefore never trusted.
/// </summary>
public static partial class SessionAuth
{
    public const int NonceSize = 32;

    public static string NewNonce() => Base64Url.Encode(RandomNumberGenerator.GetBytes(NonceSize));

    /// <summary>
    /// Builds the exact UTF-8 string both sides sign. <paramref name="role"/> is "host" or "client" so
    /// a signature produced by one side can never be replayed as the other side's.
    /// </summary>
    public static string Transcript(
        string role,
        string hostNonce,
        string clientNonce,
        string hostDtlsFingerprint,
        string clientDtlsFingerprint,
        string hostKey,
        string clientKey)
    {
        if (role is not ("host" or "client")) throw new ArgumentException("role must be host or client", nameof(role));
        return string.Join('|',
            ProtocolConstants.AuthSignaturePrefix,
            role,
            hostNonce,
            clientNonce,
            NormalizeFingerprint(hostDtlsFingerprint),
            NormalizeFingerprint(clientDtlsFingerprint),
            hostKey,
            clientKey);
    }

    /// <summary>
    /// Short authentication string shown on both screens during first pairing. Six digits derived
    /// from both identity keys and both DTLS fingerprints: if they match on phone and PC, nobody is
    /// in the middle.
    /// </summary>
    public static string ComputeSas(string hostKey, string clientKey, string hostDtlsFingerprint, string clientDtlsFingerprint)
    {
        var material = string.Join('|',
            ProtocolConstants.SasPrefix,
            hostKey,
            clientKey,
            NormalizeFingerprint(hostDtlsFingerprint),
            NormalizeFingerprint(clientDtlsFingerprint));
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(material));
        var value = BinaryPrimitives.ReadUInt32BigEndian(hash) % 1_000_000u;
        return value.ToString("D6");
    }

    /// <summary>
    /// Normalizes an SDP "a=fingerprint" value ("sha-256 ab:cd:...") to "sha-256 AB:CD:...".
    /// </summary>
    public static string NormalizeFingerprint(string fingerprint)
    {
        var f = fingerprint.Trim();
        if (f.StartsWith("a=fingerprint:", StringComparison.OrdinalIgnoreCase)) f = f["a=fingerprint:".Length..];
        var parts = f.Split(' ', 2, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (parts.Length != 2) throw new FormatException($"Invalid DTLS fingerprint '{fingerprint}'.");
        return parts[0].ToLowerInvariant() + " " + parts[1].ToUpperInvariant();
    }

    /// <summary>Returns the first a=fingerprint value of an SDP blob (session or media level).</summary>
    public static string? ExtractFingerprint(string sdp)
    {
        var m = FingerprintRegex().Match(sdp);
        return m.Success ? NormalizeFingerprint(m.Groups[1].Value) : null;
    }

    [GeneratedRegex(@"a=fingerprint:([^\r\n]+)", RegexOptions.IgnoreCase)]
    private static partial Regex FingerprintRegex();
}
