import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

import 'package:cryptography/dart.dart';

import 'base64url.dart';
import 'constants.dart';

/// Channel-bound mutual authentication helpers
/// (mirrors Shared/RemoteDesk.Shared/Crypto/SessionAuth.cs).
///
/// Both sides sign a transcript that contains the DTLS fingerprints of the WebRTC
/// connection, so a signaling server that swaps the SDP (man-in-the-middle) makes
/// the signatures fail.
abstract final class SessionAuth {
  static final Random _random = Random.secure();

  static String newNonce() => Base64Url.encode(List<int>.generate(32, (_) => _random.nextInt(256)));

  /// "sha-256 ab:cd:..." -> "sha-256 AB:CD:..."
  static String normalizeFingerprint(String fingerprint) {
    final parts = fingerprint.trim().split(RegExp(r'\s+'));
    if (parts.length < 2) throw FormatException('Bad fingerprint: $fingerprint');
    return '${parts[0].toLowerCase()} ${parts[1].toUpperCase()}';
  }

  static String? extractFingerprint(String sdp) {
    final m = RegExp(r'a=fingerprint:([^\r\n]+)', caseSensitive: false).firstMatch(sdp);
    return m == null ? null : normalizeFingerprint(m.group(1)!);
  }

  static String transcript({
    required String role,
    required String hostNonce,
    required String clientNonce,
    required String hostFingerprint,
    required String clientFingerprint,
    required String hostKey,
    required String clientKey,
  }) =>
      [
        Protocol.authPrefix,
        role,
        hostNonce,
        clientNonce,
        normalizeFingerprint(hostFingerprint),
        normalizeFingerprint(clientFingerprint),
        hostKey,
        clientKey,
      ].join('|');

  /// 6-digit short authentication string shown on both the phone and the PC.
  static String computeSas(String hostKey, String clientKey, String hostFingerprint, String clientFingerprint) {
    final text = [
      Protocol.sasPrefix,
      hostKey,
      clientKey,
      normalizeFingerprint(hostFingerprint),
      normalizeFingerprint(clientFingerprint),
    ].join('|');
    final h = const DartSha256().hashSync(utf8.encode(text)).bytes;
    final v = (h[0] << 24) | (h[1] << 16) | (h[2] << 8) | h[3];
    return (v % 1000000).toString().padLeft(6, '0');
  }

  static String signalingMessage(String nonce, String subject) => '${Protocol.signalingPrefix}|$nonce|$subject';

  static Uint8List bytes(String s) => Uint8List.fromList(utf8.encode(s));
}
