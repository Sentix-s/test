using System.Collections.Concurrent;
using System.Net.WebSockets;
using System.Text;
using Microsoft.Extensions.Logging;
using RemoteDesk.Host.Core.Core;
using RemoteDesk.Shared.Constants;
using RemoteDesk.Shared.Crypto;
using RemoteDesk.Shared.Models;
using RemoteDesk.Shared.Protocol;

namespace RemoteDesk.Host.Core.Networking;

public enum InternetStatus { Disabled, Connecting, Online, Offline, Rejected }

/// <summary>
/// Keeps the host registered at the Internet signaling server (outbound WebSocket only: no port
/// forwarding needed) and turns each incoming session into a <see cref="RelaySignalingChannel"/>.
/// Reconnects with exponential back-off after network changes or server restarts.
/// </summary>
public sealed class RemoteSignalingClient : IAsyncDisposable
{
    private readonly SessionManager _sessions;
    private readonly Ed25519Identity _identity;
    private readonly ILogger _log;
    private readonly ConcurrentDictionary<string, RelaySignalingChannel> _channels = new();
    private readonly SemaphoreSlim _sendLock = new(1, 1);
    private CancellationTokenSource? _cts;
    private Task? _loop;
    private ClientWebSocket? _socket;

    public RemoteSignalingClient(SessionManager sessions, Ed25519Identity identity, ILoggerFactory loggerFactory)
    {
        _sessions = sessions;
        _identity = identity;
        _log = loggerFactory.CreateLogger<RemoteSignalingClient>();
    }

    public InternetStatus Status { get; private set; } = InternetStatus.Disabled;
    public string? StatusDetail { get; private set; }
    public IReadOnlyList<IceServerConfig> IceServers { get; private set; } = [];

    public event Action? StatusChanged;

    public void Start(string serverUrl, string? accessKey, string hostName)
    {
        Stop();
        if (!Uri.TryCreate(serverUrl, UriKind.Absolute, out var uri) || uri.Scheme is not ("ws" or "wss"))
        {
            SetStatus(InternetStatus.Offline, "Invalid server address (expected wss://host/ws)");
            return;
        }
        _cts = new CancellationTokenSource();
        _loop = Task.Run(() => RunAsync(uri, accessKey, hostName, _cts.Token));
    }

    public void Stop()
    {
        _cts?.Cancel();
        _cts = null;
        foreach (var c in _channels.Values) _ = c.CloseAsync();
        _channels.Clear();
        try { _socket?.Abort(); } catch { /* ignore */ }
        SetStatus(InternetStatus.Disabled, null);
    }

    private async Task RunAsync(Uri uri, string? accessKey, string hostName, CancellationToken ct)
    {
        var delay = TimeSpan.FromSeconds(1);
        while (!ct.IsCancellationRequested)
        {
            SetStatus(InternetStatus.Connecting, uri.Host);
            var rejected = false;
            try
            {
                using var socket = new ClientWebSocket();
                socket.Options.KeepAliveInterval = TimeSpan.FromSeconds(20);
                _socket = socket;
                using (var connectCts = CancellationTokenSource.CreateLinkedTokenSource(ct))
                {
                    connectCts.CancelAfter(TimeSpan.FromSeconds(15));
                    await socket.ConnectAsync(uri, connectCts.Token);
                }
                rejected = await SessionLoopAsync(socket, accessKey, hostName, () => delay = TimeSpan.FromSeconds(1), ct);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                _log.LogDebug("Signaling connection failed: {Error}", ex.Message);
                SetStatus(InternetStatus.Offline, ex.Message);
            }
            foreach (var c in _channels.Values) _ = c.CloseAsync();
            _channels.Clear();
            if (ct.IsCancellationRequested) return;
            if (rejected) delay = TimeSpan.FromMinutes(1); // wrong access key: don't hammer the server
            try
            {
                await Task.Delay(delay + TimeSpan.FromMilliseconds(Random.Shared.Next(0, 500)), ct);
            }
            catch (OperationCanceledException)
            {
                return;
            }
            delay = TimeSpan.FromSeconds(Math.Min(30, delay.TotalSeconds * 2));
        }
    }

