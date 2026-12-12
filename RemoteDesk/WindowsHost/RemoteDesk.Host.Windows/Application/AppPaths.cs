using System;
using System.IO;

namespace RemoteDesk.Host.Windows.Application;

public static class AppPaths
{
    /// <summary>%AppData%\RemoteDesk — settings, identity (DPAPI), trusted devices.</summary>
    public static string DataDirectory { get; } =
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "RemoteDesk");

    /// <summary>%LocalAppData%\RemoteDesk\logs — rolling daily logs (no secrets are logged).</summary>
    public static string LogDirectory { get; } =
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "RemoteDesk", "logs");

    public static string ExecutablePath => Environment.ProcessPath ?? Path.Combine(AppContext.BaseDirectory, "RemoteDesk.Host.exe");
}
