using System;
using System.Drawing;
using System.Windows.Forms;

namespace RemoteDesk.Host.Windows.UI;

/// <summary>Notification-area icon with a dark context menu.</summary>
public sealed class TrayIcon : IDisposable
{
    private readonly NotifyIcon _icon;
    private readonly ToolStripMenuItem _accessItem;
    private readonly ToolStripMenuItem _disconnectItem;

    public TrayIcon(Action open, Action<bool> setAccess, Action disconnectAll, Action exit)
    {
        var menu = new ContextMenuStrip { Renderer = new DarkRenderer(), ShowImageMargin = false, Font = new Font("Segoe UI", 9.5f) };
        menu.Items.Add(new ToolStripMenuItem("Open RemoteDesk", null, (_, _) => open()) { Font = new Font("Segoe UI", 9.5f, FontStyle.Bold) });
        menu.Items.Add(new ToolStripSeparator());
        _accessItem = new ToolStripMenuItem("Remote access enabled", null, (_, _) => setAccess(!_accessItem!.Checked)) { CheckOnClick = false };
        menu.Items.Add(_accessItem);
        _disconnectItem = new ToolStripMenuItem("Disconnect all sessions", null, (_, _) => disconnectAll()) { Enabled = false };
        menu.Items.Add(_disconnectItem);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(new ToolStripMenuItem("Exit", null, (_, _) => exit()));
        foreach (ToolStripItem item in menu.Items) item.ForeColor = Color.FromArgb(0xEC, 0xEE, 0xF4);

        var stream = System.Windows.Application.GetResourceStream(new Uri("pack://application:,,,/Assets/remotedesk.ico"))!.Stream;
        _icon = new NotifyIcon
        {
            Icon = new Icon(stream, SystemInformation.SmallIconSize),
            Text = "RemoteDesk",
            ContextMenuStrip = menu,
            Visible = true,
        };
        _icon.DoubleClick += (_, _) => open();
        _icon.MouseClick += (_, e) => { if (e.Button == MouseButtons.Left) open(); };
    }

    public void Update(string hostId, bool accessEnabled, bool controlled, string controlledBy)
    {
        _accessItem.Checked = accessEnabled;
        _disconnectItem.Enabled = controlled;
        var text = controlled ? $"RemoteDesk — controlled by {controlledBy}" : $"RemoteDesk — ID {hostId}" + (accessEnabled ? "" : " (off)");
        _icon.Text = text.Length > 127 ? text[..127] : text;
    }

    public void Notify(string title, string text) => _icon.ShowBalloonTip(4000, title, text, ToolTipIcon.Info);

    public void Dispose()
    {
        _icon.Visible = false;
        _icon.Dispose();
    }

    private sealed class DarkRenderer() : ToolStripProfessionalRenderer(new DarkColors())
    {
        protected override void OnRenderItemCheck(ToolStripItemImageRenderEventArgs e)
        {
            var r = new Rectangle(e.ImageRectangle.X, e.ImageRectangle.Y, e.ImageRectangle.Width, e.ImageRectangle.Height);
            TextRenderer.DrawText(e.Graphics, "✓", e.Item.Font, r, e.Item.ForeColor);
        }
    }

    private sealed class DarkColors : ProfessionalColorTable
    {
        private static readonly Color Bg = Color.FromArgb(0x18, 0x1C, 0x25);
        private static readonly Color Hover = Color.FromArgb(0x26, 0x2B, 0x37);
        public override Color ToolStripDropDownBackground => Bg;
        public override Color MenuBorder => Color.FromArgb(0x2E, 0x33, 0x40);
        public override Color MenuItemBorder => Hover;
        public override Color MenuItemSelected => Hover;
        public override Color MenuItemSelectedGradientBegin => Hover;
        public override Color MenuItemSelectedGradientEnd => Hover;
        public override Color SeparatorDark => Color.FromArgb(0x2E, 0x33, 0x40);
        public override Color SeparatorLight => Bg;
        public override Color ImageMarginGradientBegin => Bg;
        public override Color ImageMarginGradientMiddle => Bg;
        public override Color ImageMarginGradientEnd => Bg;
        public override Color CheckBackground => Bg;
        public override Color CheckSelectedBackground => Hover;
    }
}