    /// <returns>True if the server rejected our credentials.</returns>
    private async Task<bool> SessionLoopAsync(ClientWebSocket socket, string? accessKey, string hostName, Action onRegistered, CancellationToken ct)
    {
        await foreach (var message in ReadMessagesAsync(socket, ct))
        {
            switch (message)
            {
                case ServerChallenge challenge:
                    if (challenge.Protocol != ProtocolConstants.ProtocolVersion)
                    {
                        SetStatus(InternetStatus.Rejected, "Server speaks another protocol version");
                        return true;
                    }
                    var sig = _identity.Sign(SignalingAuth.Message(challenge.Nonce, _identity.DeviceId));
                    await SendAsync(socket, new RegisterHost(_identity.DeviceId, _identity.PublicKeyBase64Url, Base64Url.Encode(sig),
                        hostName, string.IsNullOrEmpty(accessKey) ? null : accessKey));
                    break;
                case Registered reg:
                    IceServers = reg.IceServers;
                    onRegistered();
                    SetStatus(InternetStatus.Online, null);
                    _log.LogInformation("Registered at signaling server as {Id}", reg.HostId);
                    break;
                case ErrorMessage { Code: SignalErrorCodes.Unauthorized } err:
                    SetStatus(InternetStatus.Rejected, err.Message);
                    return true;
                case ErrorMessage err:
                    _log.LogDebug("Signaling error {Code}: {Message}", err.Code, err.Message);
                    break;
                case IncomingSession incoming:
                    var channel = new RelaySignalingChannel(incoming.SessionId, m => SendAsync(socket, m), () =>
                    {
                        _channels.TryRemove(incoming.SessionId, out _);
                        return SendAsync(socket, new EndSession(incoming.SessionId));
                    });
                    _channels[incoming.SessionId] = channel;
                    _sessions.Accept(channel);
                    break;
                case Relay relay:
                    if (_channels.TryGetValue(relay.SessionId, out var target)) target.Deliver(relay.Payload);
                    break;
                case SessionEnded ended:
                    if (_channels.TryRemove(ended.SessionId, out var gone)) gone.MarkClosed();
                    break;
                case Ping p:
                    await SendAsync(socket, new Pong(p.T));
                    break;
            }
        }
        SetStatus(InternetStatus.Offline, "Connection to the server lost");
        return false;
    }

    private async IAsyncEnumerable<SignalMessage> ReadMessagesAsync(ClientWebSocket socket, [System.Runtime.CompilerServices.EnumeratorCancellation] CancellationToken ct)
    {
        var buffer = new byte[16384];
        using var ms = new MemoryStream();
        while (socket.State == WebSocketState.Open && !ct.IsCancellationRequested)
        {
            WebSocketReceiveResult result;
            try
            {
                result = await socket.ReceiveAsync(buffer, ct);
            }
            catch (WebSocketException)
            {
                yield break;
            }
            if (result.MessageType == WebSocketMessageType.Close) yield break;
            ms.Write(buffer, 0, result.Count);
            if (ms.Length > ProtocolConstants.MaxMessageBytes) yield break;
            if (!result.EndOfMessage) continue;
            var text = Encoding.UTF8.GetString(ms.GetBuffer(), 0, (int)ms.Length);
            ms.SetLength(0);
            if (ProtocolJson.TryParseSignal(text) is { } m) yield return m;
        }
    }

    private async Task SendAsync(ClientWebSocket socket, SignalMessage message)
    {
        var bytes = Encoding.UTF8.GetBytes(ProtocolJson.Serialize(message));
        await _sendLock.WaitAsync();
        try
        {
            if (socket.State == WebSocketState.Open)
                await socket.SendAsync(bytes, WebSocketMessageType.Text, true, CancellationToken.None);
        }
        catch (Exception ex) when (ex is WebSocketException or ObjectDisposedException)
        {
        }
        finally
        {
            _sendLock.Release();
        }
    }

    private void SetStatus(InternetStatus status, string? detail)
    {
        if (Status == status && StatusDetail == detail) return;
        Status = status;
        StatusDetail = detail;
        StatusChanged?.Invoke();
    }

    public async ValueTask DisposeAsync()
    {
        Stop();
        if (_loop is not null)
        {
            try { await _loop.WaitAsync(TimeSpan.FromSeconds(3)); } catch { /* ignore */ }
        }
    }
}

/// <summary>A session relayed by the signaling server (payloads wrapped in <see cref="Relay"/>).</summary>
public sealed class RelaySignalingChannel(string sessionId, Func<SignalMessage, Task> send, Func<Task> close) : ISignalingChannel
{
    private int _closed;

    public string SessionId => sessionId;
    public string Description => "Internet";
    public bool IsLocal => false;

    public event Action<SignalMessage>? MessageReceived;
    public event Action? Closed;

    public Task SendAsync(SignalMessage message) =>
        Volatile.Read(ref _closed) == 1 ? Task.CompletedTask : send(new Relay(sessionId, message));

    internal void Deliver(SignalMessage payload) => MessageReceived?.Invoke(payload);

    internal void MarkClosed()
    {
        if (Interlocked.Exchange(ref _closed, 1) == 0) Closed?.Invoke();
    }

    public async Task CloseAsync()
    {
        if (Interlocked.Exchange(ref _closed, 1) == 1) return;
        await close();
        Closed?.Invoke();
    }
}
