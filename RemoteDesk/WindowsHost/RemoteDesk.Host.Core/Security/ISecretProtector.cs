namespace RemoteDesk.Host.Core.Security;

/// <summary>
/// Encrypts secrets at rest. The Windows host uses DPAPI (CurrentUser scope), so the identity key
/// and the server access key can only be decrypted by the same Windows user on the same machine.
/// </summary>
public interface ISecretProtector
{
    byte[] Protect(byte[] plaintext);
    byte[] Unprotect(byte[] protectedData);
}

/// <summary>Keeps secrets in memory only (tests, diagnostics). Never persists anything readable.</summary>
public sealed class EphemeralSecretProtector : ISecretProtector
{
    private readonly byte[] _key = System.Security.Cryptography.RandomNumberGenerator.GetBytes(32);

    public byte[] Protect(byte[] plaintext)
    {
        using var aes = new System.Security.Cryptography.AesGcm(_key, 16);
        var nonce = System.Security.Cryptography.RandomNumberGenerator.GetBytes(12);
        var cipher = new byte[plaintext.Length];
        var tag = new byte[16];
        aes.Encrypt(nonce, plaintext, cipher, tag);
        return [.. nonce, .. tag, .. cipher];
    }

    public byte[] Unprotect(byte[] protectedData)
    {
        using var aes = new System.Security.Cryptography.AesGcm(_key, 16);
        var nonce = protectedData.AsSpan(0, 12);
        var tag = protectedData.AsSpan(12, 16);
        var cipher = protectedData.AsSpan(28);
        var plain = new byte[cipher.Length];
        aes.Decrypt(nonce, cipher, tag, plain);
        return plain;
    }
}
