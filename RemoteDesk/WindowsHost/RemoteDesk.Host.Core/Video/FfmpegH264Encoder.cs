using System.Runtime.InteropServices;
using FFmpeg.AutoGen;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace RemoteDesk.Host.Core.Video;

/// <summary>
/// Locates the FFmpeg 6.1 shared libraries (avcodec-60, avutil-58, swscale-7). On Windows they ship
/// next to the executable in "ffmpeg\"; on Linux the system libraries are used.
/// </summary>
public static class FfmpegLoader
{
    private static readonly Lock Sync = new();
    private static bool _initialized;

    public static string? Version { get; private set; }

    public static void Initialize(string? rootPath = null)
    {
        lock (Sync)
        {
            if (_initialized) return;
            if (rootPath is null)
            {
                var local = Path.Combine(AppContext.BaseDirectory, "ffmpeg");
                if (Directory.Exists(local)) rootPath = local;
                else if (OperatingSystem.IsLinux() && File.Exists("/usr/lib/x86_64-linux-gnu/libavcodec.so.60")) rootPath = "/usr/lib/x86_64-linux-gnu";
            }
            if (rootPath is not null) ffmpeg.RootPath = rootPath;
            try
            {
                Version = ffmpeg.av_version_info();
                ffmpeg.av_log_set_level(ffmpeg.AV_LOG_ERROR);
            }
            catch (Exception ex) when (ex is DllNotFoundException or NotSupportedException or EntryPointNotFoundException)
            {
                throw new InvalidOperationException(
                    "FFmpeg 6.1 shared libraries were not found. On Windows they must be in the 'ffmpeg' folder next to RemoteDesk.Host.exe " +
                    "(run WindowsHost/scripts/fetch-ffmpeg.ps1).", ex);
            }
            _initialized = true;
        }
    }
}

/// <summary>Low-latency H.264 encoder on top of FFmpeg (hardware first, software fallback).</summary>
public sealed unsafe class FfmpegH264Encoder : IVideoEncoder
{
    /// <summary>Preference order for "auto": NVIDIA, Intel, AMD, Windows Media Foundation, x264, OpenH264.</summary>
    public static readonly string[] AutoOrder = ["h264_nvenc", "h264_qsv", "h264_amf", "h264_mf", "libx264", "libopenh264"];

    private static readonly HashSet<string> HardwareEncoders = ["h264_nvenc", "h264_qsv", "h264_amf", "h264_mf"];

    /// <summary>Encoders that apply a changed bit_rate on the fly without re-initialisation.</summary>
    private static readonly HashSet<string> DynamicBitrateEncoders = ["h264_nvenc", "libx264"];

    private readonly ILogger _log;
    private readonly int _fps;
    private AVCodecContext* _ctx;
    private AVFrame* _frame;
    private AVPacket* _packet;
    private SwsContext* _sws;
    private AVPixelFormat _inputFormat;
    private bool _directBgra;
    private long _pts;
    private int _pendingBitrate;
    private DateTime _lastReopen = DateTime.MinValue;
    private byte[] _extradataAnnexB = [];

    private FfmpegH264Encoder(string name, int inputWidth, int inputHeight, int width, int height, int fps, int bitrateKbps, ILogger log)
    {
        Name = name;
        InputWidth = inputWidth;
        InputHeight = inputHeight;
        Width = width;
        Height = height;
        _fps = fps;
        BitrateKbps = bitrateKbps;
        _log = log;
    }

    public string Name { get; }
    public bool IsHardware => HardwareEncoders.Contains(Name);
    public int Width { get; }
    public int Height { get; }
    public int InputWidth { get; }
    public int InputHeight { get; }
    public int BitrateKbps { get; private set; }

    /// <summary>Tries the given encoders in order and returns the first one that opens and encodes.</summary>
    public static FfmpegH264Encoder Create(IEnumerable<string> candidates, int width, int height, int fps, int bitrateKbps, ILogger? log = null) =>
        Create(candidates, width, height, width, height, fps, bitrateKbps, log);

