using System.Threading.Channels;
using Microsoft.Extensions.Logging;
using RemoteDesk.Host.Core.Video;
using RemoteDesk.Host.Core.InputControl;
using RemoteDesk.Host.Core.Networking;
using RemoteDesk.Host.Core.Security;
using RemoteDesk.Shared.Constants;
using RemoteDesk.Shared.Crypto;
using RemoteDesk.Shared.Models;
using RemoteDesk.Shared.Protocol;
using SIPSorcery.Net;
using SIPSorceryMedia.Abstractions;

namespace RemoteDesk.Host.Core.Core;

public enum SessionState { Negotiating, Authenticating, AwaitingApproval, Active, Ended }

/// <summary>
/// One remote-control session with one phone: WebRTC peer connection (H.264 video + "control"
/// data channel), channel-bound mutual authentication, pairing approval, input and streaming.
/// Nothing is streamed and no input is accepted before authentication succeeds.
/// </summary>
public sealed class RemoteSession : IAsyncDisposable
{
    /// <summary>H.264 constrained baseline, packetization mode 1: decodable by every WebRTC stack incl. iOS VideoToolbox.</summary>
    public const string H264Fmtp = "packetization-mode=1;profile-level-id=42e01f;level-asymmetry-allowed=1";

    private const int MaxViolations = 50;

    private readonly ISignalingChannel _channel;
    private readonly SessionRequest _request;
    private readonly HostServices _host;
    private readonly ILogger _log;
    private readonly Channel<ControlMessage> _inbox = Channel.CreateBounded<ControlMessage>(
        new BoundedChannelOptions(512) { FullMode = BoundedChannelFullMode.DropOldest, SingleReader = true });
    private readonly SequenceGuard _seq = new();
    private readonly CancellationTokenSource _cts = new();
    private readonly TaskCompletionSource _ended = new(TaskCreationOptions.RunContinuationsAsynchronously);

    private RTCPeerConnection? _pc;
    private RTCDataChannel? _control;
    private string _offerSdp = string.Empty;
    private string _answerSdp = string.Empty;
    private string _hostNonce = string.Empty;
    private string _clientNonce = string.Empty;
    private string _clientKey = string.Empty;
    private VideoPipeline? _pipeline;
    private InputCommandProcessor? _input;
    private int _monitorIndex;
    private int _violations;
    private int _endedFlag;
    private long _hostSeq;
    private Timer? _statsTimer;
    private Timer? _disconnectTimer;

    public RemoteSession(ISignalingChannel channel, SessionRequest request, HostServices host)
    {
        _channel = channel;
        _request = request;
        _host = host;
        _log = host.LoggerFactory.CreateLogger<RemoteSession>();
        ClientName = Sanitize(request.ClientName);
        Platform = Sanitize(request.Platform);
        _monitorIndex = host.Settings().DefaultMonitor;
    }

    public string Id { get; } = Base64Url.Encode(System.Security.Cryptography.RandomNumberGenerator.GetBytes(9));
    public string ClientName { get; private set; }
    public string Platform { get; }
    public string ClientKey => _clientKey;
    public string Via => _channel.Description;
    public SessionState State { get; private set; } = SessionState.Negotiating;
    public DateTimeOffset StartedAt { get; } = DateTimeOffset.UtcNow;
    public PipelineStats? Stats => _pipeline?.Stats;
    public string? EndReason { get; private set; }

    public event Action<RemoteSession>? StateChanged;
    public event Action<RemoteSession>? Ended;

    public Task Completion => _ended.Task;

