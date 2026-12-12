using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using RemoteDesk.Host.Core.InputControl;
using RemoteDesk.Shared.Models;
using static RemoteDesk.Host.Windows.Interop.NativeMethods;

namespace RemoteDesk.Host.Windows.ScreenCapture;

/// <summary>Enumerates displays in physical pixels (the process is Per-Monitor-V2 DPI aware).</summary>
public sealed class WindowsMonitorProvider : IMonitorProvider
{
    public IReadOnlyList<MonitorInfo> GetMonitors()
    {
        var list = new List<MonitorInfo>();
        foreach (var (_, info) in Enumerate()) list.Add(info with { Index = list.Count });
        return list;
    }

    /// <summary>HMONITOR for a monitor previously returned by <see cref="GetMonitors"/>.</summary>
    public static IntPtr FindHandle(MonitorInfo monitor)
    {
        foreach (var (handle, info) in Enumerate())
            if (info.X == monitor.X && info.Y == monitor.Y && info.Width == monitor.Width && info.Height == monitor.Height)
                return handle;
        return IntPtr.Zero;
    }

    private static List<(IntPtr Handle, MonitorInfo Info)> Enumerate()
    {
        var result = new List<(IntPtr, MonitorInfo)>();
        EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr h, IntPtr _, ref RECT _, IntPtr _) =>
        {
            var mi = new MONITORINFOEX { cbSize = Marshal.SizeOf<MONITORINFOEX>() };
            if (GetMonitorInfo(h, ref mi))
            {
                var r = mi.rcMonitor;
                var primary = (mi.dwFlags & MONITORINFOF_PRIMARY) != 0;
                var name = (mi.szDevice ?? "Display").Replace(@"\\.\", "");
                result.Add((h, new MonitorInfo(0, name, r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top, primary)));
            }
            return true;
        }, IntPtr.Zero);
        // Primary first, then left-to-right: stable, intuitive indexes for the phone.
        result.Sort((a, b) => a.Item2.Primary != b.Item2.Primary ? (a.Item2.Primary ? -1 : 1) : a.Item2.X != b.Item2.X ? a.Item2.X.CompareTo(b.Item2.X) : a.Item2.Y.CompareTo(b.Item2.Y));
        return result;
    }
}