    /// <summary>
    /// Creates an encoder that takes <paramref name="inputWidth"/>x<paramref name="inputHeight"/> BGRA frames
    /// and encodes them scaled to <paramref name="width"/>x<paramref name="height"/>.
    /// </summary>
    public static FfmpegH264Encoder Create(IEnumerable<string> candidates, int inputWidth, int inputHeight, int width, int height,
        int fps, int bitrateKbps, ILogger? log = null)
    {
        log ??= NullLogger.Instance;
        FfmpegLoader.Initialize();
        // H.264 4:2:0 needs even dimensions.
        width &= ~1;
        height &= ~1;
        var errors = new List<string>();
        foreach (var name in candidates.Distinct())
        {
            var enc = new FfmpegH264Encoder(name, inputWidth, inputHeight, width, height, fps, bitrateKbps, log);
            try
            {
                enc.Open();
                log.LogInformation("Video encoder {Encoder} ready ({W}x{H}@{Fps}, {Kbps} kbps)", name, width, height, fps, bitrateKbps);
                return enc;
            }
            catch (Exception ex)
            {
                enc.Dispose();
                errors.Add($"{name}: {ex.Message}");
                log.LogDebug("Encoder {Encoder} unavailable: {Error}", name, ex.Message);
            }
        }
        throw new InvalidOperationException("No working H.264 encoder: " + string.Join("; ", errors));
    }

    /// <summary>Names of the candidate encoders compiled into the loaded FFmpeg.</summary>
    public static IReadOnlyList<string> AvailableEncoders()
    {
        FfmpegLoader.Initialize();
        return AutoOrder.Where(n => ffmpeg.avcodec_find_encoder_by_name(n) != null).ToList();
    }

    private void Open()
    {
        var codec = ffmpeg.avcodec_find_encoder_by_name(Name);
        if (codec == null) throw new InvalidOperationException("not compiled into FFmpeg");

        _inputFormat = ChooseInputFormat(codec);
        _directBgra = _inputFormat is AVPixelFormat.AV_PIX_FMT_BGR0 or AVPixelFormat.AV_PIX_FMT_BGRA
                      && InputWidth == Width && InputHeight == Height;

        _ctx = ffmpeg.avcodec_alloc_context3(codec);
        if (_ctx == null) throw new OutOfMemoryException();
        _ctx->width = Width;
        _ctx->height = Height;
        _ctx->time_base = new AVRational { num = 1, den = 90000 };
        _ctx->framerate = new AVRational { num = _fps, den = 1 };
        _ctx->pix_fmt = _inputFormat;
        _ctx->max_b_frames = 0;
        _ctx->gop_size = _fps * 30; // keyframes are mostly requested on demand (PLI / new viewer)
        _ctx->flags |= ffmpeg.AV_CODEC_FLAG_LOW_DELAY;
        _ctx->thread_count = Name == "libx264" ? Math.Clamp(Environment.ProcessorCount, 1, 8) : 1;
        _ctx->color_range = AVColorRange.AVCOL_RANGE_MPEG;
        _ctx->colorspace = AVColorSpace.AVCOL_SPC_BT709;
        _ctx->color_primaries = AVColorPrimaries.AVCOL_PRI_BT709;
        _ctx->color_trc = AVColorTransferCharacteristic.AVCOL_TRC_BT709;
        ApplyRateControl(BitrateKbps);

        AVDictionary* opts = null;
        foreach (var (k, v) in EncoderOptions(Name)) ffmpeg.av_dict_set(&opts, k, v, 0);
        var ret = ffmpeg.avcodec_open2(_ctx, codec, &opts);
        ffmpeg.av_dict_free(&opts);
        Check(ret, "avcodec_open2");

        if (_ctx->extradata != null && _ctx->extradata_size > 0)
            _extradataAnnexB = new ReadOnlySpan<byte>(_ctx->extradata, _ctx->extradata_size).ToArray();

        _frame = ffmpeg.av_frame_alloc();
        _frame->format = (int)_inputFormat;
        _frame->width = Width;
        _frame->height = Height;
        Check(ffmpeg.av_frame_get_buffer(_frame, 32), "av_frame_get_buffer");
        _packet = ffmpeg.av_packet_alloc();

        if (!_directBgra)
        {
            _sws = ffmpeg.sws_getContext(InputWidth, InputHeight, AVPixelFormat.AV_PIX_FMT_BGRA, Width, Height, _inputFormat,
                InputWidth == Width ? ffmpeg.SWS_FAST_BILINEAR : ffmpeg.SWS_BILINEAR, null, null, null);
            if (_sws == null) throw new InvalidOperationException("sws_getContext failed");
            // Full-range BGRA in, limited-range BT.709 out.
            var coeffs = ffmpeg.sws_getCoefficients(ffmpeg.SWS_CS_ITU709);
            var inv = new int_array4();
            var tbl = new int_array4();
            for (uint i = 0; i < 4; i++) { inv[i] = coeffs[i]; tbl[i] = coeffs[i]; }
            ffmpeg.sws_setColorspaceDetails(_sws, inv, 1, tbl, 0, 0, 1 << 16, 1 << 16);
        }

        // Hardware encoders can open successfully and still fail on the first frame (no GPU, driver
        // too old, session limit reached). Encode one black frame to be sure, then discard it.
        var black = Marshal.AllocHGlobal(InputWidth * InputHeight * 4);
        try
        {
            new Span<byte>((void*)black, InputWidth * InputHeight * 4).Clear();
            Encode(black, InputWidth * 4, forceKeyFrame: true);
        }
        finally
        {
            Marshal.FreeHGlobal(black);
        }
    }

