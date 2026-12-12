using System.Windows;
using System.Windows.Controls;

namespace RemoteDesk.Host.Windows.UI.Pages;

public partial class SettingsPage : UserControl
{
    private bool _loading;

    public SettingsPage()
    {
        InitializeComponent();
        // PasswordBox.Password is not bindable (by design); sync it by hand.
        IsVisibleChanged += (_, _) => LoadAccessKey();
        DataContextChanged += (_, _) => LoadAccessKey();
    }

    private void LoadAccessKey()
    {
        if (DataContext is not MainViewModel vm) return;
        _loading = true;
        AccessKeyBox.Password = vm.EditAccessKey;
        _loading = false;
    }

    private void AccessKeyBox_PasswordChanged(object sender, RoutedEventArgs e)
    {
        if (!_loading && DataContext is MainViewModel vm) vm.EditAccessKey = AccessKeyBox.Password;
    }
}
