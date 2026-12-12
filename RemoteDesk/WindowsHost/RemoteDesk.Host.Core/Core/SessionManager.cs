using Microsoft.Extensions.Logging;
using RemoteDesk.Host.Core.Networking;
using RemoteDesk.Shared.Constants;
using RemoteDesk.Shared.Crypto;
using RemoteDesk.Shared.Protocol;

namespace RemoteDesk.Host.Core.Core;

public sealed record SessionHistoryEntry(string ClientName, string ClientKey, string Via, DateTimeOffset StartedAt, DateTimeOffset EndedAt, string Reason);

/// <summary>
/// Accepts signaling channels (LAN or Internet), enforces the master switch and the session limit,
/// and owns all live <see cref="RemoteSession"/>s. Revoking a device ends its sessions immediately.
/// </summary>
public sealed class SessionManager : IAsyncDisposable
{
    private readonly HostServices _host;
    private readonly ILogger _log;
    private readonly Lock _lock = new();
    private readonly List<RemoteSession> _sessions = [];
    private readonly List<SessionHistoryEntry> _history = [];

    public SessionManager(HostServices host)
    {
        _host = host;
        _log = host.LoggerFactory.CreateLogger<SessionManager>();
        _host.TrustStore.Changed += revokedKey =>
        {
            if (revokedKey is not null) _ = EndSessionsOfAsync(revokedKey, "access revoked");
        };
    }

    /// <summary>Raised whenever a session starts, changes state or ends.</summary>
    public event Action? SessionsChanged;

    public IReadOnlyList<RemoteSession> Sessions
    {
        get { lock (_lock) return [.. _sessions]; }
    }

    public IReadOnlyList<SessionHistoryEntry> History
    {
        get { lock (_lock) return [.. _history]; }
    }

    /// <summary>True while at least one authenticated session can see/control the desktop.</summary>
    public bool IsControlled => Sessions.Any(s => s.State == SessionState.Active);

    /// <summary>Takes ownership of a new signaling channel and waits for its session request.</summary>
    public void Accept(ISignalingChannel channel)
    {
        var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        void OnFirst(SignalMessage message)
        {
            if (message is not SessionRequest request) return;
            channel.MessageReceived -= OnFirst;
            timeout.Dispose();
            _ = StartSessionAsync(channel, request);
        }
        channel.MessageReceived += OnFirst;
        timeout.Token.Register(() =>
        {
            channel.MessageReceived -= OnFirst;
            _ = channel.CloseAsync();
        });
    }

    private async Task StartSessionAsync(ISignalingChannel channel, SessionRequest request)
    {
        var settings = _host.Settings();
        string? reject = null;
        if (!settings.RemoteAccessEnabled) reject = "remote-access-disabled";
        else if (request.Protocol != ProtocolConstants.ProtocolVersion) reject = "protocol-mismatch";
        else if (!Base64Url.TryDecode(request.ClientKey, out var key) || key.Length != Ed25519Identity.KeySize) reject = "bad-request";
        else
        {
            lock (_lock)
            {
                if (_sessions.Count(s => s.State != SessionState.Ended) >= settings.MaxConcurrentSessions) reject = "busy";
            }
        }
        if (reject is not null)
        {
            _log.LogInformation("Rejected session request via {Via}: {Reason}", channel.Description, reject);
            await channel.SendAsync(new SessionReject(reject));
            await channel.CloseAsync();
            return;
        }

        var session = new RemoteSession(channel, request, _host);
        session.StateChanged += _ => SessionsChanged?.Invoke();
        session.Ended += OnEnded;
        lock (_lock) _sessions.Add(session);
        SessionsChanged?.Invoke();
        try
        {
            await session.StartAsync();
        }
        catch (Exception ex)
        {
            _log.LogError(ex, "Failed to start session");
            await session.EndAsync("start failed: " + ex.Message);
        }
    }

    private void OnEnded(RemoteSession session)
    {
        lock (_lock)
        {
            _sessions.Remove(session);
            if (session.ClientKey.Length > 0)
            {
                _history.Insert(0, new SessionHistoryEntry(session.ClientName, session.ClientKey, session.Via,
                    session.StartedAt, DateTimeOffset.UtcNow, session.EndReason ?? ""));
                if (_history.Count > 100) _history.RemoveAt(_history.Count - 1);
            }
        }
        SessionsChanged?.Invoke();
    }

    public Task EndSessionsOfAsync(string clientKey, string reason) =>
        Task.WhenAll(Sessions.Where(s => s.ClientKey == clientKey).Select(s => s.EndAsync(reason)));

    /// <summary>Immediately ends every session (the big red "Disconnect all" button).</summary>
    public Task DisconnectAllAsync(string reason = "disconnected by host") =>
        Task.WhenAll(Sessions.Select(s => s.EndAsync(reason)));

    public async ValueTask DisposeAsync() => await DisconnectAllAsync("host shutting down");
}
