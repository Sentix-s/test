import 'dart:async';

import 'package:bonsoir/bonsoir.dart';
import 'package:flutter/foundation.dart';

import '../protocol/constants.dart';
import '../protocol/device_ids.dart';

/// A RemoteDesk host announced on the local network via mDNS/Bonjour.
class DiscoveredHost {
  DiscoveredHost({required this.id, required this.name, required this.hostKey, required this.endpoints, required this.serviceName});

  final String id;
  final String name;
  final String? hostKey;

  /// "host:port" endpoints, IPv4 first.
  final List<String> endpoints;
  final String serviceName;
}

/// Browses `_remotedesk._tcp` with Bonjour. On iOS this triggers the Local Network
/// permission prompt the first time (NSLocalNetworkUsageDescription + NSBonjourServices
/// in Info.plist); if the user declines, discovery silently finds nothing and the app
/// falls back to the QR code addresses and the Internet route.
class DiscoveryService extends ChangeNotifier {
  BonsoirDiscovery? _discovery;
  StreamSubscription<BonsoirDiscoveryEvent>? _sub;
  final Map<String, DiscoveredHost> _byService = {};
  bool _running = false;
  String? error;

  bool get running => _running;

  Map<String, DiscoveredHost> get hostsById => {for (final h in _byService.values) h.id: h};

  Future<void> start() async {
    if (_running || kIsWeb) return;
    _running = true;
    try {
      final d = BonsoirDiscovery(type: Protocol.mdnsServiceType, printLogs: false);
      _discovery = d;
      await d.initialize();
      _sub = d.eventStream?.listen((event) => _onEvent(d, event));
      await d.start();
      error = null;
    } on Object catch (e) {
      error = e.toString();
      _running = false;
    }
    notifyListeners();
  }

  Future<void> stop() async {
    _running = false;
    await _sub?.cancel();
    _sub = null;
    try {
      await _discovery?.stop();
    } on Object {
      // already stopped
    }
    _discovery = null;
    _byService.clear();
    notifyListeners();
  }

  /// Restart browsing (pull-to-refresh, app resumed).
  Future<void> refresh() async {
    await stop();
    await start();
  }

  void _onEvent(BonsoirDiscovery d, BonsoirDiscoveryEvent event) {
    switch (event) {
      case BonsoirDiscoveryServiceFoundEvent(:final service):
        d.serviceResolver.resolveService(service);
      case BonsoirDiscoveryServiceResolvedEvent(:final service):
      case BonsoirDiscoveryServiceUpdatedEvent(:final service):
        final host = parseService(
          serviceName: service.name,
          attributes: service.attributes,
          addresses: service.hostAddresses,
          hostname: service.hostname,
          port: service.port,
        );
        if (host != null) {
          _byService[service.name] = host;
          notifyListeners();
        }
      case BonsoirDiscoveryServiceLostEvent(:final service):
        if (_byService.remove(service.name) != null) notifyListeners();
      default:
        break;
    }
  }

  /// Validates a resolved service's TXT record (v, id, name, pk). Exposed for tests.
  static DiscoveredHost? parseService({
    required String serviceName,
    required Map<String, String> attributes,
    required List<String> addresses,
    required String? hostname,
    required int port,
  }) {
    if (attributes['v'] != '${Protocol.version}') return null;
    final id = DeviceIds.normalize(attributes['id']);
    if (id == null || port <= 0) return null;
    final pk = attributes['pk'];
    // A TXT record whose key does not hash to the announced ID is ignored.
    if (pk != null && pk.isNotEmpty && !DeviceIds.matches(id, pk)) return null;

    final ipv4 = addresses.where((a) => !a.contains(':')).toList();
    final ipv6 = addresses.where((a) => a.contains(':') && !a.toLowerCase().startsWith('fe80')).toList();
    final endpoints = <String>[
      for (final a in ipv4) '$a:$port',
      for (final a in ipv6) '[$a]:$port',
      if (ipv4.isEmpty && ipv6.isEmpty && hostname != null && hostname.isNotEmpty) '${hostname.replaceAll(RegExp(r'\.$'), '')}:$port',
    ];
    if (endpoints.isEmpty) return null;
    final name = attributes['name'];
    return DiscoveredHost(
      id: id,
      name: (name == null || name.isEmpty) ? serviceName : name,
      hostKey: (pk == null || pk.isEmpty) ? null : pk,
      endpoints: endpoints,
      serviceName: serviceName,
    );
  }
}
