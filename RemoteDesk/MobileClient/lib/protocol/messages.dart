import 'dart:convert';

/// JSON messages exchanged with the host. Outgoing messages are plain maps built
/// by [Msg]; incoming host messages are parsed into small typed views.
/// Field names mirror Shared/RemoteDesk.Shared/Protocol/*.cs (camelCase, "type" discriminator).
typedef Json = Map<String, dynamic>;

Json? decodeJson(String text) {
  try {
    final v = jsonDecode(text);
    return v is Map<String, dynamic> && v['type'] is String ? v : null;
  } on FormatException {
    return null;
  }
}

enum MouseButton {
  left,
  right,
  middle,
  x1,
  x2;

  String get wire => name;
}

enum QualityProfile {
  economy('Economy', '720p · 30 fps'),
  balanced('Balanced', '1080p · 60 fps'),
  high('High quality', 'Native · 60 fps');

  const QualityProfile(this.label, this.detail);
  final String label;
  final String detail;

  static QualityProfile parse(Object? v) =>
      QualityProfile.values.firstWhere((q) => q.name == v, orElse: () => QualityProfile.balanced);
}

/// Builders for messages the phone sends.
abstract final class Msg {
  // ---- signaling (LAN WebSocket, or wrapped in "relay" through the server)
  static Json sessionRequest(String clientKey, String clientName, String platform) =>
      {'type': 'session-request', 'protocol': 1, 'clientKey': clientKey, 'clientName': clientName, 'platform': platform};
  static Json answer(String sdp) => {'type': 'answer', 'sdp': sdp};
  static Json ice(String candidate, String? sdpMid, int? sdpMLineIndex) =>
      {'type': 'ice', 'candidate': candidate, 'sdpMid': sdpMid, 'sdpMLineIndex': sdpMLineIndex};
  static Json bye(String reason) => {'type': 'bye', 'reason': reason};

  // ---- signaling server
  static Json hello(String publicKey, String signature, String? accessKey) =>
      {'type': 'hello', 'publicKey': publicKey, 'signature': signature, 'accessKey': accessKey};
  static Json presenceQuery(List<String> hostIds) => {'type': 'presence-query', 'hostIds': hostIds};
  static Json connect(String hostId) => {'type': 'connect', 'hostId': hostId};
  static Json relay(String sessionId, Json payload) => {'type': 'relay', 'sessionId': sessionId, 'payload': payload};
  static Json end(String sessionId) => {'type': 'end', 'sessionId': sessionId};
  static Json ping(int t) => {'type': 'ping', 't': t};

  // ---- control channel (seq is added by the session)
  static Json authHello(String clientKey, String clientName, String clientNonce) =>
      {'type': 'auth-hello', 'protocol': 1, 'clientKey': clientKey, 'clientName': clientName, 'clientNonce': clientNonce};
  static Json authResponse(String signature) => {'type': 'auth-response', 'signature': signature};

  /// Absolute pointer position, normalised to the shared monitor (0..1).
  static Json mouseMove(double x, double y) => {'type': 'mouse-move', 'x': x, 'y': y};

  /// Relative pointer motion in host pixels.
  static Json mouseRel(double dx, double dy) => {'type': 'mouse-rel', 'dx': dx, 'dy': dy};
  static Json mouseButton(MouseButton b, bool down) => {'type': 'mouse-button', 'button': b.wire, 'down': down};
  static Json click(MouseButton b, [int count = 1]) => {'type': 'click', 'button': b.wire, 'count': count};

  /// Wheel deltas in Windows units (120 = one notch). Positive dy scrolls up.
  static Json wheel(int dx, int dy) => {'type': 'wheel', 'dx': _int(dx), 'dy': _int(dy)};

  /// In the browser build ints are JS numbers, and -0 would be encoded as "-0.0",
  /// which the host's integer fields reject. Normalise to a plain integer.
  static int _int(num v) => v == 0 ? 0 : v.toInt();

