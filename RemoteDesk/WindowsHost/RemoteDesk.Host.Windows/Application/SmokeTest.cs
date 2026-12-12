using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Logging.Abstractions;
using RemoteDesk.Host.Core.Video;
using RemoteDesk.Host.Windows.ScreenCapture;

namespace RemoteDesk.Host.Windows.Application;

/// <summary>
/// "RemoteDesk.Host.exe --smoke-test result.json": verifies the Windows-specific pieces on a real
/// machine (or CI runner) without UI: monitor enumeration, Windows Graphics Capture of one frame,
/// H.264 encoder selection (NVENC/QSV/AMF/MF/x264) and the LAN signaling endpoint.
/// </summary>
public static class SmokeTest
{
    public static async Task<int> RunAsync(string outputPath)
    {
        var checks = new List<object>();
        var failed = 0;
        void Check(string name, bool ok, string detail)
        {
            checks.Add(new { name, ok, detail });
            if (!ok) failed++;
        }

        // 1. monitors
        var monitors = new WindowsMonitorProvider().GetMonitors();
        Check("monitors", monitors.Count > 0, string.Join("; ", monitors.Select(m => $"{m.Name} {m.Width}x{m.Height}@{m.X},{m.Y}{(m.Primary ? " primary" : "")}")));

        // 2. FFmpeg + encoders
        IReadOnlyList<string> encoders = [];
        try
        {
            FfmpegLoader.Initialize();
            encoders = FfmpegH264Encoder.AvailableEncoders();
            Check("ffmpeg", true, $"{FfmpegLoader.Version}; compiled encoders: {string.Join(", ", encoders)}");
        }
        catch (Exception ex)
        {
            Check("ffmpeg", false, ex.Message);
        }

        // 3. capture one real frame and encode it with the encoder "auto" picks on this machine
        if (monitors.Count > 0 && encoders.Count > 0)
        {
            try
            {
                Check("wgc-supported", WgcCaptureSource.IsSupported, "GraphicsCaptureSession.IsSupported");
                using var capture = new WgcCaptureSource(NullLogger<WgcCaptureSource>.Instance);
                using var got = new ManualResetEventSlim();
                IVideoEncoder? encoder = null;
                string? encodeResult = null;
                capture.FrameArrived += f =>
                {
                    if (got.IsSet) return;
                    try
                    {
                        encoder ??= new FfmpegEncoderFactory().Create(f.Width, f.Height, f.Width & ~1, f.Height & ~1, 30, 8000, "auto");
                        var sw = Stopwatch.StartNew();
                        var r = encoder.Encode(f.Data, f.Stride, true);
                        encodeResult = $"{encoder.Name} ({(encoder.IsHardware ? "hardware" : "software")}) {f.Width}x{f.Height} keyframe {r?.Data.Length ?? 0} bytes in {sw.ElapsedMilliseconds} ms";
                    }
                    catch (Exception ex)
                    {
                        encodeResult = "ERROR " + ex.Message;
                    }
                    got.Set();
                };
                capture.Start(monitors[0], true);
                var ok = got.Wait(TimeSpan.FromSeconds(10));
                capture.Stop();
                encoder?.Dispose();
                Check("capture-frame", ok, ok ? "frame received" : "no frame within 10 s (is a desktop session active?)");
                Check("encode", encodeResult is not null && !encodeResult.StartsWith("ERROR"), encodeResult ?? "not run");
            }
            catch (Exception ex)
            {
                Check("capture-frame", false, ex.GetType().Name + ": " + ex.Message);
            }
        }

        // 4. full host startup: LAN endpoint answers /info
        try
        {
            await using var controller = new HostController();
            var s = controller.SettingsStore.Current.Clone();
            s.LocalSignalingPort = 47899;
            s.InternetAccessEnabled = false;
            await controller.Runtime.ApplyAsync(s);
            using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(5) };
            var info = await http.GetStringAsync("http://127.0.0.1:47899/info");
            Check("lan-endpoint", info.Contains(controller.Identity.DeviceId), info);
        }
        catch (Exception ex)
        {
            Check("lan-endpoint", false, ex.Message);
        }

        var report = new
        {
            os = RuntimeInformation.OSDescription,
            dotnet = RuntimeInformation.FrameworkDescription,
            passed = checks.Count - failed,
            failed,
            checks,
        };
        await File.WriteAllTextAsync(outputPath, JsonSerializer.Serialize(report, new JsonSerializerOptions { WriteIndented = true }));
        return failed == 0 ? 0 : 1;
    }
}
