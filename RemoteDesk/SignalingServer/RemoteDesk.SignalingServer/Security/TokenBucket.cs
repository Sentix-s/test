namespace RemoteDesk.SignalingServer.Security;

/// <summary>Thread-safe token bucket used for per-connection message rate limiting.</summary>
public sealed class TokenBucket
{
    private readonly double _ratePerSecond;
    private readonly double _capacity;
    private readonly TimeProvider _time;
    private readonly Lock _lock = new();
    private double _tokens;
    private long _lastTimestamp;

    public TokenBucket(double ratePerSecond, double capacity, TimeProvider? time = null)
    {
        _ratePerSecond = ratePerSecond;
        _capacity = capacity;
        _time = time ?? TimeProvider.System;
        _tokens = capacity;
        _lastTimestamp = _time.GetTimestamp();
    }

    public bool TryTake(double tokens = 1)
    {
        lock (_lock)
        {
            var now = _time.GetTimestamp();
            var elapsed = _time.GetElapsedTime(_lastTimestamp, now).TotalSeconds;
            _lastTimestamp = now;
            _tokens = Math.Min(_capacity, _tokens + elapsed * _ratePerSecond);
            if (_tokens < tokens) return false;
            _tokens -= tokens;
            return true;
        }
    }
}
