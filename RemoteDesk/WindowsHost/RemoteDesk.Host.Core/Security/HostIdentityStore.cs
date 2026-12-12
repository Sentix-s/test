using RemoteDesk.Shared.Crypto;

namespace RemoteDesk.Host.Core.Security;

/// <summary>
/// Persists the host's Ed25519 identity. The 32-byte seed is encrypted with <see cref="ISecretProtector"/>
/// (DPAPI on Windows). Deleting the file gives the computer a new ID and invalidates every pairing.
/// </summary>
public sealed class HostIdentityStore(string dataDirectory, ISecretProtector protector)
{
    private string KeyPath => Path.Combine(dataDirectory, "identity.key");

    public Ed25519Identity LoadOrCreate()
    {
        Directory.CreateDirectory(dataDirectory);
        if (File.Exists(KeyPath))
        {
            try
            {
                var seed = protector.Unprotect(File.ReadAllBytes(KeyPath));
                try
                {
                    return Ed25519Identity.FromSeed(seed);
                }
                finally
                {
                    System.Security.Cryptography.CryptographicOperations.ZeroMemory(seed);
                }
            }
            catch (Exception ex) when (ex is System.Security.Cryptography.CryptographicException or ArgumentException)
            {
                // Unreadable (profile copied to another machine/user). Keep it and create a new identity.
                File.Move(KeyPath, KeyPath + ".unreadable-" + DateTime.UtcNow.ToString("yyyyMMddHHmmss"), overwrite: true);
            }
        }
        return Regenerate();
    }

    /// <summary>Creates a new identity (new computer ID). All phones must pair again.</summary>
    public Ed25519Identity Regenerate()
    {
        Directory.CreateDirectory(dataDirectory);
        var identity = Ed25519Identity.Generate();
        var seed = identity.ExportSeed();
        try
        {
            Settings.AtomicFile.WriteAllBytes(KeyPath, protector.Protect(seed));
        }
        finally
        {
            System.Security.Cryptography.CryptographicOperations.ZeroMemory(seed);
        }
        return identity;
    }
}