    public EncodedFrame? Encode(IntPtr bgra, int stride, bool forceKeyFrame)
    {
        if (_ctx == null) throw new ObjectDisposedException(nameof(FfmpegH264Encoder));

        if (_pendingBitrate != 0 && !DynamicBitrateEncoders.Contains(Name) && DateTime.UtcNow - _lastReopen > TimeSpan.FromSeconds(3))
        {
            Reopen(_pendingBitrate);
            forceKeyFrame = true;
        }

        Check(ffmpeg.av_frame_make_writable(_frame), "av_frame_make_writable");
        if (_directBgra)
        {
            var src = (byte*)bgra;
            var dst = _frame->data[0];
            var rowBytes = Width * 4;
            for (var y = 0; y < Height; y++)
                Buffer.MemoryCopy(src + (long)y * stride, dst + (long)y * _frame->linesize[0], rowBytes, rowBytes);
        }
        else
        {
            var srcData = new byte*[] { (byte*)bgra, null, null, null };
            var srcStride = new[] { stride, 0, 0, 0 };
            var dstData = new byte*[] { _frame->data[0], _frame->data[1], _frame->data[2], _frame->data[3] };
            var dstStride = new[] { _frame->linesize[0], _frame->linesize[1], _frame->linesize[2], _frame->linesize[3] };
            ffmpeg.sws_scale(_sws, srcData, srcStride, 0, InputHeight, dstData, dstStride);
        }

        _frame->pts = _pts;
        _pts += 90000 / Math.Max(1, _fps);
        _frame->pict_type = forceKeyFrame ? AVPictureType.AV_PICTURE_TYPE_I : AVPictureType.AV_PICTURE_TYPE_NONE;

        Check(ffmpeg.avcodec_send_frame(_ctx, _frame), "avcodec_send_frame");

        using var output = new MemoryStream();
        var key = false;
        while (true)
        {
            var ret = ffmpeg.avcodec_receive_packet(_ctx, _packet);
            if (ret == ffmpeg.AVERROR(ffmpeg.EAGAIN) || ret == ffmpeg.AVERROR_EOF) break;
            Check(ret, "avcodec_receive_packet");
            var data = new ReadOnlySpan<byte>(_packet->data, _packet->size);
            var isKey = (_packet->flags & ffmpeg.AV_PKT_FLAG_KEY) != 0;
            if (isKey && _extradataAnnexB.Length > 0 && !ContainsNalType(data, 7)) output.Write(_extradataAnnexB);
            output.Write(data);
            key |= isKey;
            ffmpeg.av_packet_unref(_packet);
        }
        return output.Length == 0 ? null : new EncodedFrame(output.ToArray(), key);
    }

    public void SetBitrate(int kbps)
    {
        kbps = Math.Clamp(kbps, 150, 80_000);
        if (kbps == BitrateKbps) return;
        if (DynamicBitrateEncoders.Contains(Name) && _ctx != null)
        {
            ApplyRateControl(kbps);
            BitrateKbps = kbps;
        }
        else if (Math.Abs(kbps - BitrateKbps) > BitrateKbps * 0.2)
        {
            _pendingBitrate = kbps; // applied by re-opening the encoder (rate limited)
        }
    }

    private void Reopen(int kbps)
    {
        _log.LogDebug("Re-opening {Encoder} for bitrate {Kbps} kbps", Name, kbps);
        FreeNative();
        BitrateKbps = kbps;
        _pendingBitrate = 0;
        _lastReopen = DateTime.UtcNow;
        Open();
    }

