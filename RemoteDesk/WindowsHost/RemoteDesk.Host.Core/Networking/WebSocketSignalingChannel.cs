using System.Net.WebSockets;
using System.Text;
using RemoteDesk.Shared.Constants;
using RemoteDesk.Shared.Protocol;

namespace RemoteDesk.Host.Core.Networking;

/// <summary>Direct LAN signaling: one WebSocket accepted by <see cref="LocalSignalingServer"/>.</summary>
public sealed class WebSocketSignalingChannel(WebSocket socket, string remoteAddress) : ISignalingChannel
{
    private readonly SemaphoreSlim _sendLock = new(1, 1);
    private readonly TaskCompletionSource _closed = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private int _closedFlag;

    public string Description { get; } = "LAN " + remoteAddress;
    public bool IsLocal => true;
    public Task Completion => _closed.Task;

    public event Action<SignalMessage>? MessageReceived;
    public event Action? Closed;

    public async Task SendAsync(SignalMessage message)
    {
        var bytes = Encoding.UTF8.GetBytes(ProtocolJson.Serialize(message));
        await _sendLock.WaitAsync().ConfigureAwait(false);
        try
        {
            if (socket.State == WebSocketState.Open)
                await socket.SendAsync(bytes, WebSocketMessageType.Text, true, CancellationToken.None).ConfigureAwait(false);
        }
        catch (Exception ex) when (ex is WebSocketException or ObjectDisposedException)
        {
        }
        finally
        {
            _sendLock.Release();
        }
    }

    /// <summary>Receive loop; returns when the socket closes.</summary>
    public async Task RunAsync(CancellationToken ct)
    {
        var buffer = new byte[8192];
        using var ms = new MemoryStream();
        var bucket = new RateGate(30, 200);
        try
        {
            while (!ct.IsCancellationRequested && socket.State == WebSocketState.Open)
            {
                var result = await socket.ReceiveAsync(buffer, ct).ConfigureAwait(false);
                if (result.MessageType == WebSocketMessageType.Close) break;
                ms.Write(buffer, 0, result.Count);
                if (ms.Length > ProtocolConstants.MaxMessageBytes) break;
                if (!result.EndOfMessage) continue;
                var text = Encoding.UTF8.GetString(ms.GetBuffer(), 0, (int)ms.Length);
                ms.SetLength(0);
                if (!bucket.TryTake()) continue;
                if (ProtocolJson.TryParseSignal(text) is { } message) MessageReceived?.Invoke(message);
            }
        }
        catch (Exception ex) when (ex is WebSocketException or OperationCanceledException)
        {
        }
        finally
        {
            await CloseAsync();
        }
    }

    public async Task CloseAsync()
    {
        if (Interlocked.Exchange(ref _closedFlag, 1) == 1) return;
        try
        {
            if (socket.State is WebSocketState.Open or WebSocketState.CloseReceived)
            {
                using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(2));
                await socket.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "bye", cts.Token).ConfigureAwait(false);
            }
        }
        catch (Exception ex) when (ex is WebSocketException or OperationCanceledException or ObjectDisposedException)
        {
        }
        Closed?.Invoke();
        _closed.TrySetResult();
    }
}

/// <summary>Minimal token bucket for per-connection message limits on the host.</summary>
internal sealed class RateGate(double perSecond, double burst)
{
    private readonly double _burst = burst;
    private double _tokens = burst;
    private long _last = Environment.TickCount64;

    public bool TryTake()
    {
        var now = Environment.TickCount64;
        _tokens = Math.Min(_burst, _tokens + (now - _last) / 1000.0 * perSecond);
        _last = now;
        if (_tokens < 1) return false;
        _tokens--;
        return true;
    }
}
