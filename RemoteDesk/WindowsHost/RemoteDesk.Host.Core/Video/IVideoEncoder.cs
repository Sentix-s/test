namespace RemoteDesk.Host.Core.Video;

/// <summary>Result of encoding one frame: an H.264 Annex-B access unit.</summary>
public readonly record struct EncodedFrame(byte[] Data, bool IsKeyFrame);

public interface IVideoEncoder : IDisposable
{
    /// <summary>FFmpeg encoder name in use, e.g. "h264_nvenc".</summary>
    string Name { get; }

    bool IsHardware { get; }

    int Width { get; }
    int Height { get; }
    int InputWidth { get; }
    int InputHeight { get; }

    /// <summary>Encodes one BGRA frame. Returns null when the encoder buffered the frame.</summary>
    EncodedFrame? Encode(IntPtr bgra, int stride, bool forceKeyFrame);

    /// <summary>Changes the target bitrate (applied in-stream where the encoder supports it).</summary>
    void SetBitrate(int kbps);

    int BitrateKbps { get; }
}

public interface IVideoEncoderFactory
{
    /// <summary>
    /// Creates the best working encoder for input frames of inputWidth x inputHeight encoded at
    /// width x height; throws if none works.
    /// </summary>
    IVideoEncoder Create(int inputWidth, int inputHeight, int width, int height, int fps, int bitrateKbps, string preferred);
}
