import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import 'hid.dart';
import 'input_controller.dart';

/// Forwards a Bluetooth / Smart Keyboard to the PC as physical key presses
/// (USB HID usages straight from iOS's UIKey.keyCode via Flutter), so key-down and
/// key-up, modifiers and combinations (Ctrl+Alt+..., Shift+arrows, F1–F12) behave
/// exactly as on a PC keyboard and the PC's keyboard layout applies.
///
/// iOS limits: the system keeps some shortcuts for itself (e.g. Cmd+Tab, Cmd+Space,
/// Globe/Fn shortcuts, Cmd+H) and never delivers them to apps. The ⌘ key is sent
/// as the Windows key.
class HardwareKeyboardHandler {
  HardwareKeyboardHandler(this.controller);

  final InputController controller;
  bool enabled = true;

  /// True while the on-screen keyboard's text field has focus. In the browser build,
  /// Safari also reports on-screen key taps as key events; printable ones are then left
  /// to the text path so the phone's keyboard language is respected.
  bool Function()? softKeyboardActive;
  bool _attached = false;
  static final bool _debug = Uri.base.queryParameters['debug'] == 'input';

  void attach() {
    if (_attached) return;
    HardwareKeyboard.instance.addHandler(_onKey);
    _attached = true;
  }

  void detach() {
    if (!_attached) return;
    HardwareKeyboard.instance.removeHandler(_onKey);
    _attached = false;
  }

  bool _onKey(KeyEvent event) {
    if (!enabled) return false;
    final usage = event.physicalKey.usbHidUsage;
    if (_debug) debugPrint('key ${event.runtimeType} usage=0x${usage.toRadixString(16)} char=${event.character} soft=${softKeyboardActive?.call()}');
    if (!Hid.isSupported(usage)) return false;
    if (kIsWeb && event is! KeyUpEvent && (softKeyboardActive?.call() ?? false)) {
      final kb = HardwareKeyboard.instance;
      final printable = event.character != null && event.character!.isNotEmpty && event.character!.codeUnitAt(0) >= 0x20;
      if (printable && !kb.isControlPressed && !kb.isAltPressed && !kb.isMetaPressed) return false;
    }
    switch (event) {
      case KeyDownEvent():
        controller.key(usage, true);
      case KeyRepeatEvent():
        // Windows auto-repeat: a repeated key-down without key-up.
        controller.sinkRepeat(usage);
      case KeyUpEvent():
        controller.key(usage, false);
    }
    return true; // handled: keep it away from the on-screen text field
  }
}
