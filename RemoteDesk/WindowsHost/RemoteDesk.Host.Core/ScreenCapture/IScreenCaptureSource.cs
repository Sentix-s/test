using RemoteDesk.Shared.Models;

namespace RemoteDesk.Host.Core.ScreenCapture;

/// <summary>
/// A captured BGRA (B8G8R8A8) frame. <see cref="Data"/> is only valid during the
/// <see cref="IScreenCaptureSource.FrameArrived"/> callback; consumers copy what they keep.
/// </summary>
public sealed class FrameView
{
    public required IntPtr Data { get; init; }
    public required int Width { get; init; }
    public required int Height { get; init; }
    public required int Stride { get; init; }
    public required TimeSpan Timestamp { get; init; }
}

public interface IScreenCaptureSource : IDisposable
{
    string Name { get; }

    bool IsRunning { get; }

    /// <summary>Raised on a capture thread for each new desktop frame (only when the screen changed).</summary>
    event Action<FrameView>? FrameArrived;

    /// <summary>Raised when capture stops unexpectedly (monitor unplugged, session locked, ...).</summary>
    event Action<string>? Failed;

    void Start(MonitorInfo monitor, bool captureCursor);

    void Stop();
}
