using Makaretu.Dns;
using Microsoft.Extensions.Logging;
using RemoteDesk.Shared.Constants;

namespace RemoteDesk.Host.Core.Networking;

/// <summary>
/// Announces the host on the LAN as DNS-SD service "_remotedesk._tcp" so the phone finds it
/// without typing an IP address. The TXT record carries only public data: protocol version,
/// computer ID, display name and the public identity key (lets the phone pin the key).
/// </summary>
public sealed class MdnsAdvertiser : IDisposable
{
    private readonly ILogger _log;
    private MulticastService? _mdns;
    private ServiceDiscovery? _sd;
    private ServiceProfile? _profile;

    public MdnsAdvertiser(ILoggerFactory loggerFactory) => _log = loggerFactory.CreateLogger<MdnsAdvertiser>();

    public bool IsRunning => _sd is not null;

    public void Start(string instanceName, ushort port, HostInfoDocument info)
    {
        Stop();
        try
        {
            _mdns = new MulticastService();
            _sd = new ServiceDiscovery(_mdns);
            // DNS labels are limited to 63 bytes; make the instance unique per computer.
            var label = MakeLabel($"{instanceName} {info.HostId}");
            _profile = new ServiceProfile(label, ProtocolConstants.MdnsServiceType, port);
            _profile.AddProperty("v", info.Protocol.ToString());
            _profile.AddProperty("id", info.HostId);
            _profile.AddProperty("name", Truncate(info.Name, 60));
            _profile.AddProperty("pk", info.HostKey);
            _sd.Advertise(_profile);
            _mdns.Start();
            _sd.Announce(_profile);
            _log.LogInformation("mDNS: advertising '{Label}' on port {Port}", label, port);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "mDNS advertisement failed; phones can still connect by ID or address");
            Stop();
        }
    }

    public void Stop()
    {
        try
        {
            if (_sd is not null && _profile is not null) _sd.Unadvertise(_profile);
        }
        catch (Exception ex)
        {
            _log.LogDebug("mDNS unadvertise: {Error}", ex.Message);
        }
        _sd?.Dispose();
        _mdns?.Stop();
        _mdns?.Dispose();
        _sd = null;
        _mdns = null;
        _profile = null;
    }

    public void Dispose() => Stop();

    internal static string MakeLabel(string s)
    {
        var clean = new string(s.Where(c => char.IsLetterOrDigit(c) || c is ' ' or '-').ToArray()).Trim();
        if (clean.Length == 0) clean = "RemoteDesk";
        while (System.Text.Encoding.UTF8.GetByteCount(clean) > 63) clean = clean[1..];
        return clean;
    }

    private static string Truncate(string s, int max) => s.Length <= max ? s : s[..max];
}
