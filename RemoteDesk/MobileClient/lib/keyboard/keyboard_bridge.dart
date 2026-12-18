import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../input/hid.dart';
import '../input/input_controller.dart';
import 'text_diff.dart';

/// An invisible text field that receives the iOS on-screen keyboard. Every edit is
/// translated (see [TextDiff]) into Backspace presses and Unicode text for the PC,
/// so any keyboard language, emoji and dictation work. Autocorrect, suggestions and
/// smart punctuation are disabled because they would rewrite text already sent.
class KeyboardBridge extends StatefulWidget {
  const KeyboardBridge({super.key, required this.controller, required this.focusNode, this.visible = false});
  final InputController controller;
  final FocusNode focusNode;

  /// Browser build: a visible typing bar. Safari on iOS only opens the keyboard when the
  /// user taps a real text field, so the bar is shown instead of an invisible field.
  final bool visible;

  @override
  State<KeyboardBridge> createState() => _KeyboardBridgeState();
}

class _KeyboardBridgeState extends State<KeyboardBridge> {
  final _text = TextEditingController(text: TextDiff.sentinel);
  String _last = TextDiff.sentinel;
  bool _resetting = false;
  static final bool _debug = Uri.base.queryParameters['debug'] == 'input';

  @override
  void initState() {
    super.initState();
    _reset();
    _text.addListener(_onChanged);
  }

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  void _reset() {
    _resetting = true;
    _text.value = const TextEditingValue(
      text: TextDiff.sentinel,
      selection: TextSelection.collapsed(offset: TextDiff.sentinel.length),
    );
    _last = TextDiff.sentinel;
    _resetting = false;
  }

  void _onChanged() {
    if (_resetting) return;
    final v = _text.value;
    if (_debug) debugPrint('kb value=${v.text.codeUnits} composing=${v.composing}');
    if (v.text == _last) return;
    // Wait while an input method (e.g. Japanese, Chinese) is composing.
    if (v.composing.isValid && !v.composing.isCollapsed) return;
    final edit = TextDiff.diff(_last, v.text);
    final c = widget.controller;
    for (var i = 0; i < edit.backspaces; i++) {
      c.tap(Hid.backspace);
    }
    final parts = edit.inserted.split('\n');
    for (var i = 0; i < parts.length; i++) {
      if (parts[i].isNotEmpty) c.text(parts[i]);
      if (i < parts.length - 1) c.tap(Hid.enter);
    }
    // Keep the field short; restore the sentinel so Backspace always has something to delete.
    if (v.text.length > 64 || !v.text.startsWith(TextDiff.sentinel) || edit.backspaces > 0) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _reset());
      _last = TextDiff.sentinel;
    } else {
      _last = v.text;
    }
  }

  TextField _field({required bool visible}) => TextField(
        controller: _text,
        focusNode: widget.focusNode,
        autocorrect: false,
        enableSuggestions: false,
        enableIMEPersonalizedLearning: false,
        smartDashesType: SmartDashesType.disabled,
        smartQuotesType: SmartQuotesType.disabled,
        spellCheckConfiguration: const SpellCheckConfiguration.disabled(),
        textCapitalization: TextCapitalization.none,
        keyboardType: TextInputType.multiline,
        keyboardAppearance: Brightness.dark,
        maxLines: visible ? 1 : null,
        showCursor: visible,
        enableInteractiveSelection: false,
        style: visible ? const TextStyle(fontSize: 16, color: Colors.white) : const TextStyle(fontSize: 1, color: Colors.transparent),
        decoration: visible
            ? const InputDecoration(
                isDense: true,
                hintText: 'Tap here and type — it goes to the PC',
                prefixIcon: Icon(Icons.keyboard_rounded, size: 20),
                contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 12),
              )
            : const InputDecoration.collapsed(hintText: ''),
        inputFormatters: [LengthLimitingTextInputFormatter(256)],
      );

  @override
  Widget build(BuildContext context) => widget.visible
      ? _field(visible: true)
      : SizedBox(
          width: 1,
          height: 1,
          // alwaysIncludeSemantics keeps a real input element for screen readers / the browser
          child: Opacity(opacity: 0, alwaysIncludeSemantics: true, child: _field(visible: false)),
        );
}
