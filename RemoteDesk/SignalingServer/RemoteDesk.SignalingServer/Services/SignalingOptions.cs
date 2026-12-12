namespace RemoteDesk.SignalingServer.Services;

public sealed class SignalingOptions
{
    public const string Section = "Signaling";

    /// <summary>
    /// Optional shared secret every host and client must present. Leave empty for an open server
    /// (identity keys still protect host IDs and the data channel auth still protects sessions).
    /// </summary>
    public string AccessKey { get; set; } = string.Empty;

    public int MaxSessionsPerHost { get; set; } = 4;
    public int MaxConnectionsPerIpPerMinute { get; set; } = 30;
    public double MessagesPerSecond { get; set; } = 40;
    public int MessageBurst { get; set; } = 120;
    public int ConnectAttemptsPerMinute { get; set; } = 12;
    public int AuthTimeoutSeconds { get; set; } = 10;
    public bool TrustForwardedHeaders { get; set; }

    public List<string> StunUrls { get; set; } = [];
    public List<string> TurnUrls { get; set; } = [];

    /// <summary>coturn "static-auth-secret" (use-auth-secret / TURN REST API). Empty disables TURN.</summary>
    public string TurnSecret { get; set; } = string.Empty;

    public int TurnCredentialTtlMinutes { get; set; } = 720;
}
