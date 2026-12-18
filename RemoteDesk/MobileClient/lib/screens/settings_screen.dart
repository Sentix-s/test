import 'package:material_ui/material_ui.dart';

import '../app.dart';
import '../models/app_settings.dart';
import '../protocol/device_ids.dart';
import '../protocol/messages.dart';
import '../theme/app_theme.dart';
import '../widgets/common.dart';

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  late final _state = AppScope.read(context);
  late final _name = TextEditingController(text: _state.settings.deviceName);
  late final _server = TextEditingController(text: _state.settings.signalingUrl);
  late final _key = TextEditingController(text: _state.accessKey ?? '');
  bool _showKey = false;

  @override
  void dispose() {
    _save();
    super.dispose();
  }

  void _save() {
    final url = _server.text.trim();
    _state.updateSettings((s) {
      s.deviceName = _name.text.trim().isEmpty ? 'iPhone' : _name.text.trim();
      s.signalingUrl = url;
    });
    _state.setAccessKey(_key.text.trim());
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final s = state.settings;
    final t = Theme.of(context).textTheme;
    void set(void Function(AppSettings s) f) => state.updateSettings(f);

    return Scaffold(
      appBar: AppBar(title: const Text('Settings')),
      body: ListView(padding: const EdgeInsets.fromLTRB(20, 0, 20, 40), children: [
        const SectionLabel('This device'),
        TextField(controller: _name, decoration: const InputDecoration(labelText: 'Name shown on the PC'), onSubmitted: (_) => _save()),
        const SectionLabel('Pointer'),
        _Card(children: [
          _Row(
            title: 'Default mode',
            trailing: SegmentedButton<InputMode>(
              showSelectedIcon: false,
              segments: [for (final m in InputMode.values) ButtonSegment(value: m, label: Text(m.label))],
              selected: {s.inputMode},
              onSelectionChanged: (v) => set((x) => x.inputMode = v.first),
            ),
          ),
          _SliderRow(title: 'Trackpad speed', value: s.trackpadSensitivity, min: 0.3, max: 3, onChanged: (v) => set((x) => x.trackpadSensitivity = v)),
          _SliderRow(title: 'Scroll speed', value: s.scrollSpeed, min: 0.3, max: 3, onChanged: (v) => set((x) => x.scrollSpeed = v)),
          _Switch(title: 'Natural scrolling', subtitle: 'Content follows your fingers', value: s.naturalScrolling, onChanged: (v) => set((x) => x.naturalScrolling = v)),
          _Switch(title: 'Haptic feedback', value: s.haptics, onChanged: (v) => set((x) => x.haptics = v)),
        ]),
        const SectionLabel('Video'),
        _Card(children: [
          RadioGroup<QualityProfile>(
            groupValue: s.quality,
            onChanged: (v) => set((x) => x.quality = v!),
            child: Column(children: [
              for (final q in QualityProfile.values)
                RadioListTile<QualityProfile>(
                  value: q,
                  title: Text(q.label),
                  subtitle: Text(q.detail, style: t.bodySmall),
                  activeColor: AppColors.accent,
                ),
            ]),
          ),
          _Switch(title: 'Show connection stats', value: s.showStats, onChanged: (v) => set((x) => x.showStats = v)),
          _Switch(title: 'Keep screen awake', value: s.keepScreenOn, onChanged: (v) => set((x) => x.keepScreenOn = v)),
        ]),
        const SectionLabel('Internet connection'),
        Text(
          'To connect when the iPhone is not on the PC\'s Wi-Fi, run the RemoteDesk signaling server on a VPS '
          'and enter its address here and on the PC. No router port forwarding is needed.',
          style: t.bodySmall,
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _server,
          keyboardType: TextInputType.url,
          autocorrect: false,
          decoration: const InputDecoration(labelText: 'Server address', hintText: 'wss://remotedesk.example.com/ws'),
          onSubmitted: (_) => _save(),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _key,
          obscureText: !_showKey,
          autocorrect: false,
          decoration: InputDecoration(
            labelText: 'Server access key (optional)',
            suffixIcon: IconButton(icon: Icon(_showKey ? Icons.visibility_off_rounded : Icons.visibility_rounded), onPressed: () => setState(() => _showKey = !_showKey)),
          ),
          onSubmitted: (_) => _save(),
        ),
        const SizedBox(height: 8),
        _Card(children: [
          _Switch(title: 'Relay only (TURN)', subtitle: 'Hides your IP address from the PC; may add latency', value: s.relayOnly, onChanged: (v) => set((x) => x.relayOnly = v)),
          _Switch(title: 'Reconnect automatically', value: s.autoReconnect, onChanged: (v) => set((x) => x.autoReconnect = v)),
        ]),
        const SectionLabel('Security'),
        _Card(children: [
          ListTile(
            title: const Text('This device\'s ID'),
            subtitle: Text(DeviceIds.format(state.phoneId), style: t.bodySmall),
            trailing: const Icon(Icons.verified_user_rounded, color: AppColors.success),
          ),
          ListTile(
            title: const Text('Reset device identity', style: TextStyle(color: AppColors.danger)),
            subtitle: Text('Every PC will ask to approve this device again.', style: t.bodySmall),
            onTap: () async {
              final ok = await showDialog<bool>(
                context: context,
                builder: (ctx) => AlertDialog(
                  backgroundColor: AppColors.surface,
                  title: const Text('Reset identity?'),
                  content: const Text('A new key is created. Remove the old entry under Devices on each PC.'),
                  actions: [
                    TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
                    TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Reset', style: TextStyle(color: AppColors.danger))),
                  ],
                ),
              );
              if (ok == true) await state.resetIdentity();
            },
          ),
        ]),
        const SizedBox(height: 28),
        Center(child: Text('RemoteDesk 1.0.0', style: t.bodySmall)),
      ]),
    );
  }
}

class _Card extends StatelessWidget {
  const _Card({required this.children});
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Container(
        decoration: BoxDecoration(color: AppColors.surface, borderRadius: BorderRadius.circular(18), border: Border.all(color: AppColors.border)),
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Column(children: children),
      );
}

class _Row extends StatelessWidget {
  const _Row({required this.title, required this.trailing});
  final String title;
  final Widget trailing;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        child: Row(children: [Expanded(child: Text(title)), trailing]),
      );
}

class _Switch extends StatelessWidget {
  const _Switch({required this.title, this.subtitle, required this.value, required this.onChanged});
  final String title;
  final String? subtitle;
  final bool value;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) => SwitchListTile(
        title: Text(title),
        subtitle: subtitle == null ? null : Text(subtitle!, style: Theme.of(context).textTheme.bodySmall),
        value: value,
        onChanged: onChanged,
      );
}

class _SliderRow extends StatelessWidget {
  const _SliderRow({required this.title, required this.value, required this.min, required this.max, required this.onChanged});
  final String title;
  final double value, min, max;
  final ValueChanged<double> onChanged;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 8, 0),
        child: Row(children: [
          SizedBox(width: 120, child: Text(title)),
          Expanded(child: Slider(value: value.clamp(min, max), min: min, max: max, onChanged: onChanged)),
          SizedBox(width: 40, child: Text('${value.toStringAsFixed(1)}×', style: Theme.of(context).textTheme.bodySmall)),
        ]),
      );
}
