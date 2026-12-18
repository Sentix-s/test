import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';

import '../models/computer.dart';
import '../protocol/constants.dart';
import '../protocol/device_ids.dart';
import '../protocol/messages.dart';
import '../protocol/session_auth.dart';
import '../security/client_identity.dart';
import 'session_stats.dart';
import 'signaling_transport.dart';

enum SessionPhase {
  connecting,
  awaitingApproval,

  /// First connection to a computer whose key is not pinned yet (added by ID, not by QR):
  /// the user confirms the 6-digit code / computer before any input is sent.
  verifyHost,
  active,
  reconnecting,
  ended,
}

typedef TransportFactory = Future<SignalingTransport> Function();

/// One remote-control session with a host, including automatic reconnection.
///
/// Flow (see Documentation/PROTOCOL.md):
///  1. signaling: session-request -> host sends an SDP offer (H.264 video + "control" data channel)
///  2. the phone answers; ICE connects (LAN host candidates, STUN, or TURN relay)
///  3. control channel: auth-hello -> auth-challenge (host signature over a transcript that includes
///     both DTLS fingerprints) -> auth-response (phone signature) -> auth-pending (new device,
///     waiting for the PC owner to approve; both screens show the same 6-digit code) -> auth-ok
///  4. input messages flow phone -> host with strictly increasing sequence numbers.
class RemoteSession extends ChangeNotifier {
  RemoteSession({
    required this.computer,
    required this.identity,
    required this.clientName,
    required this.openTransport,
    required this.relayOnly,
    required this.autoReconnect,
    required this.preferredQuality,
    this.onAuthenticated,
  });

  final Computer computer;
  final ClientIdentity identity;
  final String clientName;
  final TransportFactory openTransport;
  final bool relayOnly;
  final bool autoReconnect;
  QualityProfile preferredQuality;

  /// Called after every successful authentication with the verified host key and name.
  final void Function(String hostKey, String hostName, ConnectionRoute route)? onAuthenticated;

  final RTCVideoRenderer renderer = RTCVideoRenderer();

  SessionPhase phase = SessionPhase.connecting;
  String status = 'Connecting…';
  String? sas;
  String? endReason;
  bool endedWithError = false;
  HostInfo? hostInfo;
  HostStats? hostStats;
  SessionStats stats = const SessionStats();
  ConnectionRoute? route;
  bool hasVideo = false;
  int videoWidth = 0;
  int videoHeight = 0;
  DateTime? activeSince;
  final DateTime started = DateTime.now();

  static const _reconnectWindow = Duration(seconds: 90);
  static const _connectTimeout = Duration(seconds: 25);
  static const _disconnectGrace = Duration(seconds: 4);

  int _attempt = 0;
  int _reconnectTries = 0;
  DateTime? _lostAt;
  bool _everActive = false;
  bool _closedByUser = false;
  bool _rendererReady = false;

  SignalingTransport? _transport;
  StreamSubscription<Json>? _signalSub;
  RTCPeerConnection? _pc;
  RTCDataChannel? _dc;
  String? _offerSdp;
  String? _answerSdp;
  String _clientNonce = '';
  final List<RTCIceCandidate> _pendingIce = [];
  int _seq = 0;
  Timer? _connectTimer;
  Timer? _disconnectTimer;
  Timer? _statsTimer;
  Timer? _reconnectTimer;
  int _pingCounter = 0;
  final StatsCalculator _calc = StatsCalculator();
  double? _controlRttMs;

  bool get isActive => phase == SessionPhase.active;
  int get reconnectAttempt => _reconnectTries;

  Future<void> start() async {
    if (!_rendererReady) {
      await renderer.initialize();
      _rendererReady = true;
      renderer.onResize = () {
        videoWidth = renderer.videoWidth;
        videoHeight = renderer.videoHeight;
        notifyListeners();
      };
      renderer.onFirstFrameRendered = () {
        hasVideo = true;
        notifyListeners();
      };
    }
    await _connect();
  }

  // ------------------------------------------------------------------ connection

