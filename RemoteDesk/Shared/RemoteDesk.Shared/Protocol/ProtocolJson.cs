using System.Text.Json;
using System.Text.Json.Serialization;
using RemoteDesk.Shared.Constants;

namespace RemoteDesk.Shared.Protocol;

/// <summary>Serializer settings shared by every component that speaks the protocol.</summary>
public static class ProtocolJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        AllowOutOfOrderMetadataProperties = true,
        NumberHandling = JsonNumberHandling.AllowReadingFromString,
        MaxDepth = 16,
    };

    public static string Serialize(SignalMessage message) => JsonSerializer.Serialize(message, Options);

    public static string Serialize(ControlMessage message) => JsonSerializer.Serialize(message, Options);

    /// <summary>Parses a signaling message. Returns null for malformed, oversized or unknown messages.</summary>
    public static SignalMessage? TryParseSignal(string json) => TryParse<SignalMessage>(json);

    /// <summary>Parses a control message. Returns null for malformed, oversized or unknown messages.</summary>
    public static ControlMessage? TryParseControl(string json) => TryParse<ControlMessage>(json);

    private static T? TryParse<T>(string json) where T : class
    {
        if (string.IsNullOrEmpty(json) || json.Length > ProtocolConstants.MaxMessageBytes) return null;
        try
        {
            return JsonSerializer.Deserialize<T>(json, Options);
        }
        catch (JsonException)
        {
            return null;
        }
        catch (NotSupportedException)
        {
            return null;
        }
    }
}
