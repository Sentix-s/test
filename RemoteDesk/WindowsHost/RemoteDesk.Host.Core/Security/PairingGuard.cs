namespace RemoteDesk.Host.Core.Security;

/// <summary>
/// Limits how often unknown devices may ask for pairing, so a stranger who knows the computer ID
/// cannot flood the user with confirmation dialogs. A key that was denied is blocked for a while.
/// </summary>
public sealed class PairingGuard(TimeProvider? time = null)
{
    private readonly TimeProvider _time = time ?? TimeProvider.System;
    private readonly Lock _lock = new();
    private readonly Queue<DateTimeOffset> _recentRequests = new();
    private readonly Dictionary<string, DateTimeOffset> _blockedUntil = new();
    private readonly Dictionary<string, int> _denials = new();

    public int MaxRequestsPerMinute { get; init; } = 3;
    public TimeSpan BlockDuration { get; init; } = TimeSpan.FromMinutes(10);

    /// <summary>Returns false if a pairing prompt must not be shown for this key right now.</summary>
    public bool TryBeginPairing(string clientKey)
    {
        var now = _time.GetUtcNow();
        lock (_lock)
        {
            if (_blockedUntil.TryGetValue(clientKey, out var until) && until > now) return false;
            while (_recentRequests.Count > 0 && now - _recentRequests.Peek() > TimeSpan.FromMinutes(1)) _recentRequests.Dequeue();
            if (_recentRequests.Count >= MaxRequestsPerMinute) return false;
            _recentRequests.Enqueue(now);
            return true;
        }
    }

    public void RecordDenied(string clientKey)
    {
        var now = _time.GetUtcNow();
        lock (_lock)
        {
            var n = _denials[clientKey] = _denials.GetValueOrDefault(clientKey) + 1;
            // First denial: short cool-down. Repeated denials: full block.
            _blockedUntil[clientKey] = now + (n >= 2 ? BlockDuration : TimeSpan.FromSeconds(30));
        }
    }

    public void RecordAccepted(string clientKey)
    {
        lock (_lock)
        {
            _denials.Remove(clientKey);
            _blockedUntil.Remove(clientKey);
        }
    }
}
