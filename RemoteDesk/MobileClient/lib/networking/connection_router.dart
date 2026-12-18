import 'dart:async';

import '../models/computer.dart';
import '../security/client_identity.dart';
import '../services/discovery_service.dart';
import 'signaling_transport.dart';

class NoRouteException implements Exception {
  NoRouteException(this.message);
  final String message;
  @override
  String toString() => message;
}

/// Picks how to reach a computer: directly on the local network when it answers
/// there (mDNS or last known address), otherwise through the signaling server.
class ConnectionRouter {
  const ConnectionRouter();

  Future<SignalingTransport> open({
    required Computer computer,
    required DiscoveredHost? discovered,
    required ClientIdentity identity,
    required String clientName,
    required String serverUrl,
    required String? accessKey,
  }) async {
    final endpoints = <String>{...?discovered?.endpoints, ...computer.addresses}.toList();
    final lan = await findLanEndpoint(computer.id, endpoints);
    if (lan != null) {
      try {
        return await LanTransport.open(lan, identity, clientName);
      } on Object {
        // fall through to the Internet route
      }
    }

    final url = serverUrl.trim().isNotEmpty ? serverUrl.trim() : (computer.signalingUrl ?? '');
    if (url.isEmpty) {
      throw NoRouteException(endpoints.isEmpty
          ? 'The computer was not found on this Wi-Fi. Set up an Internet server in Settings to connect from anywhere.'
          : 'The computer did not answer on this Wi-Fi. Set up an Internet server in Settings to connect from anywhere.');
    }
    final server = await ServerConnection.open(url, identity, accessKey);
    try {
      return await server.connectTo(computer.id, identity, clientName);
    } on Object {
      await server.close();
      rethrow;
    }
  }

  /// Probes all candidate endpoints in parallel and returns the first one whose
  /// /info document carries the expected computer ID.
  static Future<String?> findLanEndpoint(String id, List<String> endpoints,
      {Duration timeout = const Duration(milliseconds: 1500)}) async {
    if (endpoints.isEmpty) return null;
    final done = Completer<String?>();
    var pending = endpoints.length;
    for (final e in endpoints) {
      LanTransport.probe(e, timeout: timeout).then((found) {
        if (found == id && !done.isCompleted) done.complete(e);
        if (--pending == 0 && !done.isCompleted) done.complete(null);
      });
    }
    return done.future;
  }
}
