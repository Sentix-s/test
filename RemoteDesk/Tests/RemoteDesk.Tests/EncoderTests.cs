using RemoteDesk.Host.Core.Video;
using RemoteDesk.Host.Core.ScreenCapture;
using RemoteDesk.Shared.Models;

namespace RemoteDesk.Tests;

public class EncoderTests
{
    [Fact]
    public void Encodes_synthetic_frames_to_h264_with_sps_on_keyframes()
    {
        using var encoder = FfmpegH264Encoder.Create(["libx264"], 1280, 720, 30, 2500);
        Assert.Equal("libx264", encoder.Name);

        using var source = new SyntheticCaptureSource(60);
        var frames = new List<EncodedFrame>();
        var done = new ManualResetEventSlim();
        var count = 0;
        source.FrameArrived += f =>
        {
            if (done.IsSet) return;
            var r = encoder.Encode(f.Data, f.Stride, forceKeyFrame: count++ == 0 || count == 20);
            if (r is { } e) frames.Add(e);
            if (count >= 30) done.Set();
        };
        source.Start(new MonitorInfo(0, "test", 0, 0, 1280, 720, true), false);
        Assert.True(done.Wait(TimeSpan.FromSeconds(20)));
        source.Stop();

        Assert.True(frames.Count >= 28, $"got {frames.Count} frames");
        Assert.True(frames[0].IsKeyFrame);
        Assert.True(FfmpegH264Encoder.ContainsNalType(frames[0].Data, 7), "first keyframe carries SPS");
        Assert.True(FfmpegH264Encoder.ContainsNalType(frames[0].Data, 5), "first keyframe is IDR");
        Assert.Contains(frames.Skip(1), f => f.IsKeyFrame && FfmpegH264Encoder.ContainsNalType(f.Data, 7));
        Assert.Contains(frames, f => !f.IsKeyFrame);
    }

    [Fact]
    public void Falls_back_when_preferred_encoder_is_unavailable()
    {
        // No NVIDIA GPU in CI: h264_nvenc must fail cleanly and the factory must fall back.
        using var encoder = new FfmpegEncoderFactory().Create(640, 360, 640, 360, 30, 1000, "h264_nvenc");
        Assert.NotEqual("h264_nvenc", encoder.Name);
    }

    [Fact]
    public void Odd_dimensions_are_rounded_down_to_even()
    {
        using var encoder = FfmpegH264Encoder.Create(["libx264"], 1365, 767, 30, 1000);
        Assert.Equal(1364, encoder.Width);
        Assert.Equal(766, encoder.Height);
    }

    [Fact]
    public void Dynamic_bitrate_change_is_applied()
    {
        using var encoder = FfmpegH264Encoder.Create(["libx264"], 640, 360, 30, 1000);
        encoder.SetBitrate(3000);
        Assert.Equal(3000, encoder.BitrateKbps);
    }
}
