using System;
using System.Collections.Generic;
using System.Linq;

namespace RemoteDesk.Host.Windows.Application;

/// <summary>
/// Content of the pairing QR code: remotedesk://pair?v=1&amp;id=…&amp;k=…&amp;n=…&amp;a=…&amp;s=…
/// It contains only public data (ID, public key, name, LAN addresses, server URL). Scanning it
/// pins the computer's key on the phone; the first connection still has to be accepted on the PC.
/// </summary>
public static class PairingLink
{
    public static string Build(string hostId, string hostKey, string name, IEnumerable<string> lanAddresses, int port, string? signalingUrl)
    {
        var parts = new List<string>
        {
            "v=1",
            "id=" + hostId,
            "k=" + hostKey,
            "n=" + Uri.EscapeDataString(name),
        };
        var addrs = lanAddresses.Take(3).Select(a => $"{a}:{port}").ToList();
        if (addrs.Count > 0) parts.Add("a=" + Uri.EscapeDataString(string.Join(",", addrs)));
        if (!string.IsNullOrWhiteSpace(signalingUrl)) parts.Add("s=" + Uri.EscapeDataString(signalingUrl.Trim()));
        return "remotedesk://pair?" + string.Join("&", parts);
    }

    /// <summary>
    /// The QR code content: an http:// address of this PC's built-in web client carrying the
    /// pairing link. The iPhone camera opens it in Safari (no app install needed); the native
    /// app reads the embedded remotedesk:// link from the "pair" parameter.
    /// </summary>
    public static string BuildWebUrl(string pairingLink, string lanAddress, int port) =>
        $"http://{lanAddress}:{port}/?pair={Uri.EscapeDataString(pairingLink)}";
}
