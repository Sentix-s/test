using System;
using System.Runtime.InteropServices;
using Microsoft.Extensions.Logging;
using RemoteDesk.Host.Core.InputControl;
using RemoteDesk.Shared.Models;
using static RemoteDesk.Host.Windows.Interop.NativeMethods;

namespace RemoteDesk.Host.Windows.InputControl;

/// <summary>
/// Injects input with SendInput into the interactive desktop of the current user.
/// Limits (Windows security boundaries, intentionally not bypassed):
///  • the secure desktop (UAC consent, Ctrl+Alt+Del, lock/sign-in screen) is unreachable;
///  • windows of elevated apps ignore input from a non-elevated process (UIPI);
///  • Ctrl+Alt+Del itself (Secure Attention Sequence) cannot be synthesised.
/// </summary>
public sealed class SendInputInjector(ILogger<SendInputInjector> log) : IInputInjector
{
    private static readonly int InputSize = Marshal.SizeOf<INPUT>();
    private DateTime _lastBlockedLog = DateTime.MinValue;

    public void MoveAbsolute(int x, int y)
    {
        var vx = GetSystemMetrics(SM_XVIRTUALSCREEN);
        var vy = GetSystemMetrics(SM_YVIRTUALSCREEN);
        var vw = Math.Max(1, GetSystemMetrics(SM_CXVIRTUALSCREEN) - 1);
        var vh = Math.Max(1, GetSystemMetrics(SM_CYVIRTUALSCREEN) - 1);
        // Normalised 0..65535 over the whole virtual desktop (all monitors).
        var nx = (int)Math.Round((x - vx) * 65535.0 / vw);
        var ny = (int)Math.Round((y - vy) * 65535.0 / vh);
        Mouse(nx, ny, 0, MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK);
    }

    public void MoveRelative(int dx, int dy)
    {
        // Relative SendInput moves are subject to Windows pointer acceleration ("Enhance pointer
        // precision"); the phone already applies its own curve, so move to an absolute target.
        if (GetCursorPos(out var p)) MoveAbsolute(p.X + dx, p.Y + dy);
        else Mouse(dx, dy, 0, MOUSEEVENTF_MOVE);
    }

    public void Button(MouseButton button, bool down)
    {
        var (flags, data) = button switch
        {
            MouseButton.Left => (down ? MOUSEEVENTF_LEFTDOWN : MOUSEEVENTF_LEFTUP, 0u),
            MouseButton.Right => (down ? MOUSEEVENTF_RIGHTDOWN : MOUSEEVENTF_RIGHTUP, 0u),
            MouseButton.Middle => (down ? MOUSEEVENTF_MIDDLEDOWN : MOUSEEVENTF_MIDDLEUP, 0u),
            MouseButton.X1 => (down ? MOUSEEVENTF_XDOWN : MOUSEEVENTF_XUP, XBUTTON1),
            MouseButton.X2 => (down ? MOUSEEVENTF_XDOWN : MOUSEEVENTF_XUP, XBUTTON2),
            _ => (0u, 0u),
        };
        if (flags != 0) Mouse(0, 0, data, flags);
    }

    public void Wheel(int dx, int dy)
    {
        if (dy != 0) Mouse(0, 0, unchecked((uint)dy), MOUSEEVENTF_WHEEL);
        if (dx != 0) Mouse(0, 0, unchecked((uint)dx), MOUSEEVENTF_HWHEEL);
    }

    public void Key(KeyMapping key, bool down)
    {
        var input = new INPUT { type = INPUT_KEYBOARD };
        if (key.UsesScanCode)
        {
            input.u.ki.wScan = key.ScanCode;
            input.u.ki.dwFlags = KEYEVENTF_SCANCODE;
        }
        else
        {
            input.u.ki.wVk = key.VirtualKey;
        }
        if (key.Extended) input.u.ki.dwFlags |= KEYEVENTF_EXTENDEDKEY;
        if (!down) input.u.ki.dwFlags |= KEYEVENTF_KEYUP;
        Send(input);
    }

    public void Unicode(char c, bool down)
    {
        var input = new INPUT { type = INPUT_KEYBOARD };
        input.u.ki.wScan = c;
        input.u.ki.dwFlags = KEYEVENTF_UNICODE | (down ? 0 : KEYEVENTF_KEYUP);
        Send(input);
    }

    private void Mouse(int dx, int dy, uint data, uint flags)
    {
        var input = new INPUT { type = INPUT_MOUSE };
        input.u.mi.dx = dx;
        input.u.mi.dy = dy;
        input.u.mi.mouseData = data;
        input.u.mi.dwFlags = flags;
        Send(input);
    }

    private void Send(INPUT input)
    {
        if (SendInput(1, [input], InputSize) == 1) return;
        // 0 = blocked: secure desktop is active or the foreground window is elevated.
        if (DateTime.UtcNow - _lastBlockedLog > TimeSpan.FromSeconds(10))
        {
            _lastBlockedLog = DateTime.UtcNow;
            log.LogInformation("Input blocked by Windows (secure desktop or elevated window), error {Error}", Marshal.GetLastWin32Error());
        }
    }
}
