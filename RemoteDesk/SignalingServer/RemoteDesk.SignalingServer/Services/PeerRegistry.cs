using System.Collections.Concurrent;
using System.Security.Cryptography;
using RemoteDesk.Shared.Crypto;
using RemoteDesk.SignalingServer.Connections;

namespace RemoteDesk.SignalingServer.Services;

public sealed record RelaySession(string SessionId, PeerSocket Host, PeerSocket Client);

/// <summary>In-memory registry of online hosts and active relay sessions.</summary>
public sealed class PeerRegistry
{
    private readonly ConcurrentDictionary<string, PeerSocket> _hosts = new();
    private readonly ConcurrentDictionary<string, RelaySession> _sessions = new();

    public int HostCount => _hosts.Count;
    public int SessionCount => _sessions.Count;

    /// <summary>
    /// Registers a host. A host ID is derived from its key, so the only legitimate "conflict" is the
    /// same machine reconnecting: the newer connection replaces the old one.
    /// </summary>
    public PeerSocket? RegisterHost(PeerSocket host)
    {
        PeerSocket? previous = null;
        _hosts.AddOrUpdate(host.Identity, host, (_, old) =>
        {
            previous = old;
            return host;
        });
        return previous;
    }

    public bool IsOnline(string hostId) => _hosts.ContainsKey(DeviceIds.Normalize(hostId));

    public PeerSocket? FindHost(string hostId) =>
        _hosts.TryGetValue(DeviceIds.Normalize(hostId), out var h) ? h : null;

    public int CountSessionsForHost(PeerSocket host) => _sessions.Values.Count(s => s.Host == host);

    public RelaySession CreateSession(PeerSocket host, PeerSocket client)
    {
        var id = Base64Url.Encode(RandomNumberGenerator.GetBytes(16));
        var session = new RelaySession(id, host, client);
        _sessions[id] = session;
        return session;
    }

    public RelaySession? GetSession(string sessionId) =>
        _sessions.TryGetValue(sessionId, out var s) ? s : null;

    public RelaySession? RemoveSession(string sessionId) =>
        _sessions.TryRemove(sessionId, out var s) ? s : null;

    /// <summary>Removes a disconnected peer and returns the sessions it took part in.</summary>
    public IReadOnlyList<RelaySession> RemovePeer(PeerSocket peer)
    {
        if (peer.Role == PeerRole.Host)
        {
            // Only remove the mapping if it still points at this connection (not at a replacement).
            _hosts.TryRemove(new KeyValuePair<string, PeerSocket>(peer.Identity, peer));
        }
        var ended = _sessions.Values.Where(s => s.Host == peer || s.Client == peer).ToList();
        foreach (var s in ended) _sessions.TryRemove(s.SessionId, out _);
        return ended;
    }
}
