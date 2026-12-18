import '../protocol/messages.dart';

enum InputMode {
  touch('Touch', 'Tap where you want to click'),
  trackpad('Trackpad', 'Move the pointer like a laptop trackpad');

  const InputMode(this.label, this.detail);
  final String label;
  final String detail;
}

class AppSettings {
  AppSettings({
    this.deviceName = 'iPhone',
    this.inputMode = InputMode.trackpad,
    this.trackpadSensitivity = 1.0,
    this.scrollSpeed = 1.0,
    this.naturalScrolling = true,
    this.quality = QualityProfile.balanced,
    this.showStats = false,
    this.signalingUrl = '',
    this.relayOnly = false,
    this.autoReconnect = true,
    this.keepScreenOn = true,
    this.haptics = true,
  });

  factory AppSettings.fromJson(Map<String, dynamic> j) => AppSettings(
        deviceName: j['deviceName'] as String? ?? 'iPhone',
        inputMode: InputMode.values.firstWhere((m) => m.name == j['inputMode'], orElse: () => InputMode.trackpad),
        trackpadSensitivity: (j['trackpadSensitivity'] as num?)?.toDouble() ?? 1.0,
        scrollSpeed: (j['scrollSpeed'] as num?)?.toDouble() ?? 1.0,
        naturalScrolling: j['naturalScrolling'] as bool? ?? true,
        quality: QualityProfile.parse(j['quality']),
        showStats: j['showStats'] as bool? ?? false,
        signalingUrl: j['signalingUrl'] as String? ?? '',
        relayOnly: j['relayOnly'] as bool? ?? false,
        autoReconnect: j['autoReconnect'] as bool? ?? true,
        keepScreenOn: j['keepScreenOn'] as bool? ?? true,
        haptics: j['haptics'] as bool? ?? true,
      );

  String deviceName;
  InputMode inputMode;
  double trackpadSensitivity;
  double scrollSpeed;
  bool naturalScrolling;
  QualityProfile quality;
  bool showStats;

  /// wss://your-server/ws — the RemoteDesk signaling server used for Internet connections.
  String signalingUrl;
  bool relayOnly;
  bool autoReconnect;
  bool keepScreenOn;
  bool haptics;

  Map<String, dynamic> toJson() => {
        'deviceName': deviceName,
        'inputMode': inputMode.name,
        'trackpadSensitivity': trackpadSensitivity,
        'scrollSpeed': scrollSpeed,
        'naturalScrolling': naturalScrolling,
        'quality': quality.name,
        'showStats': showStats,
        'signalingUrl': signalingUrl,
        'relayOnly': relayOnly,
        'autoReconnect': autoReconnect,
        'keepScreenOn': keepScreenOn,
        'haptics': haptics,
      };
}