    public async Task StartAsync()
    {
        var settings = _host.Settings();
        var config = new RTCConfiguration
        {
            iceServers = BuildIceServers(settings.CustomIceServers.Concat(_host.ServerIceServers())),
            iceTransportPolicy = settings.RelayOnly ? RTCIceTransportPolicy.relay : RTCIceTransportPolicy.all,
            X_UseRtpFeedbackProfile = true,
        };
        _pc = new RTCPeerConnection(config);

        var video = new MediaStreamTrack(new VideoFormat(VideoCodecsEnum.H264, 96, 90000, H264Fmtp), MediaStreamStatusEnum.SendOnly);
        _pc.addTrack(video);

        _pc.onicecandidate += c =>
        {
            if (c is null) return;
            if (RTCIceCandidateInit.TryParse(c.toJSON(), out var init) && !string.IsNullOrEmpty(init.candidate))
                _ = _channel.SendAsync(new IceCandidateMessage(init.candidate, init.sdpMid, init.sdpMLineIndex));
        };
        _pc.onconnectionstatechange += OnConnectionStateChange;
        _pc.OnReceiveReport += (_, media, report) => OnRtcp(media, report);

        _control = await _pc.createDataChannel(ProtocolConstants.ControlChannelLabel, new RTCDataChannelInit { ordered = true });
        _control.onmessage += (_, _, data) => OnControlData(data);
        _control.onclose += () => _ = EndAsync("data channel closed");

        _channel.MessageReceived += OnSignal;
        _channel.Closed += OnSignalingClosed;

        var offer = _pc.createOffer(null);
        await _pc.setLocalDescription(offer);
        _offerSdp = offer.sdp;
        await _channel.SendAsync(new SdpOffer(offer.sdp));

        _ = Task.Run(ProcessInboxAsync);
        _ = Task.Run(async () =>
        {
            try
            {
                await Task.Delay(ProtocolConstants.AuthenticationTimeout, _cts.Token);
                if (State != SessionState.Active) await EndAsync("authentication timeout");
            }
            catch (OperationCanceledException)
            {
            }
        });
        _log.LogInformation("Session {Id}: offer sent to {Client} via {Via}", Id, ClientName, Via);
    }

    // ------------------------------------------------------------------ signaling

    private void OnSignal(SignalMessage message)
    {
        if (_pc is null) return;
        switch (message)
        {
            case SdpAnswer a when string.IsNullOrEmpty(_answerSdp):
                var result = _pc.setRemoteDescription(new RTCSessionDescriptionInit { type = RTCSdpType.answer, sdp = a.Sdp });
                if (result != SetDescriptionResultEnum.OK)
                {
                    _log.LogWarning("Session {Id}: answer rejected ({Result})", Id, result);
                    _ = EndAsync("invalid answer");
                    return;
                }
                _answerSdp = a.Sdp;
                SetState(SessionState.Authenticating);
                break;
            case IceCandidateMessage ice when !string.IsNullOrWhiteSpace(ice.Candidate):
                try
                {
                    _pc.addIceCandidate(new RTCIceCandidateInit
                    {
                        candidate = ice.Candidate,
                        sdpMid = ice.SdpMid ?? "0",
                        sdpMLineIndex = (ushort)Math.Max(0, ice.SdpMLineIndex ?? 0),
                    });
                }
                catch (Exception ex)
                {
                    _log.LogDebug("Ignoring ICE candidate: {Error}", ex.Message);
                }
                break;
            case Bye:
                _ = EndAsync("client left");
                break;
        }
    }

    private void OnSignalingClosed()
    {
        // Losing the signaling path after the peer connection is up does not end the session.
        if (State != SessionState.Active) _ = EndAsync("signaling closed");
    }

    private void OnConnectionStateChange(RTCPeerConnectionState state)
    {
        _log.LogDebug("Session {Id}: connection {State}", Id, state);
        switch (state)
        {
            case RTCPeerConnectionState.connected:
                _disconnectTimer?.Dispose();
                _disconnectTimer = null;
                break;
            case RTCPeerConnectionState.disconnected:
                // Give ICE a chance to recover (Wi-Fi ↔ cellular hand-over) before tearing down.
                _disconnectTimer ??= new Timer(_ => _ = EndAsync("connection lost"), null, TimeSpan.FromSeconds(12), Timeout.InfiniteTimeSpan);
                break;
            case RTCPeerConnectionState.failed:
            case RTCPeerConnectionState.closed:
                _ = EndAsync("connection " + state);
                break;
        }
    }

    // ------------------------------------------------------------------ control channel

    private void OnControlData(byte[] data)
    {
        if (data.Length > ProtocolConstants.MaxMessageBytes) { Violation("oversized"); return; }
        var message = ProtocolJson.TryParseControl(System.Text.Encoding.UTF8.GetString(data));
        if (message is null) { Violation("malformed"); return; }
        if (!_seq.Accept(message.Seq)) { Violation("replayed seq " + message.Seq); return; }
        _inbox.Writer.TryWrite(message);
    }

