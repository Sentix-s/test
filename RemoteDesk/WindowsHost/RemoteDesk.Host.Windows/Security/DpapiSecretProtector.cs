using System.Security.Cryptography;
using RemoteDesk.Host.Core.Security;

namespace RemoteDesk.Host.Windows.Security;

/// <summary>DPAPI, CurrentUser scope: only this Windows account on this PC can decrypt.</summary>
public sealed class DpapiSecretProtector : ISecretProtector
{
    private static readonly byte[] Entropy = "RemoteDesk.Host.v1"u8.ToArray();

    public byte[] Protect(byte[] plaintext) =>
        ProtectedData.Protect(plaintext, Entropy, DataProtectionScope.CurrentUser);

    public byte[] Unprotect(byte[] protectedData) =>
        ProtectedData.Unprotect(protectedData, Entropy, DataProtectionScope.CurrentUser);
}
