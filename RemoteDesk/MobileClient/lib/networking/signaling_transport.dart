import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';

import 'package:http/http.dart' as http;
import 'package:web_socket_channel/web_socket_channel.dart';

import '../models/computer.dart';
import '../protocol/constants.dart';
import '../protocol/device_ids.dart';
import '../protocol/messages.dart';
import '../security/client_identity.dart';
import '../protocol/session_auth.dart';

class SignalingException implements Exception {
  SignalingException(this.code, this.message);
  final String code;
  final String message;

  /// Errors that will not go away by retrying.
  bool get isFinal => const {'unauthorized', 'protocol-mismatch', 'bad-request', 'bad-url'}.contains(code);

  @override
  String toString() => message.isEmpty ? code : message;
}

/// Carries the WebRTC session messages (offer/answer/ice/bye) between the phone and
/// one host, either directly over the LAN or relayed by the signaling server.
/// Signaling is untrusted: the DTLS-bound signatures checked by the session catch tampering.
abstract class SignalingTransport {
  ConnectionRoute get route;
  List<IceServer> get iceServers;

  /// Session messages from the host. Closes when the transport closes.
  Stream<Json> get messages;

  /// Human readable reason once [messages] is done.
  String? get closeReason;

  void send(Json message);
  Future<void> close();
}

String _platformLabel() => kIsWeb ? 'web' : 'ios';

/// ws://ip:port/ws on the host's local signaling endpoint.
class LanTransport implements SignalingTransport {
  LanTransport._(this._channel, this.endpoint);

  final WebSocketChannel _channel;
  final String endpoint;
  final _out = StreamController<Json>();
  String? _closeReason;

  @override
  ConnectionRoute get route => ConnectionRoute.lan;
  @override
  List<IceServer> get iceServers => const [];
  @override
  Stream<Json> get messages => _out.stream;
  @override
  String? get closeReason => _closeReason;

  static Uri uriFor(String endpoint) => Uri.parse('ws://$endpoint${Protocol.webSocketPath}');

  static Future<LanTransport> open(String endpoint, ClientIdentity identity, String clientName,
      {Duration timeout = const Duration(seconds: 4)}) async {
    final channel = WebSocketChannel.connect(uriFor(endpoint));
    await channel.ready.timeout(timeout);
    final t = LanTransport._(channel, endpoint);
    channel.stream.listen(
      (data) {
        if (data is! String || data.length > Protocol.maxMessageBytes) return;
        final msg = decodeJson(data);
        if (msg != null) t._out.add(msg);
      },
      onDone: () {
        t._closeReason ??= 'connection closed';
        t._out.close();
      },
      onError: (Object e) => t._closeReason = e.toString(),
      cancelOnError: true,
    );
    t.send(Msg.sessionRequest(identity.publicKeyText, clientName, _platformLabel()));
    return t;
  }

  @override
  void send(Json message) => _channel.sink.add(jsonEncode(message));

  @override
  Future<void> close() async {
    _closeReason ??= 'closed';
    await _channel.sink.close();
  }

  /// GET http://endpoint/info — returns the host ID if a RemoteDesk host answers there.
  static Future<String?> probe(String endpoint, {Duration timeout = const Duration(milliseconds: 1500)}) async {
    try {
      final r = await http.get(Uri.parse('http://$endpoint/info')).timeout(timeout);
      if (r.statusCode != 200) return null;
      final j = jsonDecode(r.body) as Map<String, dynamic>;
      final id = DeviceIds.normalize(j['hostId'] as String?);
      final key = j['hostKey'] as String?;
      if (id == null || key == null || !DeviceIds.matches(id, key)) return null;
      return id;
    } on Object {
      return null;
    }
  }
}

/// Connection to the RemoteDesk signaling server (wss://server/ws). Authenticates the
/// phone by signing the server's challenge with the phone's key.
class ServerConnection {
  ServerConnection._(this._channel);

  final WebSocketChannel _channel;
  final _incoming = StreamController<Json>.broadcast();
  List<IceServer> iceServers = const [];
  String? closeReason;
  bool _closed = false;

  Stream<Json> get incoming => _incoming.stream;
  bool get isClosed => _closed;

