import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/app_settings.dart';
import '../models/computer.dart';
import '../protocol/base64url.dart';
import '../security/client_identity.dart';

/// Small key/value store for secrets.
abstract class SecretStore {
  Future<String?> read(String key);
  Future<void> write(String key, String value);
  Future<void> delete(String key);
}

/// iOS Keychain (first unlock, this device only, never synced to iCloud).
class KeychainSecretStore implements SecretStore {
  static const _s = FlutterSecureStorage(
    iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock_this_device, synchronizable: false),
  );
  @override
  Future<String?> read(String key) => _s.read(key: key);
  @override
  Future<void> write(String key, String value) => _s.write(key: key, value: value);
  @override
  Future<void> delete(String key) => _s.delete(key: key);
}

/// Browser build: the page is served over plain HTTP on the LAN, where Web Crypto
/// (needed by flutter_secure_storage on the web) is unavailable, so the key lives in
/// the browser's site storage. Only this site (the PC) can read it; a stolen key is
/// worthless without the PC also trusting this browser, and it can be revoked there.
class BrowserSecretStore implements SecretStore {
  BrowserSecretStore(this._prefs);
  final SharedPreferencesAsync _prefs;
  @override
  Future<String?> read(String key) => _prefs.getString('secret.$key');
  @override
  Future<void> write(String key, String value) => _prefs.setString('secret.$key', value);
  @override
  Future<void> delete(String key) => _prefs.remove('secret.$key');
}

/// Persistence. Secrets (the identity seed and the server access key) go to the
/// iOS Keychain, readable only after the first unlock and never synced to iCloud
/// or migrated to another device; everything else goes to NSUserDefaults.
class Storage {
  Storage(this._prefs, this._secure);

  static const _seedKey = 'identity.seed.v1';
  static const _accessKeyKey = 'signaling.accessKey.v1';
  static const _computersKey = 'computers.v1';
  static const _historyKey = 'history.v1';
  static const _settingsKey = 'settings.v1';
  static const _maxHistory = 50;

  final SharedPreferencesAsync _prefs;
  final SecretStore _secure;

  static Storage create() {
    final prefs = SharedPreferencesAsync();
    return Storage(prefs, kIsWeb ? BrowserSecretStore(prefs) : KeychainSecretStore());
  }

  Future<ClientIdentity> loadOrCreateIdentity() async {
    final stored = await _secure.read(_seedKey);
    if (stored != null) {
      try {
        return await ClientIdentity.fromSeed(Base64Url.decode(stored));
      } on Object {
        // Corrupt entry: fall through and create a new identity (paired PCs will ask again).
      }
    }
    final (identity, seed) = await ClientIdentity.generate();
    await _secure.write(_seedKey, Base64Url.encode(seed));
    _wipe(seed);
    return identity;
  }

  /// Creates a fresh identity: every PC will treat the phone as a new device.
  Future<ClientIdentity> resetIdentity() async {
    await _secure.delete(_seedKey);
    return loadOrCreateIdentity();
  }

  Future<String?> readAccessKey() => _secure.read(_accessKeyKey);

  Future<void> writeAccessKey(String? value) async {
    if (value == null || value.isEmpty) {
      await _secure.delete(_accessKeyKey);
    } else {
      await _secure.write(_accessKeyKey, value);
    }
  }

  Future<List<Computer>> loadComputers() async {
    final raw = await _prefs.getString(_computersKey);
    if (raw == null) return [];
    try {
      return (jsonDecode(raw) as List).whereType<Map>().map((m) => Computer.fromJson(m.cast<String, dynamic>())).toList();
    } on Object {
      return [];
    }
  }

  Future<void> saveComputers(List<Computer> computers) =>
      _prefs.setString(_computersKey, jsonEncode(computers.map((c) => c.toJson()).toList()));

  Future<List<HistoryEntry>> loadHistory() async {
    final raw = await _prefs.getString(_historyKey);
    if (raw == null) return [];
    try {
      return (jsonDecode(raw) as List).whereType<Map>().map((m) => HistoryEntry.fromJson(m.cast<String, dynamic>())).toList();
    } on Object {
      return [];
    }
  }

  Future<void> saveHistory(List<HistoryEntry> history) => _prefs.setString(
      _historyKey, jsonEncode(history.take(_maxHistory).map((h) => h.toJson()).toList()));

  Future<AppSettings> loadSettings() async {
    final raw = await _prefs.getString(_settingsKey);
    if (raw == null) return AppSettings();
    try {
      return AppSettings.fromJson((jsonDecode(raw) as Map).cast<String, dynamic>());
    } on Object {
      return AppSettings();
    }
  }

  Future<void> saveSettings(AppSettings s) => _prefs.setString(_settingsKey, jsonEncode(s.toJson()));

  static void _wipe(Uint8List bytes) => bytes.fillRange(0, bytes.length, 0);
}
