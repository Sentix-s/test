using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using RemoteDesk.Host.Core.ScreenCapture;
using RemoteDesk.Shared.Models;

namespace RemoteDesk.Host.Core.Video;

public sealed record PipelineStats(string Encoder, double Fps, int BitrateKbps, int TargetKbps, int Width, int Height);

/// <summary>
/// Capture → encode → send. The capture callback only copies the newest frame into a slot; a
/// dedicated encoder thread always encodes the most recent frame, so a slow network or encoder
/// drops stale frames instead of building up latency.
/// </summary>
public sealed class VideoPipeline : IDisposable
{
    private static readonly TimeSpan IdleRepeat = TimeSpan.FromSeconds(1);

    private readonly IScreenCaptureSource _source;
    private readonly IVideoEncoderFactory _encoderFactory;
    private readonly ILogger _log;
    private readonly Action<EncodedFrame, uint> _sink;
    private readonly AutoResetEvent _frameSignal = new(false);
    private readonly Lock _slotLock = new();
    private readonly Stopwatch _clock = Stopwatch.StartNew();

    private IntPtr _slot;
    private int _slotWidth, _slotHeight, _slotCapacity;
    private bool _slotFresh;

    private Thread? _thread;
    private volatile bool _running;
    private volatile bool _keyFrameRequested = true;
    private IVideoEncoder? _encoder;
    private QualitySettings _quality;
    private readonly AdaptiveBitrateController _abr;
    private string _preferredEncoder;
    private MonitorInfo _monitor;
    private bool _captureCursor;
    private volatile bool _reconfigure;

    // stats
    private int _framesThisSecond, _bytesThisSecond;
    private long _statsWindowStart;
    private PipelineStats _stats = new("-", 0, 0, 0, 0, 0);

    /// <param name="sink">Receives each encoded access unit and its duration in 90 kHz RTP units.</param>
    public VideoPipeline(IScreenCaptureSource source, IVideoEncoderFactory encoderFactory, QualitySettings quality,
        string preferredEncoder, Action<EncodedFrame, uint> sink, ILogger? log = null)
    {
        _source = source;
        _encoderFactory = encoderFactory;
        _quality = quality;
        _preferredEncoder = preferredEncoder;
        _sink = sink;
        _log = log ?? NullLogger.Instance;
        _abr = new AdaptiveBitrateController(quality.StartKbps, quality.MinKbps, quality.MaxKbps);
        _monitor = new MonitorInfo(0, "", 0, 0, 0, 0, true);
        _source.FrameArrived += OnFrame;
        _source.Failed += reason => _log.LogWarning("Capture failed: {Reason}", reason);
    }

    public PipelineStats Stats => _stats;
    public MonitorInfo Monitor => _monitor;
    public QualitySettings Quality => _quality;

    public void Start(MonitorInfo monitor, bool captureCursor)
    {
        _monitor = monitor;
        _captureCursor = captureCursor;
        _running = true;
        _keyFrameRequested = true;
        _thread = new Thread(EncodeLoop) { IsBackground = true, Name = "RemoteDesk encoder", Priority = ThreadPriority.AboveNormal };
        _thread.Start();
        _source.Start(monitor, captureCursor);
    }

    /// <summary>Switches to another monitor without tearing down the WebRTC session.</summary>
    public void SwitchMonitor(MonitorInfo monitor)
    {
        _monitor = monitor;
        _source.Stop();
        _source.Start(monitor, _captureCursor);
        _keyFrameRequested = true;
    }

    public void SetQuality(QualitySettings quality)
    {
        _quality = quality;
        _abr.Reset(quality.StartKbps, quality.MinKbps, quality.MaxKbps);
        _reconfigure = true;
        _frameSignal.Set();
    }

    public void RequestKeyFrame()
    {
        _keyFrameRequested = true;
        _frameSignal.Set();
    }

    /// <summary>Network feedback (loss %, RTT ms) from RTCP or the client's statistics.</summary>
    public void ReportNetwork(double lossPercent, double rttMs)
    {
        if (_abr.Report(lossPercent, rttMs) is { } kbps)
        {
            _log.LogDebug("ABR: loss {Loss:F1}% rtt {Rtt:F0} ms → {Kbps} kbps", lossPercent, rttMs, kbps);
            _encoder?.SetBitrate(kbps);
        }
    }

