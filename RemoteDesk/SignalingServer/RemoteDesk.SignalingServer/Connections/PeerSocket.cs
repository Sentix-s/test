using System.Net.WebSockets;
using System.Text;
using RemoteDesk.Shared.Constants;
using RemoteDesk.Shared.Protocol;

namespace RemoteDesk.SignalingServer.Connections;

public enum PeerRole { Unauthenticated, Host, Client }

/// <summary>One authenticated (or authenticating) WebSocket connection.</summary>
public sealed class PeerSocket(WebSocket socket, string remoteIp)
{
    private readonly SemaphoreSlim _sendLock = new(1, 1);

    public string ConnectionId { get; } = Guid.NewGuid().ToString("N");
    public string RemoteIp { get; } = remoteIp;
    public PeerRole Role { get; set; } = PeerRole.Unauthenticated;

    /// <summary>Host ID for hosts, public key (base64url) for clients.</summary>
    public string Identity { get; set; } = string.Empty;

    public string Name { get; set; } = string.Empty;
    public WebSocket Socket => socket;

    public async Task SendAsync(SignalMessage message, CancellationToken ct = default)
    {
        var bytes = Encoding.UTF8.GetBytes(ProtocolJson.Serialize(message));
        await _sendLock.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (socket.State == WebSocketState.Open)
                await socket.SendAsync(bytes, WebSocketMessageType.Text, true, ct).ConfigureAwait(false);
        }
        catch (WebSocketException)
        {
            // peer went away; the receive loop cleans up
        }
        finally
        {
            _sendLock.Release();
        }
    }

    /// <summary>Reads one complete text message, or null when the socket closed / message is invalid.</summary>
    public async Task<string?> ReceiveAsync(CancellationToken ct)
    {
        var buffer = new byte[8192];
        using var ms = new MemoryStream();
        while (true)
        {
            WebSocketReceiveResult result;
            try
            {
                result = await socket.ReceiveAsync(buffer, ct).ConfigureAwait(false);
            }
            catch (WebSocketException)
            {
                return null;
            }
            if (result.MessageType == WebSocketMessageType.Close) return null;
            if (result.MessageType != WebSocketMessageType.Text) return null;
            ms.Write(buffer, 0, result.Count);
            if (ms.Length > ProtocolConstants.MaxMessageBytes) return null;
            if (result.EndOfMessage) return Encoding.UTF8.GetString(ms.GetBuffer(), 0, (int)ms.Length);
        }
    }

    public async Task CloseAsync(WebSocketCloseStatus status, string reason)
    {
        try
        {
            if (socket.State is WebSocketState.Open or WebSocketState.CloseReceived)
            {
                using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(2));
                await socket.CloseOutputAsync(status, reason, cts.Token).ConfigureAwait(false);
            }
        }
        catch (Exception ex) when (ex is WebSocketException or OperationCanceledException or ObjectDisposedException)
        {
        }
    }
}
