using System.Net.WebSockets;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;
using RemoteDesk.Shared.Constants;
using RemoteDesk.Shared.Crypto;
using RemoteDesk.Shared.Protocol;
using RemoteDesk.SignalingServer.Security;
using RemoteDesk.SignalingServer.Services;

namespace RemoteDesk.SignalingServer.Connections;

/// <summary>
/// Runs one WebSocket connection: challenge → proof of key possession → message loop.
/// The server only routes signaling; it never sees media or control traffic, and peers do not
/// trust it (the data channel authentication detects any SDP tampering).
/// </summary>
public sealed class SignalingConnectionHandler(
    PeerRegistry registry,
    IceServerProvider iceServers,
    SlidingWindowLimiter limiter,
    IOptions<SignalingOptions> options,
    ILogger<SignalingConnectionHandler> logger)
{
    private const int MaxViolations = 20;

    public async Task RunAsync(WebSocket socket, string remoteIp, CancellationToken ct)
    {
        var o = options.Value;
        var peer = new PeerSocket(socket, remoteIp);
        try
        {
            var nonce = SessionAuth.NewNonce();
            await peer.SendAsync(new ServerChallenge(nonce, ProtocolConstants.ProtocolVersion), ct);

            using (var authCts = CancellationTokenSource.CreateLinkedTokenSource(ct))
            {
                authCts.CancelAfter(TimeSpan.FromSeconds(o.AuthTimeoutSeconds));
                string? first;
                try
                {
                    first = await peer.ReceiveAsync(authCts.Token);
                }
                catch (OperationCanceledException)
                {
                    first = null;
                }
                if (first is null || !await AuthenticateAsync(peer, nonce, ProtocolJson.TryParseSignal(first), ct))
                {
                    await peer.CloseAsync(WebSocketCloseStatus.PolicyViolation, "authentication failed");
                    return;
                }
            }

            await MessageLoopAsync(peer, ct);
        }
        catch (OperationCanceledException)
        {
        }
        finally
        {
            foreach (var s in registry.RemovePeer(peer))
            {
                var other = s.Host == peer ? s.Client : s.Host;
                await other.SendAsync(new SessionEnded(s.SessionId, "peer-disconnected"), CancellationToken.None);
            }
            if (peer.Role != PeerRole.Unauthenticated)
                logger.LogInformation("{Role} {Id} disconnected", peer.Role, Short(peer.Identity));
            await peer.CloseAsync(WebSocketCloseStatus.NormalClosure, "bye");
        }
    }

    private async Task<bool> AuthenticateAsync(PeerSocket peer, string nonce, SignalMessage? message, CancellationToken ct)
    {
        var o = options.Value;
        switch (message)
        {
            case RegisterHost reg:
            {
                if (!CheckAccessKey(reg.AccessKey))
                {
                    await peer.SendAsync(new ErrorMessage(SignalErrorCodes.Unauthorized, "Invalid access key."), ct);
                    return false;
                }
                if (!Base64Url.TryDecode(reg.PublicKey, out var key) || key.Length != Ed25519Identity.KeySize ||
                    !DeviceIds.Matches(reg.HostId, key) ||
                    !Ed25519Identity.Verify(reg.PublicKey, SignalingAuth.Message(nonce, DeviceIds.Normalize(reg.HostId)), reg.Signature))
                {
                    logger.LogWarning("Rejected host registration from {Ip}: bad key proof", peer.RemoteIp);
                    await peer.SendAsync(new ErrorMessage(SignalErrorCodes.Unauthorized, "Key proof failed."), ct);
                    return false;
                }
                peer.Role = PeerRole.Host;
                peer.Identity = DeviceIds.Normalize(reg.HostId);
                peer.Name = Truncate(reg.Name, 64);
                var previous = registry.RegisterHost(peer);
                if (previous is not null && previous != peer)
                {
                    await previous.SendAsync(new ErrorMessage(SignalErrorCodes.IdInUse, "Replaced by a newer connection."), ct);
                    await previous.CloseAsync(WebSocketCloseStatus.PolicyViolation, "replaced");
                }
                await peer.SendAsync(new Registered(peer.Identity, iceServers.GetIceServers("h" + peer.Identity)), ct);
                logger.LogInformation("Host {Id} registered from {Ip}", peer.Identity, peer.RemoteIp);
                return true;
            }
            case ClientHello hello:
            {
                if (!CheckAccessKey(hello.AccessKey))
                {
                    await peer.SendAsync(new ErrorMessage(SignalErrorCodes.Unauthorized, "Invalid access key."), ct);
                    return false;
                }
                if (!Ed25519Identity.Verify(hello.PublicKey, SignalingAuth.Message(nonce, "client"), hello.Signature))
                {
                    await peer.SendAsync(new ErrorMessage(SignalErrorCodes.Unauthorized, "Key proof failed."), ct);
                    return false;
                }
                peer.Role = PeerRole.Client;
                peer.Identity = hello.PublicKey;
                var subject = "c" + DeviceIds.FromPublicKey(Base64Url.Decode(hello.PublicKey));
                await peer.SendAsync(new Welcome(iceServers.GetIceServers(subject)), ct);
                return true;
            }
            default:
                await peer.SendAsync(new ErrorMessage(SignalErrorCodes.BadRequest, "Expected register or hello."), ct);
                return false;
        }

        bool CheckAccessKey(string? provided)
        {
            if (string.IsNullOrEmpty(o.AccessKey)) return true;
            var a = Encoding.UTF8.GetBytes(provided ?? string.Empty);
            var b = Encoding.UTF8.GetBytes(o.AccessKey);
            return CryptographicOperations.FixedTimeEquals(SHA256.HashData(a), SHA256.HashData(b));
        }
    }

    private async Task MessageLoopAsync(PeerSocket peer, CancellationToken ct)
    {
        var o = options.Value;
        var bucket = new TokenBucket(o.MessagesPerSecond, o.MessageBurst);
        var violations = 0;

        while (!ct.IsCancellationRequested)
        {
            var text = await peer.ReceiveAsync(ct);
            if (text is null) return;

            if (!bucket.TryTake())
            {
                if (++violations > MaxViolations)
                {
                    await peer.CloseAsync(WebSocketCloseStatus.PolicyViolation, "rate limit");
                    return;
                }
                await peer.SendAsync(new ErrorMessage(SignalErrorCodes.RateLimited, "Too many messages."), ct);
                continue;
            }

            var message = ProtocolJson.TryParseSignal(text);
            if (message is null)
            {
                if (++violations > MaxViolations) return;
                await peer.SendAsync(new ErrorMessage(SignalErrorCodes.BadRequest, "Malformed message."), ct);
                continue;
            }

            switch (message)
            {
                case Ping p:
                    await peer.SendAsync(new Pong(p.T), ct);
                    break;
                case PresenceQuery q when peer.Role == PeerRole.Client:
                    var online = q.HostIds.Take(100)
                        .Select(DeviceIds.Normalize)
                        .Distinct()
                        .ToDictionary(id => id, registry.IsOnline);
                    await peer.SendAsync(new PresenceResult(online), ct);
                    break;
                case ConnectRequest c when peer.Role == PeerRole.Client:
                    await HandleConnectAsync(peer, c, ct);
                    break;
                case Relay r:
                    await HandleRelayAsync(peer, r, ct);
                    break;
                case EndSession e:
                    var session = registry.GetSession(e.SessionId);
                    if (session is not null && (session.Host == peer || session.Client == peer))
                    {
                        registry.RemoveSession(e.SessionId);
                        var other = session.Host == peer ? session.Client : session.Host;
                        await other.SendAsync(new SessionEnded(e.SessionId, "ended-by-peer"), ct);
                    }
                    break;
                default:
                    if (++violations > MaxViolations) return;
                    await peer.SendAsync(new ErrorMessage(SignalErrorCodes.BadRequest, "Unexpected message."), ct);
                    break;
            }
        }
    }

    private async Task HandleConnectAsync(PeerSocket client, ConnectRequest request, CancellationToken ct)
    {
        var o = options.Value;
        if (!limiter.TryAcquire("connect:" + client.Identity, o.ConnectAttemptsPerMinute) ||
            !limiter.TryAcquire("connect-ip:" + client.RemoteIp, o.ConnectAttemptsPerMinute * 2))
        {
            await client.SendAsync(new ErrorMessage(SignalErrorCodes.RateLimited, "Too many connection attempts."), ct);
            return;
        }
        var host = registry.FindHost(request.HostId);
        if (host is null)
        {
            await client.SendAsync(new ErrorMessage(SignalErrorCodes.HostOffline, "The computer is offline."), ct);
            return;
        }
        if (registry.CountSessionsForHost(host) >= o.MaxSessionsPerHost)
        {
            await client.SendAsync(new ErrorMessage(SignalErrorCodes.TooManySessions, "The computer is busy."), ct);
            return;
        }
        var session = registry.CreateSession(host, client);
        await host.SendAsync(new IncomingSession(session.SessionId, client.Identity), ct);
        await client.SendAsync(new Connecting(session.SessionId, host.Identity), ct);
        logger.LogInformation("Session {Session} client {Client} -> host {Host}", Short(session.SessionId), Short(client.Identity), host.Identity);
    }

    private async Task HandleRelayAsync(PeerSocket from, Relay relay, CancellationToken ct)
    {
        var session = registry.GetSession(relay.SessionId);
        if (session is null || (session.Host != from && session.Client != from))
        {
            await from.SendAsync(new ErrorMessage(SignalErrorCodes.UnknownSession, "Unknown session."), ct);
            return;
        }
        var allowed = relay.Payload switch
        {
            SessionRequest sr => from == session.Client && sr.ClientKey == from.Identity,
            SdpOffer or SessionReject => from == session.Host,
            SdpAnswer => from == session.Client,
            IceCandidateMessage or Bye => true,
            _ => false,
        };
        if (!allowed)
        {
            await from.SendAsync(new ErrorMessage(SignalErrorCodes.BadRequest, "Payload not allowed."), ct);
            return;
        }
        var to = from == session.Host ? session.Client : session.Host;
        await to.SendAsync(relay, ct);
    }

    private static string Truncate(string? s, int max) => string.IsNullOrEmpty(s) ? string.Empty : s.Length <= max ? s : s[..max];

    private static string Short(string s) => s.Length > 10 ? s[..10] + "…" : s;
}