    private async Task ProcessInboxAsync()
    {
        try
        {
            await foreach (var message in _inbox.Reader.ReadAllAsync(_cts.Token))
            {
                try
                {
                    await HandleControlAsync(message);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    _log.LogError(ex, "Session {Id}: error handling {Type}", Id, message.GetType().Name);
                }
            }
        }
        catch (OperationCanceledException)
        {
        }
    }

    private async Task HandleControlAsync(ControlMessage message)
    {
        switch (State, message)
        {
            case (SessionState.Authenticating or SessionState.Negotiating, AuthHello hello) when _clientKey.Length == 0:
                await OnAuthHelloAsync(hello);
                return;
            case (SessionState.Authenticating, AuthResponse response) when _hostNonce.Length > 0:
                await OnAuthResponseAsync(response);
                return;
            case (SessionState.Active, _):
                HandleActive(message);
                return;
            default:
                Violation("unexpected " + message.GetType().Name + " in " + State);
                return;
        }
    }

    private async Task OnAuthHelloAsync(AuthHello hello)
    {
        if (hello.Protocol != ProtocolConstants.ProtocolVersion)
        {
            Send(new AuthDenied("protocol-mismatch"));
            await EndAsync("protocol mismatch");
            return;
        }
        if (!Base64Url.TryDecode(hello.ClientKey, out var key) || key.Length != Ed25519Identity.KeySize ||
            hello.ClientKey != _request.ClientKey ||
            !Base64Url.TryDecode(hello.ClientNonce, out var nonce) || nonce.Length < 16)
        {
            Send(new AuthDenied("bad-hello"));
            await EndAsync("bad hello");
            return;
        }
        _clientKey = hello.ClientKey;
        _clientNonce = hello.ClientNonce;
        ClientName = Sanitize(hello.ClientName);
        _hostNonce = SessionAuth.NewNonce();

        var transcript = Transcript("host");
        var signature = Base64Url.Encode(_host.Identity.Sign(transcript));
        Send(new AuthChallenge(_host.Identity.DeviceId, _host.Identity.PublicKeyBase64Url, _host.Settings().DeviceName, _hostNonce, signature));
    }

    private async Task OnAuthResponseAsync(AuthResponse response)
    {
        if (!Ed25519Identity.Verify(_clientKey, Transcript("client"), response.Signature))
        {
            _log.LogWarning("Session {Id}: client signature invalid (possible tampering)", Id);
            Send(new AuthDenied("bad-signature"));
            await EndAsync("authentication failed");
            return;
        }

        if (_host.TrustStore.IsTrusted(_clientKey))
        {
            _host.TrustStore.Touch(_clientKey, ClientName);
            await ActivateAsync();
            return;
        }

        // New device: the person at the computer must accept it.
        if (!_host.PairingGuard.TryBeginPairing(_clientKey))
        {
            Send(new AuthDenied("rate-limited"));
            await EndAsync("pairing rate limited");
            return;
        }
        SetState(SessionState.AwaitingApproval);
        var timeout = ProtocolConstants.PairingConfirmationTimeout;
        Send(new AuthPending((int)timeout.TotalSeconds));
        var sas = SessionAuth.ComputeSas(_host.Identity.PublicKeyBase64Url, _clientKey, HostFingerprint(), ClientFingerprint());
        var request = new PairingRequest(ClientName, _clientKey, DeviceIds.FromPublicKey(Base64Url.Decode(_clientKey)), sas, Via);

        bool accepted;
        using (var cts = CancellationTokenSource.CreateLinkedTokenSource(_cts.Token))
        {
            cts.CancelAfter(timeout);
            try
            {
                accepted = await _host.PairingApprover.RequestApprovalAsync(request, cts.Token);
            }
            catch (OperationCanceledException)
            {
                accepted = false;
            }
        }
        if (_cts.IsCancellationRequested) return;
        if (!accepted)
        {
            _host.PairingGuard.RecordDenied(_clientKey);
            Send(new AuthDenied("denied"));
            await Task.Delay(300);
            await EndAsync("pairing denied");
            return;
        }
        _host.PairingGuard.RecordAccepted(_clientKey);
        _host.TrustStore.Add(_clientKey, ClientName, Platform);
        await ActivateAsync();
    }

