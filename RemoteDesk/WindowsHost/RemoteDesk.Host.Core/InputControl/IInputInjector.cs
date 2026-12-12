using RemoteDesk.Shared.Models;

namespace RemoteDesk.Host.Core.InputControl;

/// <summary>
/// Platform input primitives. The Windows implementation uses SendInput, which works in the
/// interactive user session only: it cannot reach the secure desktop (UAC prompt, Ctrl+Alt+Del
/// screen, lock screen) and cannot drive windows of elevated apps unless the host itself runs
/// elevated. These are Windows security boundaries and RemoteDesk does not try to bypass them.
/// </summary>
public interface IInputInjector
{
    /// <summary>Moves the pointer to a point of the virtual desktop, in physical pixels.</summary>
    void MoveAbsolute(int x, int y);

    /// <summary>Moves the pointer by a delta in physical pixels.</summary>
    void MoveRelative(int dx, int dy);

    void Button(MouseButton button, bool down);

    /// <summary>Wheel delta in Windows units (120 per notch). dy &gt; 0 scrolls up, dx &gt; 0 scrolls right.</summary>
    void Wheel(int dx, int dy);

    void Key(KeyMapping key, bool down);

    /// <summary>Types one UTF-16 code unit as a Unicode key event.</summary>
    void Unicode(char c, bool down);
}

public interface IMonitorProvider
{
    /// <summary>Monitors in physical pixels of the virtual desktop; index 0 is the first enumerated.</summary>
    IReadOnlyList<MonitorInfo> GetMonitors();
}

/// <summary>A key as Windows understands it: a set-1 scan code (preferred) or a virtual-key code.</summary>
public readonly record struct KeyMapping(ushort ScanCode, bool Extended, ushort VirtualKey = 0)
{
    public bool UsesScanCode => ScanCode != 0;
}
