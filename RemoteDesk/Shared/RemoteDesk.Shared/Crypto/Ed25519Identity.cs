using System.Security.Cryptography;
using Org.BouncyCastle.Crypto.Parameters;
using Org.BouncyCastle.Crypto.Signers;

namespace RemoteDesk.Shared.Crypto;

/// <summary>
/// A long-term Ed25519 identity (host or client). The public key is the identity;
/// the 9-digit device ID shown to users is derived from it, so an ID cannot be claimed
/// without the matching private key.
/// </summary>
public sealed class Ed25519Identity
{
    public const int KeySize = 32;
    public const int SignatureSize = 64;

    private readonly Ed25519PrivateKeyParameters _privateKey;

    private Ed25519Identity(Ed25519PrivateKeyParameters privateKey)
    {
        _privateKey = privateKey;
        PublicKey = privateKey.GeneratePublicKey().GetEncoded();
    }

    public byte[] PublicKey { get; }

    public string PublicKeyBase64Url => Base64Url.Encode(PublicKey);

    public string DeviceId => DeviceIds.FromPublicKey(PublicKey);

    public static Ed25519Identity Generate()
    {
        var seed = RandomNumberGenerator.GetBytes(KeySize);
        try
        {
            return FromSeed(seed);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(seed);
        }
    }

    public static Ed25519Identity FromSeed(ReadOnlySpan<byte> seed)
    {
        if (seed.Length != KeySize) throw new ArgumentException("Ed25519 seed must be 32 bytes.", nameof(seed));
        return new Ed25519Identity(new Ed25519PrivateKeyParameters(seed.ToArray(), 0));
    }

    /// <summary>The 32-byte private seed. Callers must protect it (DPAPI / Keychain) before persisting.</summary>
    public byte[] ExportSeed() => _privateKey.GetEncoded();

    public byte[] Sign(ReadOnlySpan<byte> message)
    {
        var signer = new Ed25519Signer();
        signer.Init(true, _privateKey);
        var data = message.ToArray();
        signer.BlockUpdate(data, 0, data.Length);
        return signer.GenerateSignature();
    }

    public byte[] Sign(string message) => Sign(System.Text.Encoding.UTF8.GetBytes(message));

    public static bool Verify(ReadOnlySpan<byte> publicKey, ReadOnlySpan<byte> message, ReadOnlySpan<byte> signature)
    {
        if (publicKey.Length != KeySize || signature.Length != SignatureSize) return false;
        try
        {
            var verifier = new Ed25519Signer();
            verifier.Init(false, new Ed25519PublicKeyParameters(publicKey.ToArray(), 0));
            var data = message.ToArray();
            verifier.BlockUpdate(data, 0, data.Length);
            return verifier.VerifySignature(signature.ToArray());
        }
        catch (ArgumentException)
        {
            return false;
        }
    }

    public static bool Verify(string publicKeyB64, string message, string signatureB64)
    {
        if (!Base64Url.TryDecode(publicKeyB64, out var key) || !Base64Url.TryDecode(signatureB64, out var sig)) return false;
        return Verify(key, System.Text.Encoding.UTF8.GetBytes(message), sig);
    }
}
