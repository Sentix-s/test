import 'dart:async';
import 'dart:math' as math;
import 'dart:ui';

import '../models/app_settings.dart';
import '../protocol/messages.dart';

/// High-level actions produced by [GestureInterpreter]. Positions/deltas are in
/// logical pixels of the session view; [InputController] maps them to the host.
abstract class GestureActions {
  /// Touch mode: put the pointer under the finger.
  void pointerTo(Offset viewPosition);

  /// Trackpad mode: move the pointer by a finger delta that took [elapsed].
  void pointerBy(Offset viewDelta, Duration elapsed);
  void button(MouseButton button, bool down);
  void click(MouseButton button);
  void scrollBy(Offset viewDelta);
  void zoomBy(double factor, Offset focal);
  void panBy(Offset viewDelta);
  void feedback();
}

/// Converts raw multi-touch pointer events into mouse actions for the two pointer
/// modes. Pure Dart (timers only) so the gesture rules are unit tested.
///
/// Touch mode:    tap = left click at finger · long press = right click ·
///                drag = left-button drag · two-finger tap = right click ·
///                two-finger drag = scroll · pinch = zoom the view.
/// Trackpad mode: move = relative pointer · tap = left click · double tap = double click ·
///                tap-and-drag or long press then move = drag · two-finger tap = right click ·
///                three-finger tap = middle click · two-finger drag = scroll · pinch = zoom.
class GestureInterpreter {
  GestureInterpreter(this.actions, {this.mode = InputMode.trackpad});

  final GestureActions actions;
  InputMode mode;

  static const double slop = 9;
  static const Duration tapTimeout = Duration(milliseconds: 260);
  static const Duration longPress = Duration(milliseconds: 480);
  static const Duration doubleTapWindow = Duration(milliseconds: 230);

  final Map<int, Offset> _points = {};
  final Map<int, Offset> _starts = {};
  _Phase _phase = _Phase.idle;
  DateTime _downTime = DateTime.fromMillisecondsSinceEpoch(0);
  DateTime _lastMoveTime = DateTime.fromMillisecondsSinceEpoch(0);
  int _maxPointers = 0;
  Timer? _longPressTimer;
  Timer? _deferredClick;
  bool _tapPending = false; // trackpad: a tap whose click is deferred for double-tap/drag detection
  bool _buttonHeld = false;
  bool _secondTouchOfTap = false;
  double _startSpan = 1;
  double _lastSpan = 1;
  Offset _lastFocal = Offset.zero;
  Offset _startFocal = Offset.zero;
  _Multi _multi = _Multi.undecided;

  int get pointerCount => _points.length;

  void down(int pointer, Offset position, {DateTime? time}) {
    final now = time ?? DateTime.now();
    _points[pointer] = position;
    _starts[pointer] = position;
    _maxPointers = math.max(_maxPointers, _points.length);

    if (_points.length == 1) {
      _downTime = now;
      _lastMoveTime = now;
      _phase = _Phase.single;
      _secondTouchOfTap = _tapPending;
      if (_tapPending) {
        _deferredClick?.cancel();
        _tapPending = false;
      }
      _longPressTimer?.cancel();
      _longPressTimer = Timer(longPress, _onLongPress);
    } else if (_points.length == 2 && (_phase == _Phase.single || _phase == _Phase.longPressed) && !_buttonHeld) {
      _longPressTimer?.cancel();
      _secondTouchOfTap = false;
      _phase = _Phase.multi;
      _multi = _Multi.undecided;
      _startSpan = _lastSpan = _span();
      _lastFocal = _startFocal = _focal();
    }
  }

  void move(int pointer, Offset position, {DateTime? time}) {
    final now = time ?? DateTime.now();
    final previous = _points[pointer];
    if (previous == null) return;
    _points[pointer] = position;
    final delta = position - previous;
    final elapsed = now.difference(_lastMoveTime);
    _lastMoveTime = now;

    switch (_phase) {
      case _Phase.single:
        if ((position - _starts[pointer]!).distance <= slop) return;
        _longPressTimer?.cancel();
        if (mode == InputMode.touch) {
          actions.pointerTo(_starts[pointer]!);
          actions.button(MouseButton.left, true);
          _buttonHeld = true;
          actions.pointerTo(position);
          _phase = _Phase.dragging;
        } else {
          if (_secondTouchOfTap) {
            // tap, then touch again and move: drag
            actions.button(MouseButton.left, true);
            _buttonHeld = true;
            _phase = _Phase.dragging;
          } else {
            _phase = _Phase.moving;
          }
          actions.pointerBy(position - _starts[pointer]!, elapsed);
        }
      case _Phase.moving:
        actions.pointerBy(delta, elapsed);
      case _Phase.dragging:
      case _Phase.longPressed:
        if (mode == InputMode.touch) {
          if (_phase == _Phase.longPressed) return; // right-click already sent
          actions.pointerTo(position);
        } else {
          actions.pointerBy(delta, elapsed);
        }
      case _Phase.multi:
        _onMultiMove();
      case _Phase.idle:
      case _Phase.ignoring:
        break;
    }
  }

