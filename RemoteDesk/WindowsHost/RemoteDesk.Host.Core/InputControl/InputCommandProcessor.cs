using RemoteDesk.Shared.Constants;
using RemoteDesk.Shared.Models;
using RemoteDesk.Shared.Protocol;

namespace RemoteDesk.Host.Core.InputControl;

/// <summary>
/// Validates input commands from an authenticated session and turns them into injector calls.
/// Tracks every key and button the session holds down so that nothing stays stuck when the
/// session ends, the network drops or the user switches monitors.
/// </summary>
public sealed class InputCommandProcessor : IDisposable
{
    private const int MaxShortcutKeys = 6;
    private const int MaxWheelDelta = 120 * 20;
    private const int MaxRelativeDelta = 8000;

    private readonly IInputInjector _injector;
    private readonly Func<MonitorInfo?> _activeMonitor;
    private readonly Lock _lock = new();
    private readonly List<int> _pressedKeys = [];
    private readonly HashSet<MouseButton> _pressedButtons = [];
    private double _remX, _remY;
    private bool _disposed;

    public InputCommandProcessor(IInputInjector injector, Func<MonitorInfo?> activeMonitor)
    {
        _injector = injector;
        _activeMonitor = activeMonitor;
    }

    public int PressedKeyCount { get { lock (_lock) return _pressedKeys.Count; } }
    public int PressedButtonCount { get { lock (_lock) return _pressedButtons.Count; } }

    /// <summary>Returns true if the message was an input command and was valid.</summary>
    public bool Handle(ControlMessage message)
    {
        lock (_lock)
        {
            if (_disposed) return false;
            switch (message)
            {
                case MouseMove m: return MoveAbsolute(m.X, m.Y);
                case MouseMoveRelative r: return MoveRelative(r.Dx, r.Dy);
                case MouseButtonEvent b: return SetButton(b.Button, b.Down);
                case MouseClick c: return Click(c.Button, c.Count);
                case MouseWheel w: return Wheel(w.Dx, w.Dy);
                case KeyEvent k: return SetKey(k.Usage, k.Down);
                case TextInput t: return TypeText(t.Text);
                case Shortcut s: return PressShortcut(s.Usages);
                case RemoteDesk.Shared.Protocol.ReleaseAll: ReleaseAllLocked(); return true;
                default: return false;
            }
        }
    }

    public void ReleaseAll()
    {
        lock (_lock) ReleaseAllLocked();
    }

    public void Dispose()
    {
        lock (_lock)
        {
            if (_disposed) return;
            ReleaseAllLocked();
            _disposed = true;
        }
    }

    private bool MoveAbsolute(double x, double y)
    {
        if (!double.IsFinite(x) || !double.IsFinite(y)) return false;
        var mon = _activeMonitor();
        if (mon is null) return false;
        x = Math.Clamp(x, 0, 1);
        y = Math.Clamp(y, 0, 1);
        var px = mon.X + (int)Math.Round(x * (mon.Width - 1));
        var py = mon.Y + (int)Math.Round(y * (mon.Height - 1));
        _injector.MoveAbsolute(px, py);
        return true;
    }

    private bool MoveRelative(double dx, double dy)
    {
        if (!double.IsFinite(dx) || !double.IsFinite(dy)) return false;
        dx = Math.Clamp(dx, -MaxRelativeDelta, MaxRelativeDelta) + _remX;
        dy = Math.Clamp(dy, -MaxRelativeDelta, MaxRelativeDelta) + _remY;
        // Keep sub-pixel remainders so slow trackpad movements still accumulate.
        var ix = (int)Math.Truncate(dx);
        var iy = (int)Math.Truncate(dy);
        _remX = dx - ix;
        _remY = dy - iy;
        if (ix != 0 || iy != 0) _injector.MoveRelative(ix, iy);
        return true;
    }

    private bool SetButton(MouseButton button, bool down)
    {
        if (!Enum.IsDefined(button)) return false;
        if (down)
        {
            _pressedButtons.Add(button);
        }
        else if (!_pressedButtons.Remove(button))
        {
            return true; // release of a button we never pressed: ignore, don't inject
        }
        _injector.Button(button, down);
        return true;
    }

    private bool Click(MouseButton button, int count)
    {
        if (!Enum.IsDefined(button) || count is < 1 or > 3) return false;
        for (var i = 0; i < count; i++)
        {
            _injector.Button(button, true);
            _injector.Button(button, false);
        }
        _pressedButtons.Remove(button);
        return true;
    }

    private bool Wheel(int dx, int dy)
    {
        dx = Math.Clamp(dx, -MaxWheelDelta, MaxWheelDelta);
        dy = Math.Clamp(dy, -MaxWheelDelta, MaxWheelDelta);
        if (dx == 0 && dy == 0) return true;
        _injector.Wheel(dx, dy);
        return true;
    }

    private bool SetKey(int usage, bool down)
    {
        if (!HidKeyMap.TryMap(usage, out var mapping)) return false;
        var normalized = Normalize(usage);
        if (down)
        {
            if (!_pressedKeys.Contains(normalized)) _pressedKeys.Add(normalized);
        }
        else if (!_pressedKeys.Remove(normalized))
        {
            return true;
        }
        _injector.Key(mapping, down);
        return true;
    }

    private bool TypeText(string? text)
    {
        if (string.IsNullOrEmpty(text) || text.Length > ProtocolConstants.MaxTextInputLength) return false;
        foreach (var c in text)
        {
            switch (c)
            {
                case '\n':
                    TapUsage(0x28); // Enter
                    break;
                case '\r':
                    break;
                case '\t':
                    TapUsage(0x2B); // Tab
                    break;
                case '\b':
                    TapUsage(0x2A); // Backspace
                    break;
                default:
                    if (char.IsControl(c)) continue;
                    _injector.Unicode(c, true);
                    _injector.Unicode(c, false);
                    break;
            }
        }
        return true;
    }

    private bool PressShortcut(IReadOnlyList<int>? usages)
    {
        if (usages is null || usages.Count is 0 or > MaxShortcutKeys) return false;
        var mapped = new List<KeyMapping>(usages.Count);
        foreach (var u in usages)
        {
            if (!HidKeyMap.TryMap(u, out var m)) return false;
            mapped.Add(m);
        }
        foreach (var m in mapped) _injector.Key(m, true);
        for (var i = mapped.Count - 1; i >= 0; i--) _injector.Key(mapped[i], false);
        return true;
    }

    private void TapUsage(int id)
    {
        if (!HidKeyMap.TryMap(id, out var m)) return;
        _injector.Key(m, true);
        _injector.Key(m, false);
    }

    private void ReleaseAllLocked()
    {
        for (var i = _pressedKeys.Count - 1; i >= 0; i--)
        {
            if (HidKeyMap.TryMap(_pressedKeys[i], out var m)) _injector.Key(m, false);
        }
        _pressedKeys.Clear();
        foreach (var b in _pressedButtons) _injector.Button(b, false);
        _pressedButtons.Clear();
    }

    private static int Normalize(int usage) => usage is > 0 and <= 0xFF ? usage | (HidKeyMap.KeyboardPage << 16) : usage;
}
