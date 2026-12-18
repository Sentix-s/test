import 'dart:async';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/gestures.dart';
import 'package:flutter/services.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:material_ui/material_ui.dart';
import 'package:wakelock_plus/wakelock_plus.dart';

import '../app.dart';
import '../input/gesture_interpreter.dart';
import '../input/hardware_keyboard_handler.dart';
import '../input/hardware_mouse.dart';
import '../input/input_controller.dart';
import '../input/viewport.dart';
import '../keyboard/keyboard_bridge.dart';
import '../keyboard/special_keys_panel.dart';
import '../models/app_settings.dart';
import '../models/computer.dart';
import '../networking/remote_session.dart';
import '../protocol/messages.dart';
import '../services/app_state.dart';
import '../theme/app_theme.dart';
import '../widgets/common.dart';
import '../widgets/stats_overlay.dart';

class SessionScreen extends StatefulWidget {
  const SessionScreen({super.key, required this.computer});
  final Computer computer;

  @override
  State<SessionScreen> createState() => _SessionScreenState();
}

class _SessionScreenState extends State<SessionScreen> with WidgetsBindingObserver {
  late final AppState _app = AppScope.read(context);
  late final RemoteSession _session = _app.createSession(widget.computer);
  final DeskViewport _viewport = DeskViewport();
  late final InputController _input = InputController(sink: _session.send, viewport: _viewport, settings: _app.settings);
  late final GestureInterpreter _gestures = GestureInterpreter(_input, mode: _app.settings.inputMode);
  late final HardwareKeyboardHandler _hwKeyboard = HardwareKeyboardHandler(_input);
  final HardwareMouse _hwMouse = HardwareMouse();
  final FocusNode _keyboardFocus = FocusNode();

