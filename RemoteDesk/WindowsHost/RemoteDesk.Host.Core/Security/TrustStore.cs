using System.Text.Json;
using RemoteDesk.Host.Core.Settings;

namespace RemoteDesk.Host.Core.Security;

public sealed record TrustedDevice(string ClientKey, string Name, string Platform, DateTimeOffset PairedAt, DateTimeOffset LastSeen);

/// <summary>
/// Devices the user accepted on this computer. Only a device whose key is here can start a session
/// without a confirmation dialog. Removing a device revokes it immediately (active sessions are
/// closed by <see cref="Core.SessionManager"/>).
/// </summary>
public sealed class TrustStore
{
    private readonly string? _path;
    private readonly Lock _lock = new();
    private readonly Dictionary<string, TrustedDevice> _devices = new(StringComparer.Ordinal);

    public TrustStore(string? dataDirectory)
    {
        if (dataDirectory is null) return;
        Directory.CreateDirectory(dataDirectory);
        _path = Path.Combine(dataDirectory, "trusted-devices.json");
        if (!File.Exists(_path)) return;
        try
        {
            foreach (var d in JsonSerializer.Deserialize<List<TrustedDevice>>(File.ReadAllText(_path), SettingsStore.JsonOptions) ?? [])
                _devices[d.ClientKey] = d;
        }
        catch (JsonException)
        {
            File.Copy(_path, _path + ".corrupt", overwrite: true);
        }
    }

    /// <summary>Raised after any change. The argument is the revoked key, or null for additions/updates.</summary>
    public event Action<string?>? Changed;

    public IReadOnlyList<TrustedDevice> Devices
    {
        get { lock (_lock) return _devices.Values.OrderByDescending(d => d.LastSeen).ToList(); }
    }

    public bool IsTrusted(string clientKey)
    {
        lock (_lock) return _devices.ContainsKey(clientKey);
    }

    public TrustedDevice? Find(string clientKey)
    {
        lock (_lock) return _devices.GetValueOrDefault(clientKey);
    }

    public void Add(string clientKey, string name, string platform)
    {
        var now = DateTimeOffset.UtcNow;
        lock (_lock)
        {
            _devices[clientKey] = new TrustedDevice(clientKey, Sanitize(name), Sanitize(platform), now, now);
            Persist();
        }
        Changed?.Invoke(null);
    }

    public void Touch(string clientKey, string name)
    {
        lock (_lock)
        {
            if (!_devices.TryGetValue(clientKey, out var d)) return;
            _devices[clientKey] = d with { LastSeen = DateTimeOffset.UtcNow, Name = Sanitize(name) };
            Persist();
        }
        Changed?.Invoke(null);
    }

    public bool Revoke(string clientKey)
    {
        bool removed;
        lock (_lock)
        {
            removed = _devices.Remove(clientKey);
            if (removed) Persist();
        }
        if (removed) Changed?.Invoke(clientKey);
        return removed;
    }

    public void RevokeAll()
    {
        List<string> keys;
        lock (_lock)
        {
            keys = [.. _devices.Keys];
            _devices.Clear();
            Persist();
        }
        foreach (var k in keys) Changed?.Invoke(k);
    }

    private void Persist()
    {
        if (_path is null) return;
        AtomicFile.WriteAllText(_path, JsonSerializer.Serialize(_devices.Values.ToList(), SettingsStore.JsonOptions));
    }

    private static string Sanitize(string? s)
    {
        var clean = new string((s ?? string.Empty).Where(c => !char.IsControl(c)).ToArray()).Trim();
        return clean.Length > 64 ? clean[..64] : clean;
    }
}
