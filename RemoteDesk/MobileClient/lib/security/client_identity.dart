import 'dart:typed_data';

import 'package:cryptography/cryptography.dart';
import 'package:cryptography/dart.dart';

import '../protocol/base64url.dart';
import '../protocol/session_auth.dart';

/// The phone's Ed25519 identity. The 32-byte seed lives in the iOS Keychain
/// (see [IdentityStore]); it never leaves the device.
class ClientIdentity {
  ClientIdentity._(this._keyPair, this.publicKey);

  static final _algorithm = DartEd25519();

  final SimpleKeyPairData _keyPair;
  final Uint8List publicKey;

  String get publicKeyText => Base64Url.encode(publicKey);

  static Future<ClientIdentity> fromSeed(List<int> seed) async {
    if (seed.length != 32) throw ArgumentError('Ed25519 seed must be 32 bytes');
    final kp = await _algorithm.newKeyPairFromSeed(seed);
    final data = await kp.extract();
    final pub = await kp.extractPublicKey();
    return ClientIdentity._(data, Uint8List.fromList(pub.bytes));
  }

  static Future<(ClientIdentity, Uint8List)> generate() async {
    final seed = Uint8List.fromList(Base64Url.decode(SessionAuth.newNonce()));
    return (await fromSeed(seed), seed);
  }

  Future<String> sign(String message) async {
    final sig = await _algorithm.sign(SessionAuth.bytes(message), keyPair: _keyPair);
    return Base64Url.encode(sig.bytes);
  }

  static Future<bool> verify(String message, String signatureText, String publicKeyText) async {
    try {
      final pub = SimplePublicKey(Base64Url.decode(publicKeyText), type: KeyPairType.ed25519);
      final sig = Signature(Base64Url.decode(signatureText), publicKey: pub);
      return await _algorithm.verify(SessionAuth.bytes(message), signature: sig);
    } on Object {
      return false;
    }
  }
}
