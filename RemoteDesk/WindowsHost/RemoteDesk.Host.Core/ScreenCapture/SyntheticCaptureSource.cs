using System.Runtime.InteropServices;
using RemoteDesk.Shared.Models;

namespace RemoteDesk.Host.Core.ScreenCapture;

/// <summary>
/// Generates an animated test pattern instead of capturing the screen. Used by the automated
/// end-to-end tests (which run on Linux CI without a desktop) and by the host's "Test pattern"
/// diagnostic, which checks the encode/stream path independently of Windows Graphics Capture.
/// </summary>
public sealed class SyntheticCaptureSource(int fps = 30) : IScreenCaptureSource
{
    private Timer? _timer;
    private IntPtr _buffer;
    private int _width, _height, _frame;
    private readonly Lock _lock = new();
    private readonly System.Diagnostics.Stopwatch _clock = new();

    public string Name => "Test pattern";
    public bool IsRunning => _timer is not null;

    /// <summary>Optional marker drawn as a white square (e.g. last injected pointer position).</summary>
    public (int X, int Y)? Marker { get; set; }

    public event Action<FrameView>? FrameArrived;
    public event Action<string>? Failed { add { } remove { } }

    public void Start(MonitorInfo monitor, bool captureCursor)
    {
        lock (_lock)
        {
            StopLocked();
            _width = monitor.Width;
            _height = monitor.Height;
            _buffer = Marshal.AllocHGlobal(_width * _height * 4);
            _clock.Restart();
            _timer = new Timer(_ => Tick(), null, 0, 1000 / Math.Max(1, fps));
        }
    }

    public void Stop()
    {
        lock (_lock) StopLocked();
    }

    public void Dispose() => Stop();

    private void StopLocked()
    {
        _timer?.Dispose();
        _timer = null;
        if (_buffer != IntPtr.Zero)
        {
            Marshal.FreeHGlobal(_buffer);
            _buffer = IntPtr.Zero;
        }
    }

    private unsafe void Tick()
    {
        lock (_lock)
        {
            if (_buffer == IntPtr.Zero) return;
            var p = (uint*)_buffer;
            var t = _frame++;
            // Vertical colour bars that scroll, plus a bouncing square: easy to verify visually and
            // ensures every frame differs (exercises the encoder like real screen activity).
            uint[] bars = [0xFFFFFFFF, 0xFFFFFF00, 0xFF00FFFF, 0xFF00FF00, 0xFFFF00FF, 0xFFFF0000, 0xFF0000FF, 0xFF101010];
            for (var y = 0; y < _height; y++)
            {
                var row = p + y * _width;
                for (var x = 0; x < _width; x++)
                {
                    row[x] = bars[((x + t * 4) * bars.Length / _width) % bars.Length];
                }
            }
            var size = Math.Max(16, _height / 8);
            var bx = (int)((Math.Sin(t / 20.0) + 1) / 2 * (_width - size));
            var by = (int)((Math.Cos(t / 27.0) + 1) / 2 * (_height - size));
            FillRect(p, bx, by, size, size, 0xFF202020);
            if (Marker is { } m) FillRect(p, m.X - 6, m.Y - 6, 12, 12, 0xFFFFFFFF);

            FrameArrived?.Invoke(new FrameView
            {
                Data = _buffer,
                Width = _width,
                Height = _height,
                Stride = _width * 4,
                Timestamp = _clock.Elapsed,
            });
        }
    }

    private unsafe void FillRect(uint* p, int x0, int y0, int w, int h, uint color)
    {
        for (var y = Math.Max(0, y0); y < Math.Min(_height, y0 + h); y++)
        for (var x = Math.Max(0, x0); x < Math.Min(_width, x0 + w); x++)
            p[y * _width + x] = color;
    }
}