    private void ApplyRateControl(int kbps)
    {
        var bps = kbps * 1000L;
        _ctx->bit_rate = bps;
        _ctx->rc_max_rate = bps;
        _ctx->rc_buffer_size = (int)Math.Min(int.MaxValue, bps / 2); // ~500 ms VBV: low latency, tolerates text-heavy keyframes
    }

    private static AVPixelFormat ChooseInputFormat(AVCodec* codec)
    {
        var supported = new List<AVPixelFormat>();
        if (codec->pix_fmts != null)
            for (var p = codec->pix_fmts; *p != AVPixelFormat.AV_PIX_FMT_NONE; p++) supported.Add(*p);
        // Feed BGRA straight to encoders that convert on the GPU (NVENC); otherwise convert to 4:2:0.
        foreach (var f in new[] { AVPixelFormat.AV_PIX_FMT_BGR0, AVPixelFormat.AV_PIX_FMT_BGRA, AVPixelFormat.AV_PIX_FMT_NV12, AVPixelFormat.AV_PIX_FMT_YUV420P })
            if (supported.Contains(f)) return f;
        return AVPixelFormat.AV_PIX_FMT_YUV420P;
    }

    private static IEnumerable<(string, string)> EncoderOptions(string name) => name switch
    {
        "h264_nvenc" => [("preset", "p3"), ("tune", "ull"), ("rc", "cbr"), ("zerolatency", "1"), ("delay", "0"),
                         ("forced-idr", "1"), ("profile", "baseline"), ("bf", "0")],
        "h264_qsv" => [("preset", "veryfast"), ("async_depth", "1"), ("look_ahead", "0"), ("forced_idr", "1"),
                       ("low_delay_brc", "1"), ("profile", "baseline")],
        "h264_amf" => [("usage", "ultralowlatency"), ("quality", "speed"), ("rc", "cbr"), ("forced_idr", "1"),
                       ("profile", "constrained_baseline")],
        "h264_mf" => [("rate_control", "cbr"), ("scenario", "display_remoting")],
        "libx264" => [("preset", "superfast"), ("tune", "zerolatency"), ("forced-idr", "1"), ("profile", "baseline")],
        "libopenh264" => [("allow_skip_frames", "0"), ("profile", "constrained_baseline")],
        _ => [],
    };

    /// <summary>True if an Annex-B buffer contains a NAL unit of the given type (7 = SPS, 5 = IDR).</summary>
    public static bool ContainsNalType(ReadOnlySpan<byte> annexB, int nalType)
    {
        for (var i = 0; i + 3 < annexB.Length; i++)
        {
            if (annexB[i] != 0 || annexB[i + 1] != 0) continue;
            int start;
            if (annexB[i + 2] == 1) start = i + 3;
            else if (annexB[i + 2] == 0 && i + 4 < annexB.Length && annexB[i + 3] == 1) start = i + 4;
            else continue;
            if ((annexB[start] & 0x1F) == nalType) return true;
            i = start;
        }
        return false;
    }

    private static void Check(int ret, string what)
    {
        if (ret >= 0) return;
        var buf = stackalloc byte[256];
        ffmpeg.av_strerror(ret, buf, 256);
        throw new InvalidOperationException($"{what}: {Marshal.PtrToStringAnsi((IntPtr)buf)} ({ret})");
    }

    private void FreeNative()
    {
        if (_sws != null) { ffmpeg.sws_freeContext(_sws); _sws = null; }
        if (_packet != null) { var p = _packet; ffmpeg.av_packet_free(&p); _packet = null; }
        if (_frame != null) { var f = _frame; ffmpeg.av_frame_free(&f); _frame = null; }
        if (_ctx != null) { var c = _ctx; ffmpeg.avcodec_free_context(&c); _ctx = null; }
    }

    public void Dispose() => FreeNative();
}

public sealed class FfmpegEncoderFactory(ILogger<FfmpegEncoderFactory>? log = null) : IVideoEncoderFactory
{
    public IVideoEncoder Create(int inputWidth, int inputHeight, int width, int height, int fps, int bitrateKbps, string preferred)
    {
        var order = string.IsNullOrWhiteSpace(preferred) || preferred == "auto"
            ? FfmpegH264Encoder.AutoOrder
            : [preferred, .. FfmpegH264Encoder.AutoOrder];
        return FfmpegH264Encoder.Create(order, inputWidth, inputHeight, width, height, fps, bitrateKbps, log);
    }
}