  static Future<ServerConnection> open(String url, ClientIdentity identity, String? accessKey,
      {Duration timeout = const Duration(seconds: 8)}) async {
    final uri = Uri.parse(url);
    if (uri.scheme != 'wss' && uri.scheme != 'ws') {
      throw SignalingException('bad-url', 'The server address must start with wss://');
    }
    final channel = WebSocketChannel.connect(uri);
    await channel.ready.timeout(timeout);
    final c = ServerConnection._(channel);
    final welcome = Completer<void>();
    channel.stream.listen(
      (data) async {
        if (data is! String || data.length > Protocol.maxMessageBytes) return;
        final msg = decodeJson(data);
        if (msg == null) return;
        switch (msg['type']) {
          case 'challenge':
            final nonce = msg['nonce'] as String? ?? '';
            final sig = await identity.sign(SessionAuth.signalingMessage(nonce, 'client'));
            c._send(Msg.hello(identity.publicKeyText, sig, (accessKey?.isEmpty ?? true) ? null : accessKey));
          case 'welcome':
            c.iceServers = ((msg['iceServers'] as List?) ?? const [])
                .whereType<Map>()
                .map((m) => IceServer.fromJson(m.cast<String, dynamic>()))
                .toList();
            if (!welcome.isCompleted) welcome.complete();
          case 'ping':
            c._send({'type': 'pong', 't': msg['t']});
          case 'error' when !welcome.isCompleted:
            welcome.completeError(SignalingException(msg['code'] as String? ?? 'error', msg['message'] as String? ?? ''));
          default:
            if (!c._incoming.isClosed) c._incoming.add(msg);
        }
      },
      onDone: () {
        c._closed = true;
        c.closeReason ??= 'server connection closed';
        if (!welcome.isCompleted) welcome.completeError(SignalingException('closed', 'The server closed the connection'));
        c._incoming.close();
      },
      onError: (Object e) => c.closeReason = e.toString(),
      cancelOnError: true,
    );
    try {
      await welcome.future.timeout(timeout);
    } on Object {
      await c.close();
      rethrow;
    }
    return c;
  }

  void _send(Json m) {
    if (!_closed) _channel.sink.add(jsonEncode(m));
  }

  Future<Map<String, bool>> queryPresence(List<String> hostIds, {Duration timeout = const Duration(seconds: 5)}) async {
    final f = incoming.firstWhere((m) => m['type'] == 'presence').timeout(timeout);
    _send(Msg.presenceQuery(hostIds));
    final m = await f;
    return ((m['online'] as Map?) ?? const {}).map((k, v) => MapEntry(k.toString(), v == true));
  }

  Future<void> close() async {
    _closed = true;
    await _channel.sink.close();
  }

  /// Asks the server to connect to [hostId] and returns a relayed transport.
  Future<RelayTransport> connectTo(String hostId, ClientIdentity identity, String clientName,
      {Duration timeout = const Duration(seconds: 10)}) async {
    final f = incoming.firstWhere((m) => m['type'] == 'connecting' || m['type'] == 'error').timeout(timeout);
    _send(Msg.connect(hostId));
    final m = await f;
    if (m['type'] == 'error') {
      throw SignalingException(m['code'] as String? ?? 'error', m['message'] as String? ?? '');
    }
    final t = RelayTransport._(this, m['sessionId'] as String);
    t.send(Msg.sessionRequest(identity.publicKeyText, clientName, _platformLabel()));
    return t;
  }
}

/// Session messages wrapped in {type: relay, sessionId, payload} through the server.
class RelayTransport implements SignalingTransport {
  RelayTransport._(this._server, this.sessionId) {
    _sub = _server.incoming.listen((m) {
      if (m['sessionId'] != sessionId) return;
      if (m['type'] == 'relay' && m['payload'] is Map) {
        _out.add((m['payload'] as Map).cast<String, dynamic>());
      } else if (m['type'] == 'ended') {
        _closeReason = 'host left (${m['reason'] ?? 'ended'})';
        _finish();
      } else if (m['type'] == 'error') {
        _closeReason = m['message'] as String? ?? 'server error';
      }
    }, onDone: () {
      _closeReason ??= _server.closeReason ?? 'server connection closed';
      _finish();
    });
  }

  final ServerConnection _server;
  final String sessionId;
  final _out = StreamController<Json>();
  late final StreamSubscription<Json> _sub;
  String? _closeReason;

  @override
  ConnectionRoute get route => ConnectionRoute.internet;
  @override
  List<IceServer> get iceServers => _server.iceServers;
  @override
  Stream<Json> get messages => _out.stream;
  @override
  String? get closeReason => _closeReason;

  @override
  void send(Json message) => _server._send(Msg.relay(sessionId, message));

  void _finish() {
    if (!_out.isClosed) _out.close();
  }

  @override
  Future<void> close() async {
    _closeReason ??= 'closed';
    _server._send(Msg.end(sessionId));
    await _sub.cancel();
    _finish();
    await _server.close();
  }
}
