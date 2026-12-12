using Microsoft.Win32;

namespace RemoteDesk.Host.Windows.Application;

/// <summary>Per-user autostart via HKCU\...\Run (no admin rights, visible in Task Manager › Startup).</summary>
public static class AutoStart
{
    private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string ValueName = "RemoteDesk";
    public const string AutostartArgument = "--autostart";

    public static bool IsEnabled()
    {
        using var key = Registry.CurrentUser.OpenSubKey(RunKey);
        return key?.GetValue(ValueName) is string;
    }

    public static void Set(bool enabled)
    {
        using var key = Registry.CurrentUser.CreateSubKey(RunKey);
        if (enabled) key.SetValue(ValueName, $"\"{AppPaths.ExecutablePath}\" {AutostartArgument}");
        else key.DeleteValue(ValueName, throwOnMissingValue: false);
    }
}