  late InputMode _mode = _app.settings.inputMode;
  bool _toolbarVisible = true;
  bool _specialKeys = false;
  bool _fullscreen = false;
  late bool _showStats = _app.settings.showStats;
  int _mouseButtons = 0;
  bool _recorded = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _session.addListener(_onSession);
    _viewport.addListener(_redraw);
    _keyboardFocus.addListener(_redraw);
    _hwKeyboard
      ..softKeyboardActive = (() => _keyboardFocus.hasFocus)
      ..attach();
    _hwMouse
      ..controller = _input
      ..start();
    _session.start();
    if (_app.settings.keepScreenOn) WakelockPlus.enable().catchError((_) {});
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _hwKeyboard.detach();
    _hwMouse.dispose();
    _session.removeListener(_onSession);
    _record();
    _session.dispose();
    _viewport.dispose();
    _keyboardFocus.dispose();
    WakelockPlus.disable().catchError((_) {});
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
    super.dispose();
  }

  void _redraw() {
    if (mounted) setState(() {});
  }

  void _onSession() {
    final info = _session.hostInfo?.active;
    if (info != null && info.width > 0) _input.hostSize = Size(info.width.toDouble(), info.height.toDouble());
    if (_session.videoWidth > 0) _viewport.setContent(Size(_session.videoWidth.toDouble(), _session.videoHeight.toDouble()));
    if (_session.phase == SessionPhase.ended) _record();
    _redraw();
  }

  void _record() {
    if (_recorded) return;
    _recorded = true;
    _app.recordSession(_session);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Never leave keys or buttons stuck down on the PC when the app goes to the background.
    if (state == AppLifecycleState.inactive || state == AppLifecycleState.paused) {
      _gestures.reset();
      if (_session.isActive) _input.releaseAll();
    }
  }

  // ------------------------------------------------------------------ actions

  bool _typingBar = false;

  void _toggleKeyboard() {
    if (kIsWeb) {
      setState(() => _typingBar = !_typingBar);
      if (_typingBar) {
        WidgetsBinding.instance.addPostFrameCallback((_) => _keyboardFocus.requestFocus());
      } else {
        _keyboardFocus.unfocus();
      }
      return;
    }
    if (_keyboardFocus.hasFocus) {
      _keyboardFocus.unfocus();
    } else {
      _keyboardFocus.requestFocus();
    }
  }

  void _setMode(InputMode m) {
    _gestures
      ..reset()
      ..mode = m;
    setState(() => _mode = m);
    _toast(m == InputMode.touch ? 'Touch mode: tap where you want to click' : 'Trackpad mode: move the pointer like on a laptop');
  }

  void _toggleFullscreen() {
    setState(() => _fullscreen = !_fullscreen);
    SystemChrome.setEnabledSystemUIMode(_fullscreen ? SystemUiMode.immersiveSticky : SystemUiMode.edgeToEdge);
  }

  Future<void> _disconnect() async {
    await _session.disconnect();
    if (mounted) Navigator.of(context).pop();
  }

  void _toast(String text) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(text), duration: const Duration(milliseconds: 1600)));
  }

  Future<void> _more() async {
    final info = _session.hostInfo;
    await showModalBottomSheet<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) => SafeArea(
          child: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Padding(padding: EdgeInsets.fromLTRB(20, 0, 20, 8), child: Text('Quality', style: TextStyle(fontWeight: FontWeight.w600))),
              RadioGroup<QualityProfile>(
                groupValue: _session.preferredQuality,
                onChanged: (v) {
                  _session.setQuality(v!);
                  _app.updateSettings((s) => s.quality = v);
                  setSheet(() {});
                },
                child: Column(children: [
                  for (final q in QualityProfile.values)
                    RadioListTile<QualityProfile>(
                      value: q,
                      activeColor: AppColors.accent,
                      title: Text(q.label),
                      subtitle: Text(q.detail, style: Theme.of(ctx).textTheme.bodySmall),
                    ),
                ]),
              ),
              if (info != null && info.monitors.length > 1) ...[
                const Padding(padding: EdgeInsets.fromLTRB(20, 12, 20, 8), child: Text('Display', style: TextStyle(fontWeight: FontWeight.w600))),
                for (final m in info.monitors)
                  ListTile(
                    leading: Icon(Icons.monitor_rounded, color: m.index == info.activeMonitor ? AppColors.accent : AppColors.muted),
                    title: Text('${m.name}${m.primary ? ' (main)' : ''}'),
                    subtitle: Text('${m.width}×${m.height}'),
                    onTap: () {
                      _session.send(Msg.setMonitor(m.index));
                      Navigator.pop(ctx);
                    },
                  ),
              ],
              const Divider(),
              SwitchListTile(
                title: const Text('Connection stats'),
                value: _showStats,
                onChanged: (v) {
                  setState(() => _showStats = v);
                  setSheet(() {});
                },
              ),
              ListTile(
                leading: const Icon(Icons.keyboard_hide_rounded),
                title: const Text('Release all keys'),
                subtitle: const Text('If a key or button seems stuck on the PC'),
                onTap: () {
                  _input.releaseAll();
                  Navigator.pop(ctx);
                },
              ),
              ListTile(
                leading: const Icon(Icons.refresh_rounded),
                title: const Text('Refresh picture'),
                onTap: () {
                  _session.send(Msg.requestKeyFrame());
                  Navigator.pop(ctx);
                },
              ),
            ]),
          ),
        ),
      ),
    );
  }

  // ------------------------------------------------------------------ pointer routing

  static final bool _debugInput = Uri.base.queryParameters['debug'] == 'input';

  void _onPointerDown(PointerDownEvent e) {
    if (_debugInput) debugPrint('down ${e.pointer} ${e.kind} ${e.localPosition}');
    if (e.kind == PointerDeviceKind.mouse) {
      _input.pointerTo(e.localPosition);
      _mouseButtonsChanged(e.buttons);
      return;
    }
    _gestures.down(e.pointer, e.localPosition);
  }

  void _onPointerMove(PointerMoveEvent e) {
    if (_debugInput) debugPrint('move ${e.pointer} ${e.kind} ${e.localPosition} n=${_gestures.pointerCount}');
    if (e.kind == PointerDeviceKind.mouse) {
      _input.pointerTo(e.localPosition);
      _mouseButtonsChanged(e.buttons);
      return;
    }
    _gestures.move(e.pointer, e.localPosition);
  }

  void _onPointerUp(PointerUpEvent e) {
    if (e.kind == PointerDeviceKind.mouse) {
      _mouseButtonsChanged(e.buttons);
      return;
    }
    _gestures.up(e.pointer);
  }

  void _onPointerCancel(PointerCancelEvent e) {
    if (e.kind == PointerDeviceKind.mouse) {
      _mouseButtonsChanged(0);
      return;
    }
    _gestures.cancel(e.pointer);
  }

  void _onHover(PointerHoverEvent e) {
    if (e.kind == PointerDeviceKind.mouse) _input.pointerTo(e.localPosition);
  }

  void _onSignal(PointerSignalEvent e) {
    if (e is PointerScrollEvent) _input.wheelPixels(e.scrollDelta);
  }

  /// A mouse used as a pointer (iPad, or a browser on a desktop): map its buttons directly.
  void _mouseButtonsChanged(int buttons) {
    const map = {kPrimaryMouseButton: MouseButton.left, kSecondaryMouseButton: MouseButton.right, kMiddleMouseButton: MouseButton.middle};
    for (final entry in map.entries) {
      final was = _mouseButtons & entry.key != 0, now = buttons & entry.key != 0;
      if (was != now) _input.button(entry.value, now);
    }
    _mouseButtons = buttons;
  }

  // ------------------------------------------------------------------ build

  @override
  Widget build(BuildContext context) {
    final pad = MediaQuery.paddingOf(context);
    final keyboardUp = MediaQuery.viewInsetsOf(context).bottom > 0;
    return Scaffold(
      backgroundColor: Colors.black,
      resizeToAvoidBottomInset: false,
      body: Stack(children: [
        Positioned.fill(
          child: LayoutBuilder(builder: (context, constraints) {
            final size = Size(constraints.maxWidth, constraints.maxHeight - MediaQuery.viewInsetsOf(context).bottom);
            WidgetsBinding.instance.addPostFrameCallback((_) => _viewport.setView(size));
            return Stack(children: [
              Positioned.fromRect(
                rect: _viewport.displayRect,
                child: RTCVideoView(_session.renderer, objectFit: RTCVideoViewObjectFit.RTCVideoViewObjectFitContain, filterQuality: FilterQuality.medium),
              ),
              Positioned.fill(
                child: Listener(
                  behavior: HitTestBehavior.opaque,
                  onPointerDown: _onPointerDown,
                  onPointerMove: _onPointerMove,
                  onPointerUp: _onPointerUp,
                  onPointerCancel: _onPointerCancel,
                  onPointerHover: _onHover,
                  onPointerSignal: _onSignal,
                ),
              ),
            ]);
          }),
        ),
        if (!kIsWeb) Positioned(left: 0, top: 0, child: KeyboardBridge(controller: _input, focusNode: _keyboardFocus)),

        // top: status pill + stats
        if (_toolbarVisible && !_fullscreen)
          Positioned(
            top: pad.top + 8,
            left: 12,
            right: 12,
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              _StatusPill(session: _session),
              const Spacer(),
              if (_showStats && _session.isActive) StatsOverlay(stats: _session.stats),
            ]),
          ),
        if (_fullscreen && _showStats && _session.isActive) Positioned(top: 10, right: 10, child: StatsOverlay(stats: _session.stats)),

        // bottom controls
        Positioned(
          left: 0,
          right: 0,
          bottom: keyboardUp ? MediaQuery.viewInsetsOf(context).bottom + 6 : pad.bottom + 10,
          child: AnimatedSwitcher(
            duration: const Duration(milliseconds: 220),
            transitionBuilder: (child, anim) => FadeTransition(
              opacity: anim,
              child: SlideTransition(position: Tween(begin: const Offset(0, 0.2), end: Offset.zero).animate(anim), child: child),
            ),
            child: _toolbarVisible
                ? Column(key: const ValueKey('bar'), mainAxisSize: MainAxisSize.min, children: [
                    if (_specialKeys)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(10, 0, 10, 8),
                        child: GlassPanel(padding: const EdgeInsets.symmetric(vertical: 4), child: SpecialKeysPanel(controller: _input)),
                      ),
                    if (kIsWeb && _typingBar)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
                        child: GlassPanel(padding: const EdgeInsets.all(4), child: KeyboardBridge(controller: _input, focusNode: _keyboardFocus, visible: true)),
                      ),
                    if (_mode == InputMode.trackpad && !keyboardUp) _MouseButtons(input: _input),
                    _toolbar(),
                  ])
                : Align(
                    key: const ValueKey('handle'),
                    alignment: Alignment.bottomRight,
                    child: Padding(
                      padding: const EdgeInsets.only(right: 12),
                      child: GlassPanel(
                        padding: const EdgeInsets.all(2),
                        child: ToolButton(icon: Icons.expand_less_rounded, tooltip: 'Show controls', onTap: () => setState(() => _toolbarVisible = true)),
                      ),
                    ),
                  ),
          ),
        ),

        // connection overlays
        Positioned.fill(child: _overlay()),
      ]),
    );
  }

  Widget _toolbar() => Center(
        child: GlassPanel(
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              ToolButton(icon: Icons.keyboard_rounded, tooltip: 'Keyboard', active: kIsWeb ? _typingBar : _keyboardFocus.hasFocus, onTap: _toggleKeyboard),
              ToolButton(
                icon: _mode == InputMode.touch ? Icons.touch_app_rounded : Icons.mouse_rounded,
                tooltip: _mode == InputMode.touch ? 'Touch mode' : 'Trackpad mode',
                onTap: () => _setMode(_mode == InputMode.touch ? InputMode.trackpad : InputMode.touch),
              ),
              ToolButton(icon: Icons.ads_click_rounded, tooltip: 'Right click', onTap: () => _input.click(MouseButton.right)),
              ToolButton(icon: Icons.keyboard_command_key_rounded, tooltip: 'Special keys', active: _specialKeys, onTap: () => setState(() => _specialKeys = !_specialKeys)),
              ToolButton(
                icon: _viewport.isZoomed ? Icons.zoom_out_map_rounded : Icons.zoom_in_rounded,
                tooltip: _viewport.isZoomed ? 'Fit screen' : 'Zoom',
                onTap: () => _viewport.isZoomed ? _viewport.reset() : _viewport.zoomBy(2, _viewport.toView(_input.cursor)),
              ),
              ToolButton(icon: _fullscreen ? Icons.fullscreen_exit_rounded : Icons.fullscreen_rounded, tooltip: 'Fullscreen', onTap: _toggleFullscreen),
              ToolButton(icon: Icons.more_horiz_rounded, tooltip: 'More', onTap: _more),
              ToolButton(icon: Icons.expand_more_rounded, tooltip: 'Hide controls', onTap: () => setState(() {
                    _toolbarVisible = false;
                    _specialKeys = false;
                  })),
              const SizedBox(width: 4),
              ToolButton(icon: Icons.power_settings_new_rounded, tooltip: 'Disconnect', color: AppColors.danger, onTap: _disconnect),
            ]),
          ),
        ),
      );

  Widget _overlay() {
    final s = _session;
    Widget? child;
    switch (s.phase) {
      case SessionPhase.connecting:
        child = _Card(
          key: const ValueKey('connecting'),
          icon: const SizedBox(width: 30, height: 30, child: CircularProgressIndicator(strokeWidth: 2.6, color: AppColors.accent)),
          title: widget.computer.name,
          message: s.status,
          actions: [OutlinedButton(onPressed: _disconnect, child: const Text('Cancel'))],
        );
      case SessionPhase.awaitingApproval:
        child = _Card(
          key: const ValueKey('approval'),
          icon: const Icon(Icons.verified_user_rounded, color: AppColors.accent, size: 34),
          title: 'Confirm on the computer',
          message: 'A request appeared on ${widget.computer.name}. Accept it there if it shows the same code:',
          code: s.sas,
          actions: [OutlinedButton(onPressed: _disconnect, child: const Text('Cancel'))],
        );
      case SessionPhase.verifyHost:
        child = _Card(
          key: const ValueKey('verify'),
          icon: const Icon(Icons.gpp_maybe_rounded, color: AppColors.warning, size: 34),
          title: 'First connection to ${s.presentedHostName ?? widget.computer.name}',
          message: 'This computer already trusts this device. Make sure it is yours: in RemoteDesk on the PC, '
              'Devices shows this device. Security code:',
          code: s.sas,
          actions: [
            OutlinedButton(onPressed: s.rejectHost, child: const Text('Cancel')),
            FilledButton(onPressed: s.confirmHost, child: const Text('It\'s my PC')),
          ],
        );
      case SessionPhase.reconnecting:
        child = Align(
          key: const ValueKey('reconnecting'),
          alignment: Alignment.topCenter,
          child: Padding(
            padding: EdgeInsets.only(top: MediaQuery.paddingOf(context).top + 56),
            child: GlassPanel(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: AppColors.warning)),
                const SizedBox(width: 10),
                Flexible(child: Text(s.status, style: const TextStyle(fontSize: 13))),
              ]),
            ),
          ),
        );
      case SessionPhase.ended:
        child = _Card(
          key: const ValueKey('ended'),
          icon: Icon(s.endedWithError ? Icons.error_outline_rounded : Icons.check_circle_outline_rounded,
              color: s.endedWithError ? AppColors.danger : AppColors.muted, size: 34),
          title: s.endedWithError ? 'Could not connect' : 'Session ended',
          message: s.endReason ?? '',
          actions: [
            OutlinedButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Close')),
            FilledButton(onPressed: () {
              _recorded = false;
              s.retry();
            }, child: const Text('Reconnect')),
          ],
        );
      case SessionPhase.active:
        child = null;
    }
    final blocking = child != null && s.phase != SessionPhase.reconnecting;
    return IgnorePointer(
      ignoring: child == null || s.phase == SessionPhase.reconnecting,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 250),
        color: blocking ? Colors.black.withValues(alpha: s.hasVideo ? 0.6 : 1) : Colors.transparent,
        child: AnimatedSwitcher(duration: const Duration(milliseconds: 250), child: child ?? const SizedBox.shrink()),
      ),
    );
  }
}

