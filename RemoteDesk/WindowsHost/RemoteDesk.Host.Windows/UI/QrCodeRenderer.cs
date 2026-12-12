using System.IO;
using System.Windows.Media.Imaging;
using QRCoder;

namespace RemoteDesk.Host.Windows.UI;

public static class QrCodeRenderer
{
    /// <summary>Renders a QR code as a frozen bitmap (light modules on transparent, scanned from a dark UI).</summary>
    public static BitmapSource Render(string payload)
    {
        using var generator = new QRCodeGenerator();
        using var data = generator.CreateQrCode(payload, QRCodeGenerator.ECCLevel.M);
        var png = new PngByteQRCode(data).GetGraphic(8, [0x0B, 0x0D, 0x12], [0xFF, 0xFF, 0xFF], drawQuietZones: true);
        var image = new BitmapImage();
        using var ms = new MemoryStream(png);
        image.BeginInit();
        image.CacheOption = BitmapCacheOption.OnLoad;
        image.StreamSource = ms;
        image.EndInit();
        image.Freeze();
        return image;
    }
}
