import '../protocol/device_ids.dart';

/// Parsed `remotedesk://pair?v=1&id=..&k=..&n=..&a=ip:port,..&s=..` link from the host's QR code
/// (built by WindowsHost/.../Application/PairingLink.cs).
class PairingLink {
  const PairingLink({required this.id, required this.hostKey, required this.name, required this.addresses, this.signalingUrl});

  final String id;
  final String hostKey;
  final String name;
  final List<String> addresses;
  final String? signalingUrl;

  /// Returns null if the text is not a valid RemoteDesk pairing link, or if the
  /// ID does not belong to the key (a tampered code).
  static PairingLink? tryParse(String text) {
    var uri = Uri.tryParse(text.trim());
    // The host's QR code is http://<pc>:47800/?pair=<remotedesk link> so the iPhone camera
    // opens the browser client; the native app accepts both forms.
    if (uri != null && (uri.scheme == 'http' || uri.scheme == 'https') && uri.queryParameters['pair'] != null) {
      uri = Uri.tryParse(uri.queryParameters['pair']!);
    }
    if (uri == null || uri.scheme != 'remotedesk' || uri.host != 'pair') return null;
    final q = uri.queryParameters;
    if (q['v'] != '1') return null;
    final id = DeviceIds.normalize(q['id']);
    final key = q['k'];
    if (id == null || key == null || key.isEmpty) return null;
    if (!DeviceIds.matches(id, key)) return null;
    final addrs = (q['a'] ?? '').split(',').map((s) => s.trim()).where(_isEndpoint).take(5).toList();
    final s = q['s']?.trim();
    return PairingLink(
      id: id,
      hostKey: key,
      name: (q['n'] ?? '').trim().isEmpty ? 'Computer $id' : q['n']!.trim(),
      addresses: addrs,
      signalingUrl: (s != null && (s.startsWith('wss://') || s.startsWith('ws://'))) ? s : null,
    );
  }

  static bool _isEndpoint(String s) => RegExp(r'^[0-9A-Za-z\.\-:\[\]]+:\d{1,5}$').hasMatch(s);
}