class _StatusPill extends StatelessWidget {
  const _StatusPill({required this.session});
  final RemoteSession session;

  @override
  Widget build(BuildContext context) {
    final active = session.isActive;
    final rtt = session.stats.rttMs;
    return GlassPanel(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      radius: 20,
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        StatusDot(active ? AppColors.success : AppColors.warning, size: 7),
        const SizedBox(width: 8),
        ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 160),
          child: Text(session.computer.name, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
        ),
        if (active && rtt != null) ...[
          const SizedBox(width: 8),
          Text('${rtt.toStringAsFixed(0)} ms', style: const TextStyle(fontSize: 12, color: AppColors.muted)),
        ],
      ]),
    );
  }
}

/// Trackpad mode: left/right buttons. Hold the left one and move with another finger to drag.
class _MouseButtons extends StatelessWidget {
  const _MouseButtons({required this.input});
  final InputController input;

  @override
  Widget build(BuildContext context) => Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 420),
          child: _buttons(),
        ),
      );

  Widget _buttons() => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
        child: Row(children: [
          Expanded(child: _HoldButton(label: 'Left', onDown: () => input.button(MouseButton.left, true), onUp: () => input.button(MouseButton.left, false))),
          const SizedBox(width: 8),
          Expanded(child: _HoldButton(label: 'Right', onDown: () => input.button(MouseButton.right, true), onUp: () => input.button(MouseButton.right, false))),
        ]),
      );
}

