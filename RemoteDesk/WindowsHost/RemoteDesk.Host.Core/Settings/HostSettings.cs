using RemoteDesk.Shared.Constants;
using RemoteDesk.Shared.Models;

namespace RemoteDesk.Host.Core.Settings;

/// <summary>User-editable host configuration, persisted as JSON in %AppData%\RemoteDesk\settings.json.</summary>
public sealed class HostSettings
{
    /// <summary>Master switch. When false, nothing listens and no session can start.</summary>
    public bool RemoteAccessEnabled { get; set; } = true;

    public string DeviceName { get; set; } = Environment.MachineName;

    // --- LAN
    public bool LocalAccessEnabled { get; set; } = true;
    public int LocalSignalingPort { get; set; } = ProtocolConstants.DefaultLocalSignalingPort;
    public bool MdnsAdvertisementEnabled { get; set; } = true;

    // --- Internet
    public bool InternetAccessEnabled { get; set; }
    /// <summary>wss://your-server.example.com/ws</summary>
    public string SignalingServerUrl { get; set; } = string.Empty;
    /// <summary>Optional server access key (stored DPAPI-protected, see <see cref="SettingsStore"/>).</summary>
    public string SignalingAccessKey { get; set; } = string.Empty;
    /// <summary>Extra ICE servers (used in addition to those supplied by the signaling server).</summary>
    public List<IceServerConfig> CustomIceServers { get; set; } = [];
    /// <summary>Force all media through TURN (privacy: hides the host's IP from the phone).</summary>
    public bool RelayOnly { get; set; }

    // --- Streaming
    public QualityProfile Quality { get; set; } = QualityProfile.Balanced;
    public int MaxFps { get; set; } = 60;
    /// <summary>"auto" or an FFmpeg encoder name (h264_nvenc, h264_qsv, h264_amf, h264_mf, libx264, libopenh264).</summary>
    public string PreferredEncoder { get; set; } = "auto";
    public bool CaptureCursor { get; set; } = true;
    public int DefaultMonitor { get; set; }

    // --- Sessions
    public int MaxConcurrentSessions { get; set; } = 1;
    public bool ShowSessionIndicator { get; set; } = true;

    // --- Windows integration
    public bool StartWithWindows { get; set; } = true;
    public bool StartMinimized { get; set; } = true;

    public HostSettings Clone() =>
        System.Text.Json.JsonSerializer.Deserialize<HostSettings>(
            System.Text.Json.JsonSerializer.Serialize(this, SettingsStore.JsonOptions), SettingsStore.JsonOptions)!;

    /// <summary>Clamps values a hand-edited file could break.</summary>
    public void Normalize()
    {
        if (LocalSignalingPort is < 1024 or > 65535) LocalSignalingPort = ProtocolConstants.DefaultLocalSignalingPort;
        MaxFps = Math.Clamp(MaxFps, 5, 120);
        MaxConcurrentSessions = Math.Clamp(MaxConcurrentSessions, 1, 4);
        if (string.IsNullOrWhiteSpace(DeviceName)) DeviceName = Environment.MachineName;
        if (DeviceName.Length > 64) DeviceName = DeviceName[..64];
        if (string.IsNullOrWhiteSpace(PreferredEncoder)) PreferredEncoder = "auto";
    }
}
