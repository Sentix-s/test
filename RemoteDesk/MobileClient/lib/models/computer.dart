import '../protocol/device_ids.dart';

/// A computer saved on the phone. [hostKey] is pinned after the first successful,
/// signature-verified connection (or taken from the pairing QR code).
class Computer {
  Computer({
    required this.id,
    required this.name,
    this.hostKey,
    List<String>? addresses,
    this.signalingUrl,
    this.lastConnected,
    this.added,
  }) : addresses = addresses ?? <String>[];

  factory Computer.fromJson(Map<String, dynamic> j) => Computer(
        id: j['id'] as String,
        name: j['name'] as String? ?? 'Computer',
        hostKey: j['hostKey'] as String?,
        addresses: ((j['addresses'] as List?) ?? const []).whereType<String>().toList(),
        signalingUrl: j['signalingUrl'] as String?,
        lastConnected: DateTime.tryParse(j['lastConnected'] as String? ?? ''),
        added: DateTime.tryParse(j['added'] as String? ?? ''),
      );

  final String id;
  String name;
  String? hostKey;

  /// Last known LAN endpoints "ip:port" (from the QR code or mDNS).
  List<String> addresses;

  /// Signaling server announced by the host's QR code (optional; settings win).
  String? signalingUrl;
  DateTime? lastConnected;
  DateTime? added;

  String get formattedId => DeviceIds.format(id);

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'hostKey': hostKey,
        'addresses': addresses,
        'signalingUrl': signalingUrl,
        'lastConnected': lastConnected?.toIso8601String(),
        'added': added?.toIso8601String(),
      };
}

enum ConnectionRoute { lan, internet }

class HistoryEntry {
  HistoryEntry({required this.computerId, required this.computerName, required this.started, required this.duration, required this.route, required this.result});

  factory HistoryEntry.fromJson(Map<String, dynamic> j) => HistoryEntry(
        computerId: j['computerId'] as String? ?? '',
        computerName: j['computerName'] as String? ?? '',
        started: DateTime.tryParse(j['started'] as String? ?? '') ?? DateTime.fromMillisecondsSinceEpoch(0),
        duration: Duration(seconds: (j['durationSeconds'] as num?)?.toInt() ?? 0),
        route: (j['route'] == 'internet') ? ConnectionRoute.internet : ConnectionRoute.lan,
        result: j['result'] as String? ?? '',
      );

  final String computerId;
  final String computerName;
  final DateTime started;
  final Duration duration;
  final ConnectionRoute route;
  final String result;

  Map<String, dynamic> toJson() => {
        'computerId': computerId,
        'computerName': computerName,
        'started': started.toIso8601String(),
        'durationSeconds': duration.inSeconds,
        'route': route.name,
        'result': result,
      };
}
