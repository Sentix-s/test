using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;
using RemoteDesk.Shared.Models;

namespace RemoteDesk.SignalingServer.Services;

/// <summary>
/// Builds the ICE server list handed to peers after they authenticate. TURN credentials are
/// short-lived and derived with the TURN REST API scheme understood by coturn
/// (username = "expiry:subject", credential = base64(HMAC-SHA1(secret, username))), so any coturn
/// (or compatible) deployment works and no long-term TURN password ever leaves the server.
/// </summary>
public sealed class IceServerProvider(IOptions<SignalingOptions> options, TimeProvider time)
{
    public IReadOnlyList<IceServerConfig> GetIceServers(string subject)
    {
        var o = options.Value;
        var list = new List<IceServerConfig>();
        if (o.StunUrls.Count > 0) list.Add(new IceServerConfig(o.StunUrls.ToArray()));
        if (o.TurnUrls.Count > 0 && !string.IsNullOrEmpty(o.TurnSecret))
        {
            var (user, credential) = CreateTurnCredential(o.TurnSecret, subject, TimeSpan.FromMinutes(o.TurnCredentialTtlMinutes), time.GetUtcNow());
            list.Add(new IceServerConfig(o.TurnUrls.ToArray(), user, credential));
        }
        return list;
    }

    public static (string Username, string Credential) CreateTurnCredential(string secret, string subject, TimeSpan ttl, DateTimeOffset now)
    {
        var expiry = now.Add(ttl).ToUnixTimeSeconds();
        var username = $"{expiry}:{subject}";
        using var hmac = new HMACSHA1(Encoding.UTF8.GetBytes(secret));
        var credential = Convert.ToBase64String(hmac.ComputeHash(Encoding.UTF8.GetBytes(username)));
        return (username, credential);
    }
}
