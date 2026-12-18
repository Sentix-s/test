import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import '../models/app_settings.dart';
import '../models/computer.dart';
import '../networking/connection_router.dart';
import '../networking/remote_session.dart';
import '../networking/signaling_transport.dart';
import '../protocol/device_ids.dart';
import '../security/client_identity.dart';
import 'discovery_service.dart';
import 'pairing_link.dart';
import 'storage.dart';

enum Availability { unknown, lan, internet, offline }

/// App-wide state: identity, saved computers, history, settings, discovery and presence.
class AppState extends ChangeNotifier {
  AppState(this.storage, {DiscoveryService? discovery}) : discovery = discovery ?? DiscoveryService() {
    this.discovery.addListener(_onDiscovery);
  }

  final Storage storage;
  final DiscoveryService discovery;
  late ClientIdentity identity;
  List<Computer> computers = [];
  List<HistoryEntry> history = [];
  AppSettings settings = AppSettings();
  String? accessKey;
  bool ready = false;

  final Map<String, Availability> _availability = {};
  final Map<String, bool> _serverPresence = {};
  final Map<String, bool> _lanProbe = {};
  String? presenceError;
  Timer? _presenceTimer;
  bool _refreshing = false;

  String get phoneId => DeviceIds.fromPublicKey(identity.publicKey);

  Future<void> load() async {
    identity = await storage.loadOrCreateIdentity();
    computers = await storage.loadComputers();
    history = await storage.loadHistory();
    settings = await storage.loadSettings();
    accessKey = await storage.readAccessKey();
    if (kIsWeb) await _adoptServingHost();
    ready = true;
    notifyListeners();
  }

  /// Browser build: the page comes from the PC's RemoteDesk host, so that PC is added
  /// automatically. A ?pair= link (from the QR code) also pins the PC's key.
  Future<void> _adoptServingHost() async {
    final base = Uri.base;
    final pair = PairingLink.tryParse(base.toString());
    if (pair != null) {
      await addFromPairing(pair);
    }
    try {
      final r = await http.get(base.replace(path: '/info', query: '', fragment: '')).timeout(const Duration(seconds: 3));
      if (r.statusCode != 200) return;
      final j = jsonDecode(r.body) as Map<String, dynamic>;
      final id = DeviceIds.normalize(j['hostId'] as String?);
      final key = j['hostKey'] as String?;
      if (id == null || key == null || !DeviceIds.matches(id, key)) return;
      final c = _find(id) ?? Computer(id: id, name: (j['name'] as String?) ?? 'Computer', added: DateTime.now());
      if (!computers.contains(c)) computers.insert(0, c);
      final here = base.hasPort ? '${base.host}:${base.port}' : base.host;
      c.addresses = [here, ...c.addresses.where((a) => a != here)].take(5).toList();
      if ((j['name'] as String?)?.isNotEmpty ?? false) c.name = j['name'] as String;
      await storage.saveComputers(computers);
    } on Object {
      // not served by a host (e.g. development server)
    }
  }

  // ------------------------------------------------------------------ availability

  Availability availabilityOf(Computer c) {
    if (discovery.hostsById.containsKey(c.id) || _lanProbe[c.id] == true) return Availability.lan;
    if (_serverPresence[c.id] == true) return Availability.internet;
    if (_serverPresence.containsKey(c.id) || _lanProbe.containsKey(c.id)) return Availability.offline;
    return _availability[c.id] ?? Availability.unknown;
  }

  /// Discovered hosts that are not saved yet.
  List<DiscoveredHost> get newDiscoveredHosts =>
      discovery.hostsById.values.where((h) => !computers.any((c) => c.id == h.id)).toList();

  void startMonitoring() {
    discovery.start();
    _presenceTimer ??= Timer.periodic(const Duration(seconds: 20), (_) => refreshPresence());
    refreshPresence();
  }

  void stopMonitoring() {
    _presenceTimer?.cancel();
    _presenceTimer = null;
    discovery.stop();
  }

  Future<void> refresh() async {
    await discovery.refresh();
    await refreshPresence();
  }

  Future<void> refreshPresence() async {
    if (_refreshing || computers.isEmpty) return;
    _refreshing = true;
    try {
      final lanChecks = computers.where((c) => !discovery.hostsById.containsKey(c.id) && c.addresses.isNotEmpty).map((c) async {
        final ep = await ConnectionRouter.findLanEndpoint(c.id, c.addresses, timeout: const Duration(milliseconds: 1200));
        _lanProbe[c.id] = ep != null;
      });
      await Future.wait([...lanChecks, _queryServer()]);
    } finally {
      _refreshing = false;
      notifyListeners();
    }
  }

  Future<void> _queryServer() async {
    final url = settings.signalingUrl.trim();
    if (url.isEmpty) {
      _serverPresence.clear();
      presenceError = null;
      return;
    }
    ServerConnection? conn;
    try {
      conn = await ServerConnection.open(url, identity, accessKey, timeout: const Duration(seconds: 6));
      final online = await conn.queryPresence(computers.map((c) => c.id).toList());
      _serverPresence
        ..clear()
        ..addAll(online);
      presenceError = null;
    } on Object catch (e) {
      presenceError = 'Internet server: $e';
    } finally {
      await conn?.close();
    }
  }