  /// [usage] is a USB HID usage: (page << 16) | id, e.g. 0x00070004 for "A".
  static Json key(int usage, bool down) => {'type': 'key', 'usage': _int(usage), 'down': down};
  static Json text(String text) => {'type': 'text', 'text': text};
  static Json shortcut(List<int> usages) => {'type': 'shortcut', 'usages': usages};
  static Json releaseAll() => {'type': 'release-all'};
  static Json setMonitor(int index) => {'type': 'set-monitor', 'index': index};
  static Json setQuality(QualityProfile p) => {'type': 'set-quality', 'profile': p.name};
  static Json requestKeyFrame() => {'type': 'request-keyframe'};
  static Json controlPing(int t) => {'type': 'ping', 't': t};
  static Json clientStats({required double fps, required double rttMs, required double lossPercent, required double jitterMs, required int bitrateKbps}) =>
      {'type': 'client-stats', 'fps': fps, 'rttMs': rttMs, 'lossPercent': lossPercent, 'jitterMs': jitterMs, 'bitrateKbps': bitrateKbps};
}

class MonitorInfo {
  const MonitorInfo({required this.index, required this.name, required this.x, required this.y, required this.width, required this.height, required this.primary});

  factory MonitorInfo.fromJson(Json j) => MonitorInfo(
        index: (j['index'] as num?)?.toInt() ?? 0,
        name: j['name'] as String? ?? 'Display',
        x: (j['x'] as num?)?.toInt() ?? 0,
        y: (j['y'] as num?)?.toInt() ?? 0,
        width: (j['width'] as num?)?.toInt() ?? 0,
        height: (j['height'] as num?)?.toInt() ?? 0,
        primary: j['primary'] as bool? ?? false,
      );

  final int index;
  final String name;
  final int x, y, width, height;
  final bool primary;
}

class HostInfo {
  const HostInfo({required this.hostName, required this.monitors, required this.activeMonitor, required this.quality, required this.encoder, required this.multiMonitor, required this.unicodeText});

  factory HostInfo.fromJson(Json j) {
    final caps = (j['capabilities'] as Map?)?.cast<String, dynamic>() ?? const {};
    return HostInfo(
      hostName: j['hostName'] as String? ?? 'Computer',
      monitors: ((j['monitors'] as List?) ?? const []).whereType<Map>().map((m) => MonitorInfo.fromJson(m.cast<String, dynamic>())).toList(),
      activeMonitor: (j['activeMonitor'] as num?)?.toInt() ?? 0,
      quality: QualityProfile.parse(j['quality']),
      encoder: j['encoder'] as String? ?? '',
      multiMonitor: caps['multiMonitor'] as bool? ?? false,
      unicodeText: caps['unicodeText'] as bool? ?? true,
    );
  }

  final String hostName;
  final List<MonitorInfo> monitors;
  final int activeMonitor;
  final QualityProfile quality;
  final String encoder;
  final bool multiMonitor;
  final bool unicodeText;

  MonitorInfo? get active {
    for (final m in monitors) {
      if (m.index == activeMonitor) return m;
    }
    return monitors.isEmpty ? null : monitors.first;
  }
}

class HostStats {
  const HostStats({required this.encoder, required this.fps, required this.bitrateKbps, required this.targetBitrateKbps, required this.width, required this.height});

  factory HostStats.fromJson(Json j) => HostStats(
        encoder: j['encoder'] as String? ?? '',
        fps: (j['fps'] as num?)?.toDouble() ?? 0,
        bitrateKbps: (j['bitrateKbps'] as num?)?.toInt() ?? 0,
        targetBitrateKbps: (j['targetBitrateKbps'] as num?)?.toInt() ?? 0,
        width: (j['width'] as num?)?.toInt() ?? 0,
        height: (j['height'] as num?)?.toInt() ?? 0,
      );

  final String encoder;
  final double fps;
  final int bitrateKbps, targetBitrateKbps, width, height;
}

class IceServer {
  const IceServer(this.urls, {this.username, this.credential});

  factory IceServer.fromJson(Json j) => IceServer(
        ((j['urls'] as List?) ?? const []).whereType<String>().toList(),
        username: j['username'] as String?,
        credential: j['credential'] as String?,
      );

  final List<String> urls;
  final String? username;
  final String? credential;

  Map<String, dynamic> toRtc() => {
        'urls': urls,
        if (username != null) 'username': username,
        if (credential != null) 'credential': credential,
      };
}