  Future<void> _connect() async {
    final attempt = ++_attempt;
    _offerSdp = null;
    _answerSdp = null;
    _clientNonce = SessionAuth.newNonce();
    _pendingIce.clear();
    _seq = 0;
    sas = null;
    _setPhase(_everActive ? SessionPhase.reconnecting : SessionPhase.connecting,
        _everActive ? 'Reconnecting…' : 'Looking for ${computer.name}…');

    _connectTimer?.cancel();
    _connectTimer = Timer(_connectTimeout, () {
      if (attempt == _attempt && phase != SessionPhase.active && phase != SessionPhase.awaitingApproval && phase != SessionPhase.verifyHost) {
        _lost(attempt, 'Timed out while connecting');
      }
    });

    try {
      final t = await openTransport();
      if (attempt != _attempt || _closedByUser) {
        await t.close();
        return;
      }
      _transport = t;
      route = t.route;
      status = t.route == ConnectionRoute.lan ? 'Connecting over Wi-Fi…' : 'Connecting over the Internet…';
      notifyListeners();
      _signalSub = t.messages.listen(
        (m) => _onSignal(attempt, m).catchError((Object e) => _fail(attempt, 'Connection error: $e')),
        onDone: () {
          // Once the session is up, the signaling path is no longer needed.
          if (attempt == _attempt && phase != SessionPhase.active && phase != SessionPhase.ended) {
            _lost(attempt, t.closeReason ?? 'Signaling closed');
          }
        },
      );
    } on SignalingException catch (e) {
      if (e.code == 'host-offline') {
        _lost(attempt, 'The computer is offline', finalIfNew: true);
      } else if (e.code == 'too-many-sessions') {
        _end('The computer is busy with another session', error: true);
      } else if (e.isFinal) {
        _end('Server refused the connection: $e', error: true);
      } else {
        _lost(attempt, e.toString(), finalIfNew: true);
      }
    } on Object catch (e) {
      _lost(attempt, e.toString(), finalIfNew: true);
    }
  }

  Future<void> _onSignal(int attempt, Json msg) async {
    if (attempt != _attempt) return;
    switch (msg['type']) {
      case 'offer':
        if (_pc != null) return; // one offer per attempt
        await _onOffer(attempt, msg['sdp'] as String? ?? '');
      case 'ice':
        final c = RTCIceCandidate(msg['candidate'] as String? ?? '', msg['sdpMid'] as String?, (msg['sdpMLineIndex'] as num?)?.toInt());
        if (_pc != null && _answerSdp != null) {
          await _pc!.addCandidate(c).catchError((_) {});
        } else {
          _pendingIce.add(c);
        }
      case 'session-reject':
        _end(_rejectText(msg['reason'] as String?), error: true);
      case 'bye':
        if (phase != SessionPhase.active) _lost(attempt, 'The computer closed the connection');
    }
  }

  Future<void> _onOffer(int attempt, String sdp) async {
    if (SessionAuth.extractFingerprint(sdp) == null) {
      _fail(attempt, 'The computer sent an invalid offer');
      return;
    }
    _offerSdp = sdp;
    final config = <String, dynamic>{
      'iceServers': [for (final s in _transport!.iceServers) s.toRtc()],
      'sdpSemantics': 'unified-plan',
      'bundlePolicy': 'max-bundle',
      if (relayOnly && route == ConnectionRoute.internet) 'iceTransportPolicy': 'relay',
    };
    final pc = await createPeerConnection(config);
    if (attempt != _attempt) {
      await pc.close();
      return;
    }
    _pc = pc;
    pc.onIceCandidate = (c) {
      final cand = c.candidate;
      if (attempt == _attempt && cand != null && cand.isNotEmpty) {
        _transport?.send(Msg.ice(cand, c.sdpMid, c.sdpMLineIndex));
      }
    };
    pc.onTrack = (e) {
      if (attempt != _attempt || e.track.kind != 'video') return;
      if (e.streams.isNotEmpty) {
        renderer.srcObject = e.streams.first;
      }
    };
    pc.onDataChannel = (ch) {
      if (attempt != _attempt || ch.label != Protocol.controlChannelLabel) return;
      _dc = ch;
      ch.onDataChannelState = (s) {
        if (attempt != _attempt) return;
        if (s == RTCDataChannelState.RTCDataChannelOpen) {
          status = 'Verifying the computer…';
          notifyListeners();
          _sendControl(Msg.authHello(identity.publicKeyText, clientName, _clientNonce));
        } else if (s == RTCDataChannelState.RTCDataChannelClosed) {
          _lost(attempt, 'Control channel closed');
        }
      };
      ch.onMessage = (m) {
        if (attempt != _attempt || m.isBinary || m.text.length > Protocol.maxMessageBytes) return;
        final msg = decodeJson(m.text);
        if (msg != null) _onControl(attempt, msg).catchError((Object e) => _fail(attempt, 'Protocol error: $e'));
      };
    };
    pc.onConnectionState = (s) {
      if (attempt != _attempt) return;
      switch (s) {
        case RTCPeerConnectionState.RTCPeerConnectionStateConnected:
          _disconnectTimer?.cancel();
          _disconnectTimer = null;
        case RTCPeerConnectionState.RTCPeerConnectionStateDisconnected:
          _disconnectTimer ??= Timer(_disconnectGrace, () => _lost(attempt, 'Connection lost'));
        case RTCPeerConnectionState.RTCPeerConnectionStateFailed:
          _lost(attempt, _transport?.route == ConnectionRoute.internet
              ? 'Could not establish a direct or relayed connection'
              : 'Connection failed');
        default:
          break;
      }
    };

    await pc.setRemoteDescription(RTCSessionDescription(sdp, 'offer'));
    final answer = await pc.createAnswer({});
    await pc.setLocalDescription(answer);
    final local = await pc.getLocalDescription();
    _answerSdp = local?.sdp ?? answer.sdp;
    if (SessionAuth.extractFingerprint(_answerSdp ?? '') == null) {
      _fail(attempt, 'Local WebRTC answer has no DTLS fingerprint');
      return;
    }
    _transport?.send(Msg.answer(_answerSdp!));
    for (final c in List.of(_pendingIce)) {
      await pc.addCandidate(c).catchError((_) {});
    }
    _pendingIce.clear();
  }

