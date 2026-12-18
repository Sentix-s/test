import 'package:material_ui/material_ui.dart';

import '../input/hid.dart';
import '../input/input_controller.dart';
import '../theme/app_theme.dart';

/// Keys the iOS keyboard does not have: modifiers (tap to latch for the next key,
/// text or click), Esc/Tab/arrows/F-keys, common Windows shortcuts and media keys.
class SpecialKeysPanel extends StatefulWidget {
  const SpecialKeysPanel({super.key, required this.controller});
  final InputController controller;

  @override
  State<SpecialKeysPanel> createState() => _SpecialKeysPanelState();
}

class _SpecialKeysPanelState extends State<SpecialKeysPanel> {
  InputController get c => widget.controller;

  @override
  void initState() {
    super.initState();
    c.onLatchChanged = () {
      if (mounted) setState(() {});
    };
  }

  @override
  void dispose() {
    c.onLatchChanged = null;
    super.dispose();
  }

  Widget _mod(String label, int usage) => _Key(label: label, active: c.latchedModifiers.contains(usage), onTap: () => setState(() => c.toggleLatch(usage)));
  Widget _key(String label, int usage, {IconData? icon}) => _Key(label: label, icon: icon, onTap: () => c.tap(usage));
  Widget _combo(String label, List<int> usages) => _Key(label: label, wide: true, onTap: () => c.shortcut(usages));

  @override
  Widget build(BuildContext context) {
    const ctrl = Hid.controlLeft, alt = Hid.altLeft, shift = Hid.shiftLeft, win = Hid.metaLeft;
    return Column(mainAxisSize: MainAxisSize.min, children: [
      _row([
        _mod('Ctrl', ctrl),
        _mod('Alt', alt),
        _mod('Shift', shift),
        _mod('Win', win),
        _key('Esc', Hid.escape),
        _key('Tab', Hid.tab),
        _key('Enter', Hid.enter, icon: Icons.keyboard_return_rounded),
        _key('⌫', Hid.backspace, icon: Icons.backspace_outlined),
        _key('Del', Hid.delete),
      ]),
      _row([
        _key('←', Hid.arrowLeft, icon: Icons.arrow_back_rounded),
        _key('↑', Hid.arrowUp, icon: Icons.arrow_upward_rounded),
        _key('↓', Hid.arrowDown, icon: Icons.arrow_downward_rounded),
        _key('→', Hid.arrowRight, icon: Icons.arrow_forward_rounded),
        _key('Home', Hid.home),
        _key('End', Hid.end),
        _key('PgUp', Hid.pageUp),
        _key('PgDn', Hid.pageDown),
        _key('Ins', Hid.insert),
        _key('PrtSc', Hid.printScreen),
        _key('Menu', Hid.contextMenu),
      ]),
      _row([for (var i = 1; i <= 12; i++) _key('F$i', Hid.f(i))]),
      _row([
        _combo('Copy', [ctrl, Hid.letter('c')]),
        _combo('Paste', [ctrl, Hid.letter('v')]),
        _combo('Cut', [ctrl, Hid.letter('x')]),
        _combo('Undo', [ctrl, Hid.letter('z')]),
        _combo('Redo', [ctrl, Hid.letter('y')]),
        _combo('Select all', [ctrl, Hid.letter('a')]),
        _combo('Save', [ctrl, Hid.letter('s')]),
        _combo('Find', [ctrl, Hid.letter('f')]),
        _combo('Alt+Tab', [alt, Hid.tab]),
        _combo('Alt+F4', [alt, Hid.f(4)]),
        _combo('Desktop', [win, Hid.letter('d')]),
        _combo('Explorer', [win, Hid.letter('e')]),
        _combo('Run', [win, Hid.letter('r')]),
        _combo('Task Manager', [ctrl, shift, Hid.escape]),
        _combo('Lock PC', [win, Hid.letter('l')]),
        _Key(label: 'Ctrl+Alt+Del', wide: true, onTap: () => _cadInfo(context)),
      ]),
      _row([
        _key('Vol −', Hid.volumeDown, icon: Icons.volume_down_rounded),
        _key('Vol +', Hid.volumeUp, icon: Icons.volume_up_rounded),
        _key('Mute', Hid.mute, icon: Icons.volume_off_rounded),
        _key('Play', Hid.playPause, icon: Icons.play_arrow_rounded),
        _key('Prev', Hid.previousTrack, icon: Icons.skip_previous_rounded),
        _key('Next', Hid.nextTrack, icon: Icons.skip_next_rounded),
      ]),
    ]);
  }

  Widget _row(List<Widget> children) => SizedBox(
        height: 46,
        child: ListView.separated(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          itemCount: children.length,
          separatorBuilder: (_, _) => const SizedBox(width: 6),
          itemBuilder: (_, i) => children[i],
        ),
      );

  static void _cadInfo(BuildContext context) => showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          backgroundColor: AppColors.surface,
          title: const Text('Ctrl+Alt+Del'),
          content: const Text(
            'Windows reserves Ctrl+Alt+Del (the secure attention sequence) for the physical keyboard, '
            'so no remote app can send it. Use "Task Manager" (Ctrl+Shift+Esc) or "Lock PC" (Win+L) instead.',
          ),
          actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('OK'))],
        ),
      );
}

class _Key extends StatelessWidget {
  const _Key({required this.label, required this.onTap, this.icon, this.active = false, this.wide = false});
  final String label;
  final IconData? icon;
  final VoidCallback onTap;
  final bool active;
  final bool wide;

  @override
  Widget build(BuildContext context) => Material(
        color: active ? AppColors.accent : AppColors.surface3,
        borderRadius: BorderRadius.circular(10),
        child: InkWell(
          borderRadius: BorderRadius.circular(10),
          onTap: onTap,
          child: Container(
            constraints: BoxConstraints(minWidth: wide ? 64 : 44),
            padding: const EdgeInsets.symmetric(horizontal: 10),
            alignment: Alignment.center,
            child: icon != null
                ? Icon(icon, size: 18, color: AppColors.text, semanticLabel: label)
                : Text(label, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: active ? Colors.white : AppColors.text)),
          ),
        ),
      );
}