  void up(int pointer, {DateTime? time}) {
    final now = time ?? DateTime.now();
    final lastPosition = _points.remove(pointer);
    if (lastPosition == null) return;
    _lastSinglePosition = lastPosition;
    _starts.remove(pointer);
    if (_points.isNotEmpty) {
      if (_phase == _Phase.multi && _multi != _Multi.undecided) {
        // Lifting one finger of a pinch/scroll: wait for the rest without acting.
        _phase = _Phase.ignoring;
      }
      return;
    }

    _longPressTimer?.cancel();
    final quick = now.difference(_downTime) <= tapTimeout;
    switch (_phase) {
      case _Phase.single:
        if (quick) _onTap();
      case _Phase.dragging:
      case _Phase.longPressed:
        if (_buttonHeld) {
          actions.button(MouseButton.left, false);
          _buttonHeld = false;
        }
      case _Phase.multi:
        if (_multi == _Multi.undecided && quick) {
          if (_maxPointers >= 3) {
            actions.click(MouseButton.middle);
          } else {
            actions.click(MouseButton.right);
          }
          actions.feedback();
        }
      default:
        break;
    }
    _phase = _Phase.idle;
    _maxPointers = 0;
  }

  void cancel(int pointer) {
    _points.remove(pointer);
    _starts.remove(pointer);
    if (_points.isEmpty) {
      _longPressTimer?.cancel();
      if (_buttonHeld) {
        actions.button(MouseButton.left, false);
        _buttonHeld = false;
      }
      _phase = _Phase.idle;
      _maxPointers = 0;
    }
  }

  /// Releases anything held (app backgrounded, mode switch).
  void reset() {
    _longPressTimer?.cancel();
    _deferredClick?.cancel();
    if (_tapPending) actions.click(MouseButton.left);
    _tapPending = false;
    if (_buttonHeld) actions.button(MouseButton.left, false);
    _buttonHeld = false;
    _points.clear();
    _starts.clear();
    _phase = _Phase.idle;
    _maxPointers = 0;
  }

  void _onTap() {
    if (mode == InputMode.touch) {
      final p = _lastUpPosition;
      if (p != null) actions.pointerTo(p);
      actions.click(MouseButton.left);
      return;
    }
    if (_secondTouchOfTap) {
      // second tap of a double tap: both clicks now
      actions.click(MouseButton.left);
      actions.click(MouseButton.left);
      _secondTouchOfTap = false;
      return;
    }
    _tapPending = true;
    _deferredClick = Timer(doubleTapWindow, () {
      if (_tapPending) {
        _tapPending = false;
        actions.click(MouseButton.left);
      }
    });
  }

  Offset? get _lastUpPosition => _lastSinglePosition;
  Offset? _lastSinglePosition;

  void _onLongPress() {
    if (_phase != _Phase.single || _points.length != 1) return;
    final p = _points.values.first;
    actions.feedback();
    if (mode == InputMode.touch) {
      actions.pointerTo(p);
      actions.click(MouseButton.right);
    } else {
      actions.button(MouseButton.left, true);
      _buttonHeld = true;
    }
    _phase = _Phase.longPressed;
  }

  void _onMultiMove() {
    if (_points.length < 2) return;
    final span = _span();
    final focal = _focal();
    final focalDelta = focal - _lastFocal;
    if (_multi == _Multi.undecided) {
      // Fingers report one at a time, so decide only after clear movement, then
      // compare how much the distance between them changed with how far they travelled.
      final spanChange = (span - _startSpan).abs();
      final travel = (focal - _startFocal).distance;
      if (spanChange < slop * 2 && travel < slop * 2) return;
      _multi = spanChange > travel ? _Multi.pinch : _Multi.scroll;
      _lastFocal = focal;
      if (_multi == _Multi.scroll) {
        actions.scrollBy(focal - _startFocal);
        _lastSpan = span;
        return;
      }
    }
    if (_multi == _Multi.pinch) {
      actions.zoomBy(span / math.max(_lastSpan, 1), focal);
      actions.panBy(focalDelta);
    } else {
      actions.scrollBy(focalDelta);
    }
    _lastSpan = span;
    _lastFocal = focal;
  }

  double _span() {
    final pts = _points.values.toList();
    if (pts.length < 2) return 1;
    return (pts[0] - pts[1]).distance;
  }

  Offset _focal() {
    var sum = Offset.zero;
    for (final p in _points.values) {
      sum += p;
    }
    return sum / _points.length.toDouble();
  }
}

enum _Phase { idle, single, moving, dragging, longPressed, multi, ignoring }

enum _Multi { undecided, pinch, scroll }
