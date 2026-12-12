using System.Buffers.Binary;
using System.Security.Cryptography;

namespace RemoteDesk.Shared.Crypto;

/// <summary>Human friendly device IDs derived from an Ed25519 public key.</summary>
public static class DeviceIds
{
    /// <summary>9 decimal digits derived from SHA-256(publicKey). Example: "482913027".</summary>
    public static string FromPublicKey(ReadOnlySpan<byte> publicKey)
    {
        Span<byte> hash = stackalloc byte[32];
        SHA256.HashData(publicKey, hash);
        var value = BinaryPrimitives.ReadUInt64BigEndian(hash) % 1_000_000_000UL;
        return value.ToString("D9");
    }

    public static bool Matches(string deviceId, ReadOnlySpan<byte> publicKey) =>
        Normalize(deviceId) == FromPublicKey(publicKey);

    /// <summary>Removes spaces/dashes a user may type ("482 913 027" → "482913027").</summary>
    public static string Normalize(string? deviceId) =>
        new((deviceId ?? string.Empty).Where(char.IsAsciiDigit).ToArray());

    public static bool IsValid(string? deviceId) => Normalize(deviceId).Length == 9;

    /// <summary>"482913027" → "482 913 027".</summary>
    public static string Format(string deviceId)
    {
        var d = Normalize(deviceId);
        return d.Length == 9 ? $"{d[..3]} {d[3..6]} {d[6..]}" : d;
    }
}
