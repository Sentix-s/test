namespace RemoteDesk.Host.Core.Core;

public sealed record PairingRequest(string ClientName, string ClientKey, string ClientDeviceId, string Sas, string Via);

/// <summary>
/// Asks the person at the computer whether a new device may connect. The Windows host shows a
/// topmost dialog with the device name and the 6-digit code that the phone displays as well.
/// </summary>
public interface IPairingApprover
{
    Task<bool> RequestApprovalAsync(PairingRequest request, CancellationToken cancellationToken);
}
