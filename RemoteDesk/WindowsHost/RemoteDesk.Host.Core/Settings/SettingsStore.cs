using System.Text.Json;
using System.Text.Json.Serialization;
using RemoteDesk.Host.Core.Security;

namespace RemoteDesk.Host.Core.Settings;

/// <summary>
/// Loads and saves <see cref="HostSettings"/>. Secrets inside the settings (the signaling access key)
/// are never written in clear text: they are stored DPAPI-protected next to the JSON file.
/// </summary>
public sealed class SettingsStore(string dataDirectory, ISecretProtector protector)
{
    public static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter() },
    };

    private readonly Lock _lock = new();
    private string SettingsPath => Path.Combine(dataDirectory, "settings.json");
    private string AccessKeyPath => Path.Combine(dataDirectory, "signaling-access-key.bin");

    public event Action<HostSettings>? Changed;

    public HostSettings Current { get; private set; } = new();

    public HostSettings Load()
    {
        lock (_lock)
        {
            Directory.CreateDirectory(dataDirectory);
            HostSettings settings;
            try
            {
                settings = File.Exists(SettingsPath)
                    ? JsonSerializer.Deserialize<HostSettings>(File.ReadAllText(SettingsPath), JsonOptions) ?? new HostSettings()
                    : new HostSettings();
            }
            catch (JsonException)
            {
                // Corrupt file: keep a copy for diagnosis and start from defaults.
                File.Copy(SettingsPath, SettingsPath + ".corrupt", overwrite: true);
                settings = new HostSettings();
            }
            settings.SignalingAccessKey = File.Exists(AccessKeyPath)
                ? TryUnprotect(File.ReadAllBytes(AccessKeyPath))
                : string.Empty;
            settings.Normalize();
            Current = settings;
            return settings.Clone();
        }
    }

    public void Save(HostSettings settings)
    {
        settings.Normalize();
        lock (_lock)
        {
            Directory.CreateDirectory(dataDirectory);
            var onDisk = settings.Clone();
            var secret = onDisk.SignalingAccessKey;
            onDisk.SignalingAccessKey = string.Empty;
            AtomicFile.WriteAllText(SettingsPath, JsonSerializer.Serialize(onDisk, JsonOptions));
            if (string.IsNullOrEmpty(secret))
            {
                if (File.Exists(AccessKeyPath)) File.Delete(AccessKeyPath);
            }
            else
            {
                AtomicFile.WriteAllBytes(AccessKeyPath, protector.Protect(System.Text.Encoding.UTF8.GetBytes(secret)));
            }
            Current = settings.Clone();
        }
        Changed?.Invoke(settings.Clone());
    }

    private string TryUnprotect(byte[] data)
    {
        try
        {
            return System.Text.Encoding.UTF8.GetString(protector.Unprotect(data));
        }
        catch (Exception)
        {
            return string.Empty;
        }
    }
}

public static class AtomicFile
{
    public static void WriteAllText(string path, string content) =>
        WriteAllBytes(path, System.Text.Encoding.UTF8.GetBytes(content));

    public static void WriteAllBytes(string path, byte[] content)
    {
        var tmp = path + ".tmp";
        File.WriteAllBytes(tmp, content);
        File.Move(tmp, path, overwrite: true);
    }
}
