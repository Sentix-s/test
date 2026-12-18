/// Connection quality figures shown in the stats overlay.
class SessionStats {
  const SessionStats({
    this.fps = 0,
    this.bitrateKbps = 0,
    this.rttMs,
    this.lossPercent = 0,
    this.jitterMs = 0,
    this.width = 0,
    this.height = 0,
    this.connectionType = '—',
    this.decoder = '',
    this.encoder = '',
  });

  final double fps;
  final int bitrateKbps;
  final double? rttMs;
  final double lossPercent;
  final double jitterMs;
  final int width;
  final int height;

  /// "Direct (LAN)", "Direct (P2P)", "Relay (TURN)".
  final String connectionType;
  final String decoder;
  final String encoder;

  SessionStats copyWith({String? encoder, double? rttMs}) => SessionStats(
        fps: fps,
        bitrateKbps: bitrateKbps,
        rttMs: rttMs ?? this.rttMs,
        lossPercent: lossPercent,
        jitterMs: jitterMs,
        width: width,
        height: height,
        connectionType: connectionType,
        decoder: decoder,
        encoder: encoder ?? this.encoder,
      );
}

/// Turns successive WebRTC getStats() snapshots into [SessionStats].
/// Pure Dart so it can be unit tested with recorded reports.
class StatsCalculator {
  double? _lastTimestampMs;
  int _lastBytes = 0;
  int _lastFrames = 0;
  int _lastLost = 0;
  int _lastReceived = 0;

  /// [reports] are (type, values) pairs from RTCPeerConnection.getStats().
  SessionStats update(List<({String id, String type, Map<dynamic, dynamic> values})> reports) {
    Map<dynamic, dynamic>? inbound;
    Map<dynamic, dynamic>? pair;
    final byId = <String, Map<dynamic, dynamic>>{};
    for (final r in reports) {
      byId[r.id] = r.values;
      if (r.type == 'inbound-rtp' && (r.values['kind'] ?? r.values['mediaType']) == 'video') inbound = r.values;
    }
    // Prefer the transport's selected pair, else a nominated succeeded pair.
    for (final r in reports) {
      if (r.type == 'transport' && r.values['selectedCandidatePairId'] is String) {
        pair = byId[r.values['selectedCandidatePairId']];
      }
    }
    if (pair == null) {
      for (final r in reports) {
        if (r.type == 'candidate-pair' && r.values['state'] == 'succeeded' && (r.values['nominated'] == true || r.values['selected'] == true)) {
          pair = r.values;
        }
      }
    }

    double fps = 0, loss = 0, jitter = 0;
    int kbps = 0, width = 0, height = 0;
    String decoder = '';
    if (inbound != null) {
      final double ts = (_num(inbound['timestamp']) ?? DateTime.now().millisecondsSinceEpoch).toDouble();
      final bytes = _num(inbound['bytesReceived'])?.toInt() ?? 0;
      final frames = _num(inbound['framesDecoded'])?.toInt() ?? 0;
      final lost = _num(inbound['packetsLost'])?.toInt() ?? 0;
      final received = _num(inbound['packetsReceived'])?.toInt() ?? 0;
      if (_lastTimestampMs != null && ts > _lastTimestampMs!) {
        final dt = (ts - _lastTimestampMs!) / 1000.0;
        kbps = ((bytes - _lastBytes) * 8 / 1000 / dt).round().clamp(0, 1 << 30);
        fps = ((frames - _lastFrames) / dt).clamp(0, 1000).toDouble();
        final dLost = lost - _lastLost;
        final dRecv = received - _lastReceived;
        if (dLost + dRecv > 0) loss = (dLost.clamp(0, 1 << 30) / (dLost + dRecv) * 100).clamp(0, 100).toDouble();
      }
      final reportedFps = _num(inbound['framesPerSecond']);
      if (reportedFps != null && reportedFps > 0) fps = reportedFps.toDouble();
      _lastTimestampMs = ts;
      _lastBytes = bytes;
      _lastFrames = frames;
      _lastLost = lost;
      _lastReceived = received;
      jitter = ((_num(inbound['jitter']) ?? 0) * 1000).toDouble();
      width = _num(inbound['frameWidth'])?.toInt() ?? 0;
      height = _num(inbound['frameHeight'])?.toInt() ?? 0;
      decoder = inbound['decoderImplementation']?.toString() ?? '';
    }

    double? rtt;
    var type = '—';
    if (pair != null) {
      final r = _num(pair['currentRoundTripTime']);
      if (r != null) rtt = r.toDouble() * 1000;
      final local = byId[pair['localCandidateId']];
      final remote = byId[pair['remoteCandidateId']];
      type = describeConnection(local?['candidateType']?.toString(), remote?['candidateType']?.toString(), remote?['address']?.toString() ?? remote?['ip']?.toString());
    }
    return SessionStats(fps: fps, bitrateKbps: kbps, rttMs: rtt, lossPercent: loss, jitterMs: jitter, width: width, height: height, connectionType: type, decoder: decoder);
  }

  static String describeConnection(String? localType, String? remoteType, String? remoteAddress) {
    if (localType == 'relay' || remoteType == 'relay') return 'Relay (TURN)';
    if (localType == null && remoteType == null) return '—';
    if (localType == 'host' && remoteType == 'host') return 'Direct (LAN)';
    if (remoteAddress != null && _isPrivate(remoteAddress)) return 'Direct (LAN)';
    return 'Direct (P2P)';
  }

  static bool _isPrivate(String ip) =>
      ip.startsWith('10.') ||
      ip.startsWith('192.168.') ||
      RegExp(r'^172\.(1[6-9]|2\d|3[01])\.').hasMatch(ip) ||
      ip.startsWith('fd') ||
      ip.startsWith('fe80') ||
      ip.endsWith('.local');

  static num? _num(Object? v) => v is num ? v : (v is String ? num.tryParse(v) : null);
}
