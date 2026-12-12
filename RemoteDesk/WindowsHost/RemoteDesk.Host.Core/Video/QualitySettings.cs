using RemoteDesk.Shared.Models;

namespace RemoteDesk.Host.Core.Video;

/// <summary>Starting point and limits for each quality profile. Adaptive bitrate moves within the limits.</summary>
public sealed record QualitySettings(int MaxHeight, int Fps, int StartKbps, int MinKbps, int MaxKbps)
{
    public static QualitySettings For(QualityProfile profile, int maxFpsSetting) => profile switch
    {
        QualityProfile.Economy => new(720, Math.Min(30, maxFpsSetting), 1500, 300, 3000),
        QualityProfile.High => new(2160, Math.Min(60, maxFpsSetting), 16000, 3000, 40000),
        _ => new(1080, Math.Min(60, maxFpsSetting), 6000, 800, 12000),
    };

    /// <summary>Output size for a captured size: keeps aspect ratio, never upscales, even dimensions.</summary>
    public (int Width, int Height) OutputSize(int captureWidth, int captureHeight)
    {
        if (captureHeight <= MaxHeight) return (captureWidth & ~1, captureHeight & ~1);
        var scale = (double)MaxHeight / captureHeight;
        return ((int)(captureWidth * scale) & ~1, MaxHeight & ~1);
    }
}
