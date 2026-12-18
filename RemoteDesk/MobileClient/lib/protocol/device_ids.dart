import 'dart:convert';
import 'dart:typed_data';

import 'package:cryptography/dart.dart';

import 'base64url.dart';

/// 9-digit computer IDs derived from the host's Ed25519 public key
/// (mirrors Shared/RemoteDesk.Shared/Crypto/DeviceIds.cs):
/// first 8 bytes of SHA-256(publicKey), big-endian, modulo 10^9, zero-padded.
abstract final class DeviceIds {
  static final BigInt _modulus = BigInt.from(1000000000);

  static String fromPublicKey(List<int> publicKey) {
    final hash = const DartSha256().hashSync(publicKey).bytes;
    var value = BigInt.zero;
    for (var i = 0; i < 8; i++) {
      value = (value << 8) | BigInt.from(hash[i]);
    }
    return (value % _modulus).toString().padLeft(9, '0');
  }

  static String fromPublicKeyText(String publicKeyBase64Url) => fromPublicKey(Base64Url.decode(publicKeyBase64Url));

  /// Strips spaces/dashes; returns null unless exactly 9 digits remain.
  static String? normalize(String? input) {
    if (input == null) return null;
    final digits = input.replaceAll(RegExp(r'[\s\-]'), '');
    return RegExp(r'^\d{9}$').hasMatch(digits) ? digits : null;
  }

  static bool isValid(String? input) => normalize(input) != null;

  /// "482913027" -> "482 913 027".
  static String format(String id) {
    final n = normalize(id);
    if (n == null) return id;
    return '${n.substring(0, 3)} ${n.substring(3, 6)} ${n.substring(6)}';
  }

  static bool matches(String id, String publicKeyBase64Url) {
    try {
      return normalize(id) == fromPublicKeyText(publicKeyBase64Url);
    } on FormatException {
      return false;
    }
  }

  static Uint8List utf8Bytes(String s) => Uint8List.fromList(utf8.encode(s));
}
