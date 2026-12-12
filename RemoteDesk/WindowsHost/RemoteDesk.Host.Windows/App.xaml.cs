using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using Microsoft.Extensions.Logging;
using RemoteDesk.Host.Windows.Application;
using RemoteDesk.Host.Windows.UI;
using RemoteDesk.Shared.Crypto;

namespace RemoteDesk.Host.Windows;

public partial class App : System.Windows.Application
{
    private const string MutexName = @"Local\RemoteDesk.Host.SingleInstance";
    private const string ShowEventName = @"Local\RemoteDesk.Host.Show";

    private Mutex? _singleInstance;
    private EventWaitHandle? _showEvent;
    private HostController? _host;
    private MainWindow? _window;
    private MainViewModel? _viewModel;
    private TrayIcon? _tray;
    private SessionIndicatorWindow? _indicator;

    protected override async void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);

        var smoke = Array.IndexOf(e.Args, "--smoke-test");
        if (smoke >= 0)
        {
            var output = smoke + 1 < e.Args.Length ? e.Args[smoke + 1] : "smoke-test.json";
            Shutdown(await SmokeTest.RunAsync(output));
            return;
        }

        // Single instance: a second launch just brings the running window to the front.
        _singleInstance = new Mutex(true, MutexName, out var isFirst);
        _showEvent = new EventWaitHandle(false, EventResetMode.AutoReset, ShowEventName);
        if (!isFirst && !e.Args.Contains("--restart"))
        {
            _showEvent.Set();
            Shutdown();
            return;
        }
        if (!isFirst)
        {
            // --restart: wait for the old instance to exit
            try { _singleInstance.WaitOne(TimeSpan.FromSeconds(10)); } catch (AbandonedMutexException) { }
        }

        DispatcherUnhandledException += (_, args) =>
        {
            _host?.Log.LogCritical(args.Exception, "Unhandled UI exception");
            args.Handled = true;
        };
        AppDomain.CurrentDomain.UnhandledException += (_, args) => _host?.Log.LogCritical(args.ExceptionObject as Exception, "Unhandled exception");
        TaskScheduler.UnobservedTaskException += (_, args) => { _host?.Log.LogError(args.Exception, "Unobserved task exception"); args.SetObserved(); };

        try
        {
            _host = new HostController();
        }
        catch (Exception ex)
        {
            MessageBox.Show("RemoteDesk could not start:\n\n" + ex.Message, "RemoteDesk", MessageBoxButton.OK, MessageBoxImage.Error);
            Shutdown(1);
            return;
        }

        _host.ApprovalHandler = (request, ct) =>
        {
            Dispatcher.BeginInvoke(() => _tray?.Notify("New device", $"{request.ClientName} wants to connect. Check the code {request.Sas}."));
            return PairingWindow.AskAsync(request, ct);
        };

        _viewModel = new MainViewModel(_host);
        _window = new MainWindow(_viewModel);
        _tray = new TrayIcon(ShowMainWindow, SetAccess, () => _ = _host.Runtime.Sessions.DisconnectAllAsync(), ExitApp);
        _viewModel.ControlStateChanged += OnControlStateChanged;
        _viewModel.PropertyChanged += (_, _) => UpdateTray();
        UpdateTray();

        // Keep the autostart entry in sync with the setting (e.g. after reinstalling to another folder).
        try { AutoStart.Set(_host.SettingsStore.Current.StartWithWindows); } catch (Exception ex) { _host.Log.LogWarning(ex, "Autostart"); }

        var autostarted = e.Args.Contains(AutoStart.AutostartArgument);
        if (!(autostarted && _host.SettingsStore.Current.StartMinimized)) ShowMainWindow();
        else _tray.Notify("RemoteDesk is running", $"Computer ID {DeviceIds.Format(_host.Identity.DeviceId)}");

        new Thread(() =>
        {
            while (_showEvent.WaitOne()) Dispatcher.BeginInvoke(ShowMainWindow);
        }) { IsBackground = true, Name = "RemoteDesk show listener" }.Start();

        await _host.StartAsync();
    }

    private void OnControlStateChanged(bool controlled, string by)
    {
        UpdateTray();
        if (controlled && _host!.SettingsStore.Current.ShowSessionIndicator)
        {
            _indicator ??= new SessionIndicatorWindow(() => _ = _host.Runtime.Sessions.DisconnectAllAsync());
            _indicator.SetText(by);
            if (!_indicator.IsVisible) _indicator.Show();
        }
        else if (!controlled && _indicator is not null)
        {
            _indicator.Close();
            _indicator = null;
        }
    }

    private void UpdateTray()
    {
        if (_tray is null || _viewModel is null) return;
        _tray.Update(_viewModel.HostId, _viewModel.RemoteAccessEnabled, _viewModel.IsControlled, _viewModel.ControlledBy);
    }

    private void SetAccess(bool enabled)
    {
        if (_viewModel is not null) _viewModel.RemoteAccessEnabled = enabled;
        UpdateTray();
    }

    private void ShowMainWindow()
    {
        if (_window is null) return;
        _window.Show();
        if (_window.WindowState == WindowState.Minimized) _window.WindowState = WindowState.Normal;
        _window.Activate();
    }

    private async void ExitApp()
    {
        _tray?.Dispose();
        _tray = null;
        _indicator?.Close();
        if (_window is not null)
        {
            _window.AllowClose = true;
            _window.Close();
        }
        if (_host is not null) await _host.DisposeAsync();
        Shutdown();
    }

    protected override void OnExit(ExitEventArgs e)
    {
        _tray?.Dispose();
        try { _singleInstance?.ReleaseMutex(); } catch (ApplicationException) { }
        base.OnExit(e);
    }
}
