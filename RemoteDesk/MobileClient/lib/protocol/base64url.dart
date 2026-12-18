import 'dart:convert';
import 'dart:typed_data';

/// Unpadded base64url, as used for keys, nonces and signatures on the wire.
abstract final class Base64Url {
  static String encode(List<int> bytes) => base64Url.encode(bytes).replaceAll('=', '');

  static Uint8List decode(String text) {
    var s = text.trim();
    switch (s.length % 4) {
      case 2:
        s += '==';
      case 3:
        s += '=';
      case 1:
        throw const FormatException('Invalid base64url length');
    }
    return base64Url.decode(s);
  }
}