    private void OnFrame(FrameView frame)
    {
        var needed = frame.Width * frame.Height * 4;
        lock (_slotLock)
        {
            if (_slotCapacity < needed)
            {
                if (_slot != IntPtr.Zero) Marshal.FreeHGlobal(_slot);
                _slot = Marshal.AllocHGlobal(needed);
                _slotCapacity = needed;
            }
            unsafe
            {
                var rowBytes = frame.Width * 4;
                var src = (byte*)frame.Data;
                var dst = (byte*)_slot;
                if (frame.Stride == rowBytes)
                {
                    Buffer.MemoryCopy(src, dst, needed, needed);
                }
                else
                {
                    for (var y = 0; y < frame.Height; y++)
                        Buffer.MemoryCopy(src + (long)y * frame.Stride, dst + (long)y * rowBytes, rowBytes, rowBytes);
                }
            }
            _slotWidth = frame.Width;
            _slotHeight = frame.Height;
            _slotFresh = true;
        }
        _frameSignal.Set();
    }

    private void EncodeLoop()
    {
        var lastEncode = TimeSpan.Zero;
        var lastSent = TimeSpan.Zero;
        _statsWindowStart = _clock.ElapsedMilliseconds;
        while (_running)
        {
            _frameSignal.WaitOne(IdleRepeat);
            if (!_running) break;

            // Respect the frame rate cap: wait out the remainder of the frame interval.
            var interval = TimeSpan.FromSeconds(1.0 / Math.Max(1, _quality.Fps));
            var sinceLast = _clock.Elapsed - lastEncode;
            if (sinceLast < interval) Thread.Sleep(interval - sinceLast);

            try
            {
                lock (_slotLock)
                {
                    if (_slot == IntPtr.Zero || _slotWidth == 0) continue;
                    var idle = !_slotFresh;
                    // Re-send the last frame once a second when the screen is static, so a freshly
                    // joined or recovering decoder always gets a picture.
                    if (idle && !_keyFrameRequested && _clock.Elapsed - lastSent < IdleRepeat) continue;

                    EnsureEncoder(_slotWidth, _slotHeight);
                    var key = _keyFrameRequested || (idle && _clock.Elapsed - lastSent >= IdleRepeat);
                    _keyFrameRequested = false;
                    var result = _encoder!.Encode(_slot, _slotWidth * 4, key);
                    _slotFresh = false;
                    lastEncode = _clock.Elapsed;
                    if (result is { } encoded)
                    {
                        var now = _clock.Elapsed;
                        var duration = lastSent == TimeSpan.Zero ? 90000u / (uint)_quality.Fps : (uint)Math.Clamp((now - lastSent).TotalSeconds * 90000, 1, 90000 * 2);
                        lastSent = now;
                        _sink(encoded, duration);
                        _framesThisSecond++;
                        _bytesThisSecond += encoded.Data.Length;
                    }
                }
            }
            catch (Exception ex)
            {
                _log.LogError(ex, "Encoding failed; re-creating encoder");
                _encoder?.Dispose();
                _encoder = null;
                _keyFrameRequested = true;
                Thread.Sleep(200);
            }
            UpdateStats();
        }
    }

    private void EnsureEncoder(int captureWidth, int captureHeight)
    {
        var (w, h) = _quality.OutputSize(captureWidth, captureHeight);
        if (_encoder is not null && !_reconfigure && _encoder.InputWidth == captureWidth && _encoder.InputHeight == captureHeight)
            return;
        _reconfigure = false;
        _encoder?.Dispose();
        var bitrate = _abr.TargetKbps;
        // Resolution changed (or first frame): start a fresh encoder with a keyframe.
        _encoder = _encoderFactory.Create(captureWidth, captureHeight, w, h, _quality.Fps, bitrate, _preferredEncoder);
        _keyFrameRequested = true;
        _log.LogInformation("Streaming {W}x{H} (captured {CW}x{CH}) with {Encoder}", _encoder.Width, _encoder.Height, captureWidth, captureHeight, _encoder.Name);
    }

    private void UpdateStats()
    {
        var now = _clock.ElapsedMilliseconds;
        var elapsed = now - _statsWindowStart;
        if (elapsed < 1000) return;
        var e = _encoder;
        _stats = new PipelineStats(
            e?.Name ?? "-",
            _framesThisSecond * 1000.0 / elapsed,
            (int)(_bytesThisSecond * 8L / elapsed),
            _abr.TargetKbps,
            e?.Width ?? 0,
            e?.Height ?? 0);
        _framesThisSecond = 0;
        _bytesThisSecond = 0;
        _statsWindowStart = now;
    }

    public void Dispose()
    {
        _running = false;
        _source.FrameArrived -= OnFrame;
        _source.Stop();
        _frameSignal.Set();
        _thread?.Join(TimeSpan.FromSeconds(3));
        lock (_slotLock)
        {
            _encoder?.Dispose();
            _encoder = null;
            if (_slot != IntPtr.Zero) Marshal.FreeHGlobal(_slot);
            _slot = IntPtr.Zero;
            _slotCapacity = 0;
        }
        _frameSignal.Dispose();
    }
}
