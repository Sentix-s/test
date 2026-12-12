using System;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Threading;
using RemoteDesk.Host.Core.Core;
using RemoteDesk.Shared.Constants;
using RemoteDesk.Shared.Crypto;

namespace RemoteDesk.Host.Windows.UI;

/// <summary>
/// Confirmation for a device that is not trusted yet. Shows the 6-digit code the phone displays.
/// "Accept" is enabled after a short delay so a stray Enter/click cannot approve by accident.
/// </summary>
public partial class PairingWindow : Window
{
    private readonly TaskCompletionSource<bool> _result = new();
    private readonly DispatcherTimer _timer;
    private int _secondsLeft = (int)ProtocolConstants.PairingConfirmationTimeout.TotalSeconds;
    private int _armDelay = 2;

    public PairingWindow(PairingRequest request)
    {
        InitializeComponent();
        ClientNameText.Text = request.ClientName;
        DetailsText.Text = $"Device {DeviceIds.Format(request.ClientDeviceId)} · via {request.Via}";
        SasText.Text = request.Sas.Length == 6 ? $"{request.Sas[..3]} {request.Sas[3..]}" : request.Sas;
        AcceptButton.IsEnabled = false;
        UpdateAcceptText();
        _timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1) };
        _timer.Tick += (_, _) =>
        {
            _secondsLeft--;
            if (_armDelay > 0 && --_armDelay == 0) AcceptButton.IsEnabled = true;
            UpdateAcceptText();
            if (_secondsLeft <= 0) Complete(false);
        };
        _timer.Start();
        Closed += (_, _) => Complete(false);
        MouseLeftButtonDown += (_, _) => DragMove();
    }

    public Task<bool> Result => _result.Task;

    public static Task<bool> AskAsync(PairingRequest request, CancellationToken ct)
    {
        var dispatcher = System.Windows.Application.Current.Dispatcher;
        return dispatcher.Invoke(() =>
        {
            var window = new PairingWindow(request);
            ct.Register(() => dispatcher.BeginInvoke(() => window.Complete(false)));
            window.Show();
            window.Activate();
            return window.Result;
        });
    }

    private void UpdateAcceptText() => AcceptButton.Content = $"Accept ({_secondsLeft}s)";

    private void Accept_Click(object sender, RoutedEventArgs e) => Complete(true);

    private void Deny_Click(object sender, RoutedEventArgs e) => Complete(false);

    private void Complete(bool accepted)
    {
        if (!_result.TrySetResult(accepted)) return;
        _timer.Stop();
        if (IsLoaded) Close();
    }
}
