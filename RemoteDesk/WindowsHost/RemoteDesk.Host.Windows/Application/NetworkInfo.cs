using System.Collections.Generic;
using System.Linq;
using System.Net.NetworkInformation;
using System.Net.Sockets;

namespace RemoteDesk.Host.Windows.Application;

public static class NetworkInfo
{
    /// <summary>IPv4 addresses of active, non-virtual adapters that have a gateway (i.e. real LAN/Wi-Fi).</summary>
    public static IReadOnlyList<string> LanAddresses()
    {
        var result = new List<(string Ip, bool Gateway)>();
        foreach (var nic in NetworkInterface.GetAllNetworkInterfaces())
        {
            if (nic.OperationalStatus != OperationalStatus.Up) continue;
            if (nic.NetworkInterfaceType is NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel) continue;
            var desc = (nic.Description + " " + nic.Name).ToLowerInvariant();
            if (desc.Contains("virtual") || desc.Contains("vethernet") || desc.Contains("hyper-v") || desc.Contains("vpn") || desc.Contains("wsl")) continue;
            var props = nic.GetIPProperties();
            var hasGateway = props.GatewayAddresses.Any(g => g.Address.AddressFamily == AddressFamily.InterNetwork && !g.Address.Equals(System.Net.IPAddress.Any));
            foreach (var a in props.UnicastAddresses)
                if (a.Address.AddressFamily == AddressFamily.InterNetwork && !System.Net.IPAddress.IsLoopback(a.Address) && !a.Address.ToString().StartsWith("169.254."))
                    result.Add((a.Address.ToString(), hasGateway));
        }
        return result.OrderByDescending(r => r.Gateway).Select(r => r.Ip).Distinct().ToList();
    }
}