  // ------------------------------------------------------------------ control channel

  Future<void> _onControl(int attempt, Json msg) async {
    switch (msg['type']) {
      case 'auth-challenge':
        await _onChallenge(attempt, msg);
      case 'auth-pending':
        _sawPending = true;
        _setPhase(SessionPhase.awaitingApproval, 'Confirm on the computer');
      case 'auth-ok':
        _onAuthOk(attempt);
      case 'auth-denied':
        _end(_deniedText(msg['reason'] as String?), error: true);
      case 'host-info':
        hostInfo = HostInfo.fromJson(msg);
        notifyListeners();
      case 'host-stats':
        hostStats = HostStats.fromJson(msg);
        stats = stats.copyWith(encoder: hostStats!.encoder);
        notifyListeners();
      case 'pong':
        final t = (msg['t'] as num?)?.toInt();
        if (t != null) _controlRttMs = (DateTime.now().millisecondsSinceEpoch - t).toDouble();
      case 'session-end':
        _end(_endText(msg['reason'] as String?), error: false);
    }
  }

  Future<void> _onChallenge(int attempt, Json msg) async {
    final hostId = msg['hostId'] as String? ?? '';
    final hostKey = msg['hostKey'] as String? ?? '';
    final hostNonce = msg['hostNonce'] as String? ?? '';
    final signature = msg['signature'] as String? ?? '';
    final hostFp = SessionAuth.extractFingerprint(_offerSdp ?? '');
    final clientFp = SessionAuth.extractFingerprint(_answerSdp ?? '');
    if (hostFp == null || clientFp == null) {
      _fail(attempt, 'Missing DTLS fingerprints');
      return;
    }
    if (!DeviceIds.matches(hostId, hostKey)) {
      _end('The computer presented an invalid identity.', error: true);
      return;
    }
    if (DeviceIds.normalize(hostId) != computer.id) {
      _end('Reached a different computer (ID ${DeviceIds.format(hostId)}).', error: true);
      return;
    }
    if (computer.hostKey != null && computer.hostKey != hostKey) {
      _end('Security warning: this computer\'s key changed. If it was reinstalled, remove it and pair again.', error: true);
      return;
    }
    final transcript = SessionAuth.transcript(
        role: 'host', hostNonce: hostNonce, clientNonce: _clientNonce, hostFingerprint: hostFp, clientFingerprint: clientFp, hostKey: hostKey, clientKey: identity.publicKeyText);
    if (!await ClientIdentity.verify(transcript, signature, hostKey)) {
      _end('Security check failed: the connection may have been tampered with.', error: true);
      return;
    }
    if (attempt != _attempt) return;
    sas = SessionAuth.computeSas(hostKey, identity.publicKeyText, hostFp, clientFp);
    _pendingHostKey = hostKey;
    _pendingHostName = msg['hostName'] as String? ?? computer.name;
    final mine = SessionAuth.transcript(
        role: 'client', hostNonce: hostNonce, clientNonce: _clientNonce, hostFingerprint: hostFp, clientFingerprint: clientFp, hostKey: hostKey, clientKey: identity.publicKeyText);
    _sendControl(Msg.authResponse(await identity.sign(mine)));
    notifyListeners();
  }