class _HoldButton extends StatefulWidget {
  const _HoldButton({required this.label, required this.onDown, required this.onUp});
  final String label;
  final VoidCallback onDown;
  final VoidCallback onUp;

  @override
  State<_HoldButton> createState() => _HoldButtonState();
}

class _HoldButtonState extends State<_HoldButton> {
  bool _down = false;

  void _set(bool d) {
    if (d == _down) return;
    setState(() => _down = d);
    d ? widget.onDown() : widget.onUp();
    if (d) HapticFeedback.selectionClick();
  }

  @override
  Widget build(BuildContext context) => Listener(
        onPointerDown: (_) => _set(true),
        onPointerUp: (_) => _set(false),
        onPointerCancel: (_) => _set(false),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 90),
          height: 44,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: (_down ? AppColors.accent : AppColors.surface).withValues(alpha: _down ? 0.9 : 0.78),
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: AppColors.border),
          ),
          child: Text(widget.label, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
        ),
      );
}

class _Card extends StatelessWidget {
  const _Card({super.key, required this.icon, required this.title, required this.message, this.code, this.actions = const []});
  final Widget icon;
  final String title;
  final String message;
  final String? code;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Center(
      child: Container(
        margin: const EdgeInsets.all(24),
        constraints: const BoxConstraints(maxWidth: 380),
        padding: const EdgeInsets.fromLTRB(24, 28, 24, 20),
        decoration: BoxDecoration(color: AppColors.surface, borderRadius: BorderRadius.circular(24), border: Border.all(color: AppColors.border)),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          icon,
          const SizedBox(height: 16),
          Text(title, style: t.titleLarge, textAlign: TextAlign.center),
          const SizedBox(height: 8),
          Text(message, style: t.bodySmall?.copyWith(fontSize: 13.5), textAlign: TextAlign.center),
          if (code != null) ...[
            const SizedBox(height: 16),
            Text(
              '${code!.substring(0, 3)} ${code!.substring(3)}',
              style: const TextStyle(fontSize: 34, fontWeight: FontWeight.w700, letterSpacing: 4, color: AppColors.text, fontFeatures: [FontFeature.tabularFigures()]),
            ),
          ],
          if (actions.isNotEmpty) ...[
            const SizedBox(height: 22),
            Row(children: [
              for (var i = 0; i < actions.length; i++) ...[
                if (i > 0) const SizedBox(width: 10),
                Expanded(child: actions[i]),
              ],
            ]),
          ],
        ]),
      ),
    );
  }
}
