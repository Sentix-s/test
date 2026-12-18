import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import '../protocol/messages.dart';
import 'input_controller.dart';

/// Receives raw Bluetooth/USB mouse input from the native GameController bridge
/// (ios/Runner/HardwareMouseBridge.swift) and forwards it as relative motion,
/// buttons and wheel. See that file for the iOS limits.
class HardwareMouse extends ChangeNotifier {
  static const _channel = EventChannel('remotedesk/hardware_mouse');

  StreamSubscription<dynamic>? _sub;
  InputController? controller;
  int connected = 0;
  bool supported = false;
  double _wheelRemainderY = 0;
  double _wheelRemainderX = 0;

  static const _buttons = [MouseButton.left, MouseButton.right, MouseButton.middle, MouseButton.x1, MouseButton.x2];

  void start() {
    if (_sub != null || kIsWeb || defaultTargetPlatform != TargetPlatform.iOS) return;
    _sub = _channel.receiveBroadcastStream().listen(_onEvent, onError: (_) {});
  }

  void stop() {
    _sub?.cancel();
    _sub = null;
  }

  void _onEvent(dynamic e) {
    if (e is! Map) return;
    final c = controller;
    switch (e['t']) {
      case 'state':
        connected = (e['connected'] as num?)?.toInt() ?? 0;
        supported = e['supported'] == true;
        notifyListeners();
      case 'move':
        c?.moveRelativeHostPixels((e['dx'] as num).toDouble(), (e['dy'] as num).toDouble());
      case 'button':
        final i = (e['b'] as num).toInt();
        if (i >= 0 && i < _buttons.length) c?.button(_buttons[i], e['down'] == true);
      case 'scroll':
        // One wheel notch reports ~1.0 on most mice -> 120 Windows units.
        _wheelRemainderY += (e['dy'] as num).toDouble() * 120;
        _wheelRemainderX += (e['dx'] as num).toDouble() * 120;
        final y = _wheelRemainderY.truncate(), x = _wheelRemainderX.truncate();
        _wheelRemainderY -= y;
        _wheelRemainderX -= x;
        if (x != 0 || y != 0) c?.sink(Msg.wheel(x, y));
    }
  }

  @override
  void dispose() {
    stop();
    super.dispose();
  }
}
