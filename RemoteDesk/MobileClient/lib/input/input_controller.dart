import 'dart:math' as math;

import 'package:flutter/services.dart';

import '../models/app_settings.dart';
import '../protocol/messages.dart';
import 'gesture_interpreter.dart';
import 'hid.dart';
import 'viewport.dart';

/// Where input messages go (the active RemoteSession). Returns false if not delivered.
typedef InputSink = bool Function(Json message);

/// Turns gestures, on-screen buttons and keyboards into protocol messages.
/// Tracks held keys/buttons so everything is released when the session pauses.
class InputController implements GestureActions {
  InputController({required this.sink, required this.viewport, required this.settings, this.hostSize = const Size(1920, 1080)});

  final InputSink sink;
  final DeskViewport viewport;
  AppSettings settings;

  /// Size of the shared host monitor in pixels (from host-info).
  Size hostSize;

  /// Estimated pointer position (normalised), used to follow the cursor when zoomed in.
  Offset cursor = const Offset(0.5, 0.5);

  final Set<int> _heldKeys = {};
  final Set<MouseButton> _heldButtons = {};
  Offset _scrollRemainder = Offset.zero;

  /// Modifiers latched from the special-keys panel (applied to the next key/text).
  final Set<int> latchedModifiers = {};

  // ------------------------------------------------------------------ pointer

  @override
  void pointerTo(Offset viewPosition) {
    cursor = viewport.toNormalized(viewPosition);
    sink(Msg.mouseMove(_round(cursor.dx), _round(cursor.dy)));
  }

  @override
  void pointerBy(Offset viewDelta, Duration elapsed) => moveRelative(viewDelta, elapsed);

  /// Relative motion in view pixels with pointer acceleration and sensitivity.
  void moveRelative(Offset viewDelta, Duration elapsed, {double extraGain = 1}) {
    final fit = viewport.fitRect;
    final base = fit.width > 0 ? hostSize.width / fit.width : 1.0;
    final ms = math.max(elapsed.inMicroseconds / 1000.0, 1.0);
    final speed = viewDelta.distance / ms; // px per ms
    final accel = 1 + ((speed - 0.25) * 1.6).clamp(0.0, 2.4);
    final gain = base * settings.trackpadSensitivity * accel * extraGain;
    final d = viewDelta * gain;
    if (d == Offset.zero) return;
    sink(Msg.mouseRel(_round(d.dx), _round(d.dy)));
    cursor = Offset((cursor.dx + d.dx / hostSize.width).clamp(0.0, 1.0), (cursor.dy + d.dy / hostSize.height).clamp(0.0, 1.0));
    viewport.ensureVisible(cursor);
  }

  /// Raw device deltas (hardware mouse via GameController) in host pixels.
  void moveRelativeHostPixels(double dx, double dy) {
    final d = Offset(dx, dy) * settings.trackpadSensitivity;
    sink(Msg.mouseRel(_round(d.dx), _round(d.dy)));
    cursor = Offset((cursor.dx + d.dx / hostSize.width).clamp(0.0, 1.0), (cursor.dy + d.dy / hostSize.height).clamp(0.0, 1.0));
    viewport.ensureVisible(cursor);
  }

  @override
  void button(MouseButton b, bool down) {
    if (down ? _heldButtons.add(b) : _heldButtons.remove(b)) {
      sink(Msg.mouseButton(b, down));
    }
  }

  @override
  void click(MouseButton b) {
    if (latchedModifiers.isNotEmpty) {
      for (final m in latchedModifiers) {
        sink(Msg.key(m, true));
      }
      sink(Msg.click(b));
      for (final m in latchedModifiers.toList().reversed) {
        sink(Msg.key(m, false));
      }
      latchedModifiers.clear();
      onLatchChanged?.call();
    } else {
      sink(Msg.click(b));
    }
  }