    private Task ActivateAsync()
    {
        var settings = _host.Settings();
        var monitors = _host.Monitors.GetMonitors();
        if (monitors.Count == 0)
        {
            Send(new AuthDenied("no-display"));
            return EndAsync("no display");
        }
        _monitorIndex = Math.Clamp(_monitorIndex, 0, monitors.Count - 1);

        _input = new InputCommandProcessor(_host.InputInjector, () => CurrentMonitor());
        var quality = QualitySettings.For(settings.Quality, settings.MaxFps);
        _pipeline = new VideoPipeline(_host.CaptureSourceFactory(), _host.EncoderFactory, quality, settings.PreferredEncoder,
            SendVideoFrame, _host.LoggerFactory.CreateLogger<VideoPipeline>());

        SetState(SessionState.Active);
        Send(new AuthOk(Id));
        Send(new HostInfo(settings.DeviceName, monitors, _monitorIndex, settings.Quality, "starting", _host.Capabilities));
        _pipeline.Start(monitors[_monitorIndex], settings.CaptureCursor);
        _statsTimer = new Timer(_ => SendStats(), null, TimeSpan.FromSeconds(1), TimeSpan.FromSeconds(1));
        _log.LogInformation("Session {Id}: {Client} authenticated, streaming monitor {Monitor}", Id, ClientName, _monitorIndex);
        return Task.CompletedTask;
    }

    private void HandleActive(ControlMessage message)
    {
        if (_input!.Handle(message)) return;
        switch (message)
        {
            case SetMonitor m:
                var monitors = _host.Monitors.GetMonitors();
                if (m.Index < 0 || m.Index >= monitors.Count) return;
                _input.ReleaseAll();
                _monitorIndex = m.Index;
                _pipeline!.SwitchMonitor(monitors[m.Index]);
                Send(new HostInfo(_host.Settings().DeviceName, monitors, _monitorIndex, _host.Settings().Quality,
                    _pipeline.Stats.Encoder, _host.Capabilities));
                break;
            case SetQuality q:
                if (!Enum.IsDefined(q.Profile)) return;
                _pipeline!.SetQuality(QualitySettings.For(q.Profile, _host.Settings().MaxFps));
                break;
            case RequestKeyFrame:
                _pipeline!.RequestKeyFrame();
                break;
            case PingControl p:
                Send(new PongControl(p.T));
                break;
            case ClientStats s:
                _pipeline!.ReportNetwork(s.LossPercent, s.RttMs);
                break;
            case AuthHello or AuthResponse:
                Violation("auth after activation");
                break;
            default:
                Violation("invalid " + message.GetType().Name);
                break;
        }
    }

    // ------------------------------------------------------------------ media

    private void SendVideoFrame(EncodedFrame frame, uint duration)
    {
        var pc = _pc;
        if (pc is null || State != SessionState.Active || pc.connectionState != RTCPeerConnectionState.connected) return;
        try
        {
            pc.SendVideo(duration, frame.Data);
        }
        catch (Exception ex)
        {
            _log.LogDebug("SendVideo failed: {Error}", ex.Message);
        }
    }

    private void OnRtcp(SDPMediaTypesEnum media, RTCPCompoundPacket report)
    {
        if (media != SDPMediaTypesEnum.video || _pipeline is null) return;
        foreach (var fb in report.FeedbackMessages ?? [])
        {
            if (fb.Header.PacketType == RTCPReportTypesEnum.PSFB &&
                fb.Header.PayloadFeedbackMessageType is PSFBFeedbackTypesEnum.PLI or PSFBFeedbackTypesEnum.FIR)
            {
                _pipeline.RequestKeyFrame();
            }
        }
        var rr = report.ReceiverReport?.ReceptionReports?.FirstOrDefault();
        if (rr is not null) _pipeline.ReportNetwork(rr.FractionLost / 256.0 * 100.0, 0);
    }

