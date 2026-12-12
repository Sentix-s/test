using System;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;

namespace RemoteDesk.Host.Windows.UI;

/// <summary>
/// Always-on-top red bar at the top of the primary screen while someone controls the PC.
/// It is excluded from screen capture (SetWindowDisplayAffinity) so it never covers the
/// phone's view, but the person in front of the PC always sees it.
/// </summary>
public partial class SessionIndicatorWindow : Window
{
    private const uint WDA_EXCLUDEFROMCAPTURE = 0x11;

    [DllImport("user32.dll")]
    private static extern bool SetWindowDisplayAffinity(IntPtr hwnd, uint affinity);

    public SessionIndicatorWindow(Action disconnect)
    {
        InitializeComponent();
        Disconnect = disconnect;
        SourceInitialized += (_, _) => SetWindowDisplayAffinity(new WindowInteropHelper(this).Handle, WDA_EXCLUDEFROMCAPTURE);
        SizeChanged += (_, _) => Reposition();
    }

    private Action Disconnect { get; }

    public void SetText(string controlledBy) =>
        Label.Text = string.IsNullOrEmpty(controlledBy) ? "Remote control active" : $"Remote control active · {controlledBy}";

    private void Reposition()
    {
        var area = SystemParameters.WorkArea;
        Left = area.Left + (area.Width - ActualWidth) / 2;
        Top = area.Top;
    }

    private void Disconnect_Click(object sender, RoutedEventArgs e) => Disconnect();
}
