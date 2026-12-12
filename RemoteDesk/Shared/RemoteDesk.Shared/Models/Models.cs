using System.Text.Json.Serialization;

namespace RemoteDesk.Shared.Models;

[JsonConverter(typeof(JsonStringEnumConverter<MouseButton>))]
public enum MouseButton
{
    [JsonStringEnumMemberName("left")] Left,
    [JsonStringEnumMemberName("right")] Right,
    [JsonStringEnumMemberName("middle")] Middle,
    [JsonStringEnumMemberName("x1")] X1,
    [JsonStringEnumMemberName("x2")] X2,
}

[JsonConverter(typeof(JsonStringEnumConverter<QualityProfile>))]
public enum QualityProfile
{
    [JsonStringEnumMemberName("economy")] Economy,
    [JsonStringEnumMemberName("balanced")] Balanced,
    [JsonStringEnumMemberName("high")] High,
}

/// <summary>One display of the host, in physical pixels of the virtual desktop.</summary>
public sealed record MonitorInfo(int Index, string Name, int X, int Y, int Width, int Height, bool Primary);

/// <summary>An ICE server as handed to RTCPeerConnection (urls + optional TURN credentials).</summary>
public sealed record IceServerConfig(IReadOnlyList<string> Urls, string? Username = null, string? Credential = null);

/// <summary>Optional features a host build supports. Lets new clients light up features safely.</summary>
public sealed record HostCapabilities(bool MultiMonitor, bool UnicodeText, bool Clipboard, bool FileTransfer, bool Audio);