    private void SendStats()
    {
        if (_pipeline is null || State != SessionState.Active) return;
        var s = _pipeline.Stats;
        Send(new HostStats(s.Encoder, Math.Round(s.Fps, 1), s.BitrateKbps, s.TargetKbps, s.Width, s.Height));
    }

    // ------------------------------------------------------------------ helpers

    private MonitorInfo? CurrentMonitor()
    {
        var monitors = _host.Monitors.GetMonitors();
        if (monitors.Count == 0) return null;
        return monitors[Math.Clamp(_monitorIndex, 0, monitors.Count - 1)];
    }

    private string HostFingerprint() => SessionAuth.ExtractFingerprint(_offerSdp) ?? throw new InvalidOperationException("no local fingerprint");

    private string ClientFingerprint() => SessionAuth.ExtractFingerprint(_answerSdp) ?? throw new InvalidOperationException("no remote fingerprint");

    private string Transcript(string role) => SessionAuth.Transcript(role, _hostNonce, _clientNonce,
        HostFingerprint(), ClientFingerprint(), _host.Identity.PublicKeyBase64Url, _clientKey);

    private void Send(ControlMessage message)
    {
        var dc = _control;
        if (dc is null || dc.readyState != RTCDataChannelState.open) return;
        try
        {
            dc.send(ProtocolJson.Serialize(message with { Seq = Interlocked.Increment(ref _hostSeq) }));
        }
        catch (Exception ex)
        {
            _log.LogDebug("Control send failed: {Error}", ex.Message);
        }
    }

    private void Violation(string what)
    {
        _log.LogDebug("Session {Id}: dropped message ({What})", Id, what);
        if (Interlocked.Increment(ref _violations) > MaxViolations) _ = EndAsync("protocol violations");
    }

    private void SetState(SessionState state)
    {
        if (State == SessionState.Ended) return;
        State = state;
        StateChanged?.Invoke(this);
    }

    /// <summary>Ends the session: releases held keys, stops capture, closes WebRTC and signaling.</summary>
    public async Task EndAsync(string reason)
    {
        if (Interlocked.Exchange(ref _endedFlag, 1) == 1) return;
        EndReason = reason;
        _log.LogInformation("Session {Id} ({Client}) ended: {Reason}", Id, ClientName, reason);
        try
        {
            Send(new SessionEnd(reason));
        }
        catch
        {
            // best effort
        }
        State = SessionState.Ended;
        _cts.Cancel();
        _statsTimer?.Dispose();
        _disconnectTimer?.Dispose();
        _input?.Dispose();
        _pipeline?.Dispose();
        _channel.MessageReceived -= OnSignal;
        _channel.Closed -= OnSignalingClosed;
        try
        {
            await _channel.SendAsync(new Bye(reason));
        }
        catch
        {
            // channel may already be gone
        }
        await _channel.CloseAsync();
        try
        {
            _pc?.Close(reason);
        }
        catch (Exception ex)
        {
            _log.LogDebug("Close: {Error}", ex.Message);
        }
        StateChanged?.Invoke(this);
        Ended?.Invoke(this);
        _ended.TrySetResult();
    }

    public async ValueTask DisposeAsync() => await EndAsync("disposed");

    internal static List<RTCIceServer> BuildIceServers(IEnumerable<IceServerConfig> servers)
    {
        var list = new List<RTCIceServer>();
        foreach (var s in servers)
        {
            foreach (var url in s.Urls)
            {
                // SIPSorcery supports stun: and turn: (UDP/TCP); turns: (TLS) is left to the phone.
                if (!url.StartsWith("stun:", StringComparison.OrdinalIgnoreCase) && !url.StartsWith("turn:", StringComparison.OrdinalIgnoreCase))
                    continue;
                list.Add(new RTCIceServer
                {
                    urls = url,
                    username = s.Username,
                    credential = s.Credential,
                    credentialType = RTCIceCredentialType.password,
                });
            }
        }
        return list;
    }

    private static string Sanitize(string? s)
    {
        var clean = new string((s ?? string.Empty).Where(c => !char.IsControl(c)).ToArray()).Trim();
        return clean.Length == 0 ? "Unknown device" : clean.Length > 64 ? clean[..64] : clean;
    }
}
