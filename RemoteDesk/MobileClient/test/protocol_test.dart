import 'package:flutter_test/flutter_test.dart';
import 'package:remotedesk_mobile/protocol/base64url.dart';
import 'package:remotedesk_mobile/protocol/device_ids.dart';
import 'package:remotedesk_mobile/protocol/session_auth.dart';
import 'package:remotedesk_mobile/security/client_identity.dart';
import 'package:remotedesk_mobile/services/discovery_service.dart';
import 'package:remotedesk_mobile/services/pairing_link.dart';

// Vectors produced by the C# implementation (Shared/RemoteDesk.Shared) with seed 1..32.
const pk = 'ebVWLo_mVPlAeLES6KmLp5AfhTrmlb7X4OORC60ElmQ';
const id = '188957771';
const transcriptText = 'RemoteDesk-v1-auth|host|HN|CN|sha-256 AA:BB:CC:DD|sha-256 11:22:33:44|$pk|CK';
const csharpSignature = 'AtzZx_hhyBiMBUjjxh_e841wtYWt5G-ogKJoGKkuuFxlDquymol0lObvY6UEDXZxZ0W9J6-M4XxUINmoF9lHBQ';

void main() {
  final seed = List<int>.generate(32, (i) => i + 1);

  test('Ed25519 key from seed matches C#', () async {
    final identity = await ClientIdentity.fromSeed(seed);
    expect(identity.publicKeyText, pk);
  });

  test('device ID matches C#', () {
    expect(DeviceIds.fromPublicKeyText(pk), id);
    expect(DeviceIds.format(id), '188 957 771');
    expect(DeviceIds.normalize(' 188-957 771 '), id);
    expect(DeviceIds.normalize('12345678'), isNull);
    expect(DeviceIds.matches(id, pk), isTrue);
    expect(DeviceIds.matches('188957772', pk), isFalse);
  });

  test('transcript, signature and SAS match C#', () async {
    final t = SessionAuth.transcript(
        role: 'host', hostNonce: 'HN', clientNonce: 'CN', hostFingerprint: 'sha-256 aa:bb:cc:dd', clientFingerprint: 'SHA-256 11:22:33:44', hostKey: pk, clientKey: 'CK');
    expect(t, transcriptText);
    final identity = await ClientIdentity.fromSeed(seed);
    expect(await identity.sign(t), csharpSignature); // Ed25519 is deterministic
    expect(await ClientIdentity.verify(t, csharpSignature, pk), isTrue);
    expect(await ClientIdentity.verify('${t}x', csharpSignature, pk), isFalse);
    expect(SessionAuth.computeSas(pk, 'CK', 'sha-256 aa:bb:cc:dd', 'SHA-256 11:22:33:44'), '928819');
  });

  test('fingerprint extraction from SDP', () {
    const sdp = 'v=0\r\na=group:BUNDLE 0 1\r\na=fingerprint:sha-256 ab:cd:ef\r\na=setup:actpass\r\n';
    expect(SessionAuth.extractFingerprint(sdp), 'sha-256 AB:CD:EF');
    expect(SessionAuth.extractFingerprint('v=0\r\n'), isNull);
  });

  test('base64url round trip without padding', () {
    for (var n = 0; n < 40; n++) {
      final bytes = List<int>.generate(n, (i) => (i * 37) & 0xFF);
      final s = Base64Url.encode(bytes);
      expect(s.contains('='), isFalse);
      expect(Base64Url.decode(s), bytes);
    }
  });

  group('pairing link', () {
    final link = 'remotedesk://pair?v=1&id=$id&k=$pk&n=Home%20PC&a=${Uri.encodeComponent('192.168.1.5:47800,10.0.0.2:47800')}&s=${Uri.encodeComponent('wss://rd.example.com/ws')}';

    test('parses the native form', () {
      final p = PairingLink.tryParse(link)!;
      expect(p.id, id);
      expect(p.hostKey, pk);
      expect(p.name, 'Home PC');
      expect(p.addresses, ['192.168.1.5:47800', '10.0.0.2:47800']);
      expect(p.signalingUrl, 'wss://rd.example.com/ws');
    });

    test('parses the http QR form used by the browser client', () {
      final p = PairingLink.tryParse('http://192.168.1.5:47800/?pair=${Uri.encodeComponent(link)}')!;
      expect(p.id, id);
    });

    test('rejects a key that does not match the ID', () {
      expect(PairingLink.tryParse(link.replaceFirst('id=$id', 'id=188957772')), isNull);
      expect(PairingLink.tryParse('https://example.com'), isNull);
    });
  });

  test('mDNS TXT record validation', () {
    final h = DiscoveryService.parseService(
        serviceName: 'DESKTOP', attributes: {'v': '1', 'id': id, 'name': 'Home PC', 'pk': pk}, addresses: ['192.168.1.5', 'fe80::1', '2001:db8::5'], hostname: 'desktop.local.', port: 47800)!;
    expect(h.name, 'Home PC');
    expect(h.endpoints, ['192.168.1.5:47800', '[2001:db8::5]:47800']);
    expect(DiscoveryService.parseService(serviceName: 'x', attributes: {'v': '1', 'id': '188957772', 'pk': pk}, addresses: ['1.2.3.4'], hostname: null, port: 1), isNull);
    expect(DiscoveryService.parseService(serviceName: 'x', attributes: {'v': '2', 'id': id}, addresses: ['1.2.3.4'], hostname: null, port: 1), isNull);
  });
}
