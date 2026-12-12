using System.Collections.Concurrent;

namespace RemoteDesk.SignalingServer.Security;

/// <summary>
/// Counts events per key (IP address, client key, ...) in a sliding one-minute window.
/// Used for connection attempts and session requests. Memory is bounded by periodic pruning.
/// </summary>
public sealed class SlidingWindowLimiter(TimeProvider time)
{
    private readonly ConcurrentDictionary<string, Queue<DateTimeOffset>> _events = new();
    private readonly TimeSpan _window = TimeSpan.FromMinutes(1);
    private DateTimeOffset _lastPrune = DateTimeOffset.MinValue;

    public bool TryAcquire(string key, int limitPerWindow)
    {
        var now = time.GetUtcNow();
        PruneIfDue(now);
        var queue = _events.GetOrAdd(key, _ => new Queue<DateTimeOffset>());
        lock (queue)
        {
            while (queue.Count > 0 && now - queue.Peek() > _window) queue.Dequeue();
            if (queue.Count >= limitPerWindow) return false;
            queue.Enqueue(now);
            return true;
        }
    }

    private void PruneIfDue(DateTimeOffset now)
    {
        if (now - _lastPrune < _window) return;
        _lastPrune = now;
        foreach (var (key, queue) in _events)
        {
            lock (queue)
            {
                while (queue.Count > 0 && now - queue.Peek() > _window) queue.Dequeue();
                if (queue.Count == 0) _events.TryRemove(key, out _);
            }
        }
    }
}