  /// Two-finger scroll: view pixels -> wheel units (120 per notch), with
  /// natural-scrolling preference. Sends whole units and keeps the remainder.
  @override
  void scrollBy(Offset viewDelta) {
    final dir = settings.naturalScrolling ? 1.0 : -1.0;
    final units = _scrollRemainder + viewDelta * (3.0 * settings.scrollSpeed * dir);
    final dx = (units.dx.abs() >= 1 ? units.dx.truncate() : 0);
    final dy = (units.dy.abs() >= 1 ? units.dy.truncate() : 0);
    _scrollRemainder = Offset(units.dx - dx, units.dy - dy);
    // Windows: positive dx scrolls right, positive dy scrolls up.
    if (dx != 0 || dy != 0) sink(Msg.wheel(-dx, dy));
  }

  /// Hardware mouse wheel / trackpad scroll (logical pixels, Flutter convention: positive dy = down).
  void wheelPixels(Offset delta) {
    final units = _scrollRemainder + delta * (-2.0 * settings.scrollSpeed);
    final dx = units.dx.truncate(), dy = units.dy.truncate();
    _scrollRemainder = Offset(units.dx - dx, units.dy - dy);
    if (dx != 0 || dy != 0) sink(Msg.wheel(-dx, dy));
  }

  @override
  void zoomBy(double factor, Offset focal) => viewport.zoomBy(factor, focal);

  @override
  void panBy(Offset viewDelta) => viewport.panBy(viewDelta);

  @override
  void feedback() {
    if (settings.haptics) HapticFeedback.mediumImpact();
  }

  // ------------------------------------------------------------------ keyboard

  void Function()? onLatchChanged;

  void key(int usage, bool down) {
    if (!Hid.isSupported(usage)) return;
    if (down) {
      _heldKeys.add(usage);
    } else if (!_heldKeys.remove(usage)) {
      return; // never sent the press (e.g. pressed before the session started)
    }
    sink(Msg.key(usage, down));
  }

  /// Auto-repeat of a key that is already held.
  void sinkRepeat(int usage) {
    if (_heldKeys.contains(usage)) sink(Msg.key(usage, true));
  }

  /// Press-and-release one key, applying latched modifiers (Ctrl/Alt/Shift/Win from the panel).
  void tap(int usage) {
    final combo = [...latchedModifiers, usage];
    if (combo.length == 1) {
      sink(Msg.key(usage, true));
      sink(Msg.key(usage, false));
    } else {
      sink(Msg.shortcut(combo));
    }
    if (latchedModifiers.isNotEmpty) {
      latchedModifiers.clear();
      onLatchChanged?.call();
    }
  }

  void shortcut(List<int> usages) => sink(Msg.shortcut(usages));

  /// Typed text. With latched modifiers, ASCII letters/digits become shortcuts (Ctrl+C etc.).
  void text(String text) {
    if (text.isEmpty) return;
    if (latchedModifiers.isNotEmpty && text.length == 1) {
      final usage = usageForChar(text);
      if (usage != null) {
        tap(usage);
        return;
      }
    }
    for (var i = 0; i < text.length; i += 512) {
      sink(Msg.text(text.substring(i, math.min(text.length, i + 512))));
    }
  }

  void toggleLatch(int modifier) {
    if (!latchedModifiers.remove(modifier)) latchedModifiers.add(modifier);
    onLatchChanged?.call();
  }

  /// Releases every key/button this phone holds down on the host.
  void releaseAll() {
    _heldKeys.clear();
    _heldButtons.clear();
    latchedModifiers.clear();
    _scrollRemainder = Offset.zero;
    sink(Msg.releaseAll());
    onLatchChanged?.call();
  }

  static int? usageForChar(String c) {
    if (c.length != 1) return null;
    final u = c.toLowerCase().codeUnitAt(0);
    if (u >= 0x61 && u <= 0x7A) return Hid.letter(c);
    if (u >= 0x30 && u <= 0x39) return Hid.digit(u - 0x30);
    return switch (c) {
      ' ' => Hid.space,
      '\n' => Hid.enter,
      '-' => Hid.minus,
      '=' => Hid.equal,
      '[' => Hid.bracketLeft,
      ']' => Hid.bracketRight,
      '\\' => Hid.backslash,
      ';' => Hid.semicolon,
      "'" => Hid.quote,
      '`' => Hid.backquote,
      ',' => Hid.comma,
      '.' => Hid.period,
      '/' => Hid.slash,
      _ => null,
    };
  }

  static double _round(double v) => (v * 10000).roundToDouble() / 10000;
}