  String? _pendingHostKey;
  String? _pendingHostName;

  void _onAuthOk(int attempt) {
    _connectTimer?.cancel();
    // auth-pending means the PC owner compared the code and approved: that is the confirmation.
    if (_sawPending) _trustConfirmed = true;
    if (computer.hostKey == null && _pendingHostKey != null && !_trustConfirmed) {
      _setPhase(SessionPhase.verifyHost, 'Verify the computer');
      _verifyAttempt = attempt;
      return;
    }
    _activate(attempt);
  }

  bool _trustConfirmed = false;
  bool _sawPending = false;
  int _verifyAttempt = -1;

  /// Host key / name presented during the current attempt (shown when verifying).
  String? get presentedHostKey => _pendingHostKey;
  String? get presentedHostName => _pendingHostName;

  /// User confirmed the computer on the verify screen: its key gets pinned.
  void confirmHost() {
    if (phase != SessionPhase.verifyHost || _verifyAttempt != _attempt) return;
    _trustConfirmed = true;
    _activate(_attempt);
  }

  void rejectHost() {
    if (phase != SessionPhase.verifyHost) return;
    _closedByUser = true;
    _end('Connection cancelled: the computer was not confirmed.', error: false);
  }

  void _activate(int attempt) {
    _everActive = true;
    _reconnectTries = 0;
    _lostAt = null;
    activeSince ??= DateTime.now();
    _setPhase(SessionPhase.active, 'Connected');
    if (_pendingHostKey != null) onAuthenticated?.call(_pendingHostKey!, _pendingHostName ?? computer.name, route ?? ConnectionRoute.lan);
    _sendControl(Msg.setQuality(preferredQuality));
    _statsTimer?.cancel();
    _statsTimer = Timer.periodic(const Duration(seconds: 1), (_) => _sampleStats(attempt));
  }

  Future<void> _sampleStats(int attempt) async {
    final pc = _pc;
    if (pc == null || attempt != _attempt || phase != SessionPhase.active) return;
    try {
      final reports = await pc.getStats();
      final s = _calc.update([for (final r in reports) (id: r.id, type: r.type, values: r.values)]);
      stats = SessionStats(
        fps: s.fps,
        bitrateKbps: s.bitrateKbps,
        rttMs: s.rttMs ?? _controlRttMs,
        lossPercent: s.lossPercent,
        jitterMs: s.jitterMs,
        width: s.width != 0 ? s.width : videoWidth,
        height: s.height != 0 ? s.height : videoHeight,
        connectionType: s.connectionType,
        decoder: s.decoder,
        encoder: hostStats?.encoder ?? '',
      );
      notifyListeners();
      _sendControl(Msg.clientStats(
          fps: stats.fps, rttMs: stats.rttMs ?? 0, lossPercent: stats.lossPercent, jitterMs: stats.jitterMs, bitrateKbps: stats.bitrateKbps));
      if (++_pingCounter % 2 == 0) _sendControl(Msg.controlPing(DateTime.now().millisecondsSinceEpoch));
    } on Object {
      // stats are best effort
    }
  }

  bool _sendControl(Json msg) {
    final dc = _dc;
    if (dc == null || dc.state != RTCDataChannelState.RTCDataChannelOpen) return false;
    msg['seq'] = ++_seq;
    dc.send(RTCDataChannelMessage(jsonEncode(msg)));
    return true;
  }

  /// Sends an input or session-control message. Returns false if not connected.
  /// Pointer moves are dropped while the channel is congested so input never lags behind.
  bool send(Json msg) {
    if (phase != SessionPhase.active) return false;
    final t = msg['type'];
    if ((t == 'mouse-move' || t == 'mouse-rel') && (_dc?.bufferedAmount ?? 0) > 64 * 1024) return false;
    return _sendControl(msg);
  }

  void setQuality(QualityProfile q) {
    preferredQuality = q;
    send(Msg.setQuality(q));
  }

  // ------------------------------------------------------------------ teardown & reconnect

