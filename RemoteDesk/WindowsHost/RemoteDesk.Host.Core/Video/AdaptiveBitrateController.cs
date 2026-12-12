namespace RemoteDesk.Host.Core.Video;

/// <summary>
/// Loss/RTT based AIMD bitrate control. Fed with receiver statistics (RTCP receiver reports from
/// the phone's WebRTC stack and the client-stats messages the app sends every second).
/// </summary>
public sealed class AdaptiveBitrateController
{
    private readonly Lock _lock = new();
    private readonly TimeProvider _time;
    private double _baselineRttMs = double.NaN;
    private DateTimeOffset _lastChange;
    private DateTimeOffset _lastCongestion;

    public AdaptiveBitrateController(int startKbps, int minKbps, int maxKbps, TimeProvider? time = null)
    {
        _time = time ?? TimeProvider.System;
        MinKbps = minKbps;
        MaxKbps = maxKbps;
        TargetKbps = Math.Clamp(startKbps, minKbps, maxKbps);
        _lastChange = _lastCongestion = _time.GetUtcNow();
    }

    public int TargetKbps { get; private set; }
    public int MinKbps { get; private set; }
    public int MaxKbps { get; private set; }

    public void Reset(int startKbps, int minKbps, int maxKbps)
    {
        lock (_lock)
        {
            MinKbps = minKbps;
            MaxKbps = maxKbps;
            TargetKbps = Math.Clamp(startKbps, minKbps, maxKbps);
            _baselineRttMs = double.NaN;
        }
    }

    /// <summary>Feeds one observation. Returns the new target if it changed.</summary>
    public int? Report(double lossPercent, double rttMs)
    {
        lock (_lock)
        {
            var now = _time.GetUtcNow();
            if (rttMs > 0 && double.IsFinite(rttMs))
                _baselineRttMs = double.IsNaN(_baselineRttMs) ? rttMs : Math.Min(_baselineRttMs * 1.01 + 0.5, rttMs);

            var rttRise = double.IsNaN(_baselineRttMs) || rttMs <= 0 ? 0 : rttMs - _baselineRttMs;
            double factor;
            if (lossPercent > 10) factor = 0.7;
            else if (lossPercent > 3 || rttRise > 150) factor = 0.85;
            else if (lossPercent < 1.5 && rttRise < 60 && now - _lastCongestion > TimeSpan.FromSeconds(3)) factor = 1.08;
            else return null;

            if (factor < 1) _lastCongestion = now;
            // Increase at most once per second; decrease immediately (but not twice within 300 ms).
            var minGap = factor > 1 ? TimeSpan.FromSeconds(1) : TimeSpan.FromMilliseconds(300);
            if (now - _lastChange < minGap) return null;

            var next = Math.Clamp((int)(TargetKbps * factor), MinKbps, MaxKbps);
            if (next == TargetKbps) return null;
            TargetKbps = next;
            _lastChange = now;
            return next;
        }
    }
}