  void _onDiscovery() {
    // Remember fresh LAN addresses of saved computers for next time.
    var changed = false;
    for (final h in discovery.hostsById.values) {
      final c = _find(h.id);
      if (c == null) continue;
      final addrs = [...h.endpoints, ...c.addresses.where((a) => !h.endpoints.contains(a))].take(5).toList();
      if (!listEquals(addrs, c.addresses)) {
        c.addresses = addrs;
        changed = true;
      }
    }
    if (changed) unawaited(storage.saveComputers(computers));
    notifyListeners();
  }

  // ------------------------------------------------------------------ computers

  Computer? _find(String id) {
    for (final c in computers) {
      if (c.id == id) return c;
    }
    return null;
  }

  Computer? find(String id) => _find(id);

  /// Adds (or updates) a computer from a scanned pairing QR code. The key in the
  /// code is pinned, so the first connection is protected against impersonation.
  Future<Computer> addFromPairing(PairingLink link) async {
    final existing = _find(link.id);
    final c = existing ?? Computer(id: link.id, name: link.name, added: DateTime.now());
    c.name = link.name;
    c.hostKey = link.hostKey;
    c.addresses = [...link.addresses, ...c.addresses.where((a) => !link.addresses.contains(a))].take(5).toList();
    if (link.signalingUrl != null) c.signalingUrl = link.signalingUrl;
    if (existing == null) computers.insert(0, c);
    if (settings.signalingUrl.isEmpty && link.signalingUrl != null) {
      settings.signalingUrl = link.signalingUrl!;
      await storage.saveSettings(settings);
    }
    await storage.saveComputers(computers);
    notifyListeners();
    unawaited(refreshPresence());
    return c;
  }

  Future<Computer> addById(String id, String name) async {
    final norm = DeviceIds.normalize(id)!;
    final existing = _find(norm);
    if (existing != null) return existing;
    final c = Computer(id: norm, name: name.trim().isEmpty ? 'Computer ${DeviceIds.format(norm)}' : name.trim(), added: DateTime.now());
    computers.insert(0, c);
    await storage.saveComputers(computers);
    notifyListeners();
    unawaited(refreshPresence());
    return c;
  }

  Future<Computer> addDiscovered(DiscoveredHost h) async {
    final existing = _find(h.id);
    if (existing != null) return existing;
    // The mDNS key is only a hint (anyone on the LAN can announce one); the key is
    // pinned after the first verified connection, which the PC owner must approve.
    final c = Computer(id: h.id, name: h.name, addresses: h.endpoints, added: DateTime.now());
    computers.insert(0, c);
    await storage.saveComputers(computers);
    notifyListeners();
    return c;
  }

  Future<void> rename(Computer c, String name) async {
    if (name.trim().isEmpty) return;
    c.name = name.trim();
    await storage.saveComputers(computers);
    notifyListeners();
  }

  Future<void> remove(Computer c) async {
    computers.removeWhere((x) => x.id == c.id);
    await storage.saveComputers(computers);
    notifyListeners();
  }

  // ------------------------------------------------------------------ sessions

  RemoteSession createSession(Computer computer) {
    const router = ConnectionRouter();
    return RemoteSession(
      computer: computer,
      identity: identity,
      clientName: settings.deviceName,
      relayOnly: settings.relayOnly,
      autoReconnect: settings.autoReconnect,
      preferredQuality: settings.quality,
      openTransport: () => router.open(
        computer: computer,
        discovered: discovery.hostsById[computer.id],
        identity: identity,
        clientName: settings.deviceName,
        serverUrl: settings.signalingUrl,
        accessKey: accessKey,
      ),
      onAuthenticated: (hostKey, hostName, route) async {
        computer.hostKey ??= hostKey; // trust on first verified, PC-approved connection
        if (computer.name.startsWith('Computer ') && hostName.isNotEmpty) computer.name = hostName;
        computer.lastConnected = DateTime.now();
        computers
          ..remove(computer)
          ..insert(0, computer);
        await storage.saveComputers(computers);
        notifyListeners();
      },
    );
  }

  Future<void> recordSession(RemoteSession s) async {
    final since = s.activeSince;
    history.insert(
      0,
      HistoryEntry(
        computerId: s.computer.id,
        computerName: s.computer.name,
        started: since ?? s.started,
        duration: since == null ? Duration.zero : DateTime.now().difference(since),
        route: s.route ?? ConnectionRoute.lan,
        result: since == null ? (s.endReason ?? 'Failed') : 'Connected',
      ),
    );
    if (history.length > 50) history.removeRange(50, history.length);
    await storage.saveHistory(history);
    notifyListeners();
  }

  Future<void> clearHistory() async {
    history.clear();
    await storage.saveHistory(history);
    notifyListeners();
  }

  // ------------------------------------------------------------------ settings

  Future<void> updateSettings(void Function(AppSettings s) change) async {
    change(settings);
    await storage.saveSettings(settings);
    notifyListeners();
  }

  Future<void> setAccessKey(String? key) async {
    accessKey = (key == null || key.isEmpty) ? null : key;
    await storage.writeAccessKey(accessKey);
    notifyListeners();
  }

  Future<void> resetIdentity() async {
    identity = await storage.resetIdentity();
    notifyListeners();
  }

  @override
  void dispose() {
    _presenceTimer?.cancel();
    discovery.removeListener(_onDiscovery);
    discovery.dispose();
    super.dispose();
  }
}