  /// Connection dropped. Reconnects automatically if the session was up before;
  /// a first connection that never worked ends with an error instead.
  void _lost(int attempt, String reason, {bool finalIfNew = false}) {
    if (attempt != _attempt || phase == SessionPhase.ended || _closedByUser) return;
    _teardownAttempt();
    if (!_everActive || !autoReconnect) {
      _end(reason, error: true);
      return;
    }
    _lostAt ??= DateTime.now();
    if (DateTime.now().difference(_lostAt!) > _reconnectWindow) {
      _end('$reason. Could not reconnect.', error: true);
      return;
    }
    _reconnectTries++;
    final delay = Duration(milliseconds: (const [500, 1000, 2000, 3000, 5000])[(_reconnectTries - 1).clamp(0, 4)]);
    _setPhase(SessionPhase.reconnecting, 'Reconnecting… ($reason)');
    _reconnectTimer?.cancel();
    _reconnectTimer = Timer(delay, () {
      if (!_closedByUser && phase == SessionPhase.reconnecting) _connect();
    });
  }

  void _fail(int attempt, String reason) {
    if (attempt != _attempt) return;
    _end(reason, error: true);
  }

  void _end(String reason, {required bool error}) {
    if (phase == SessionPhase.ended) return;
    _attempt++;
    _teardownAttempt(sendBye: true);
    endReason = reason;
    endedWithError = error;
    _setPhase(SessionPhase.ended, reason);
  }

  void _teardownAttempt({bool sendBye = false}) {
    _connectTimer?.cancel();
    _disconnectTimer?.cancel();
    _disconnectTimer = null;
    _statsTimer?.cancel();
    _reconnectTimer?.cancel();
    final t = _transport;
    final pc = _pc;
    final dc = _dc;
    _transport = null;
    _pc = null;
    _dc = null;
    _signalSub?.cancel();
    _signalSub = null;
    if (sendBye) {
      try {
        t?.send(Msg.bye('client disconnected'));
      } on Object {
        // transport already gone
      }
    }
    unawaited(() async {
      try {
        await dc?.close();
      } on Object {/* ignore */}
      try {
        await pc?.close();
      } on Object {/* ignore */}
      try {
        await t?.close();
      } on Object {/* ignore */}
    }());
  }

  /// User pressed Disconnect.
  Future<void> disconnect() async {
    if (phase == SessionPhase.ended) return;
    _closedByUser = true;
    _sendControl(Msg.releaseAll());
    _end('Disconnected', error: false);
  }

  /// Retry after the session ended with an error.
  Future<void> retry() async {
    if (phase != SessionPhase.ended) return;
    _closedByUser = false;
    endReason = null;
    endedWithError = false;
    _lostAt = null;
    _reconnectTries = 0;
    await _connect();
  }

  void _setPhase(SessionPhase p, String s) {
    phase = p;
    status = s;
    notifyListeners();
  }

  @override
  void dispose() {
    _closedByUser = true;
    if (phase != SessionPhase.ended) _end('Disconnected', error: false);
    renderer.srcObject = null;
    if (_rendererReady) unawaited(renderer.dispose());
    super.dispose();
  }

  // ------------------------------------------------------------------ texts

  static String _rejectText(String? reason) => switch (reason) {
        'remote-access-disabled' => 'Remote access is turned off on the computer.',
        'busy' => 'The computer is busy with another session.',
        'protocol-mismatch' => 'The computer runs an incompatible RemoteDesk version.',
        _ => 'The computer refused the connection (${reason ?? 'unknown'}).',
      };

  static String _deniedText(String? reason) => switch (reason) {
        'denied' => 'Access was declined on the computer.',
        'timeout' => 'Nobody confirmed the request on the computer in time.',
        'rate-limited' => 'Too many attempts. Wait a few minutes and try again.',
        'bad-signature' => 'Security check failed: the connection may have been tampered with.',
        'no-display' => 'The computer has no display to share right now.',
        _ => 'Access denied (${reason ?? 'unknown'}).',
      };

  static String _endText(String? reason) => switch (reason) {
        'disconnected by host' => 'The computer ended the session.',
        'access revoked' => 'Access for this iPhone was revoked on the computer.',
        'remote access turned off' => 'Remote access was turned off on the computer.',
        'host shutting down' => 'RemoteDesk on the computer was closed.',
        null || '' => 'Session ended.',
        _ => 'Session ended: $reason.',
      };
}
