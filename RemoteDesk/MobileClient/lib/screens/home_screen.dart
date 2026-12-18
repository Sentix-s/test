import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';

import '../app.dart';
import '../models/computer.dart';
import '../protocol/device_ids.dart';
import '../services/app_state.dart';
import '../services/discovery_service.dart';
import '../theme/app_theme.dart';
import '../widgets/common.dart';
import 'add_computer_sheet.dart';
import 'history_screen.dart';
import 'session_screen.dart';
import 'settings_screen.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> with WidgetsBindingObserver {
  late final AppState _state = AppScope.read(context);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _state.startMonitoring();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _state.stopMonitoring();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (s == AppLifecycleState.resumed) _state.refresh();
  }

  Future<void> _connect(Computer c) async {
    _state.stopMonitoring();
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SessionScreen(computer: c), fullscreenDialog: true));
    if (mounted) _state.startMonitoring();
  }

  Future<void> _connectDiscovered(DiscoveredHost h) async => _connect(await _state.addDiscovered(h));

  Future<void> _add() async {
    final c = await showAddComputerSheet(context);
    if (c != null && mounted) _connect(c);
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final t = Theme.of(context).textTheme;
    final discovered = state.newDiscoveredHosts;
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: RefreshIndicator(
          color: AppColors.accent,
          backgroundColor: AppColors.surface2,
          onRefresh: state.refresh,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 40),
            physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
            children: [
              Row(children: [
                const AppLogo(size: 42),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('RemoteDesk', style: t.titleLarge),
                    Text('Your PC, in your pocket', style: t.bodySmall),
                  ]),
                ),
                IconButton(
                  tooltip: 'Settings',
                  icon: const Icon(Icons.tune_rounded),
                  onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const SettingsScreen())),
                ),
              ]),
              SectionLabel('Computers', trailing: _AddChip(onTap: _add)),
              if (state.computers.isEmpty && discovered.isEmpty)
                EmptyState(
                  icon: Icons.desktop_windows_rounded,
                  title: 'No computers yet',
                  message: kIsWeb
                      ? 'Open this page from the QR code in RemoteDesk on your PC.'
                      : 'Install RemoteDesk Host on your Windows PC, then scan its QR code or enter its ID.',
                  action: FilledButton.icon(onPressed: _add, icon: const Icon(Icons.add_rounded), label: const Text('Add computer')),
                ),
              for (final c in state.computers) ...[
                _ComputerCard(
                  computer: c,
                  availability: state.availabilityOf(c),
                  onConnect: () => _connect(c),
                  onMenu: () => _computerMenu(c),
                ),
                const SizedBox(height: 12),
              ],
              if (discovered.isNotEmpty) ...[
                const SectionLabel('Found on this Wi-Fi'),
                for (final h in discovered) ...[
                  _DiscoveredCard(host: h, onConnect: () => _connectDiscovered(h)),
                  const SizedBox(height: 12),
                ],
              ],
              if (state.presenceError != null)
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Text(state.presenceError!, style: t.bodySmall?.copyWith(color: AppColors.warning)),
                ),
              if (state.history.isNotEmpty) ...[
                SectionLabel(
                  'Recent',
                  trailing: TextButton(
                    onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const HistoryScreen())),
                    child: const Text('See all'),
                  ),
                ),
                for (final h in state.history.take(3)) HistoryTile(entry: h),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _computerMenu(Computer c) async {
    final action = await showModalBottomSheet<String>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(title: Text(c.name, style: Theme.of(ctx).textTheme.titleMedium), subtitle: Text('ID ${c.formattedId}')),
          ListTile(leading: const Icon(Icons.edit_rounded), title: const Text('Rename'), onTap: () => Navigator.pop(ctx, 'rename')),
          ListTile(
            leading: const Icon(Icons.delete_outline_rounded, color: AppColors.danger),
            title: const Text('Remove', style: TextStyle(color: AppColors.danger)),
            onTap: () => Navigator.pop(ctx, 'remove'),
          ),
          const SizedBox(height: 8),
        ]),
      ),
    );
    if (!mounted) return;
    if (action == 'remove') {
      await _state.remove(c);
    } else if (action == 'rename') {
      final ctrl = TextEditingController(text: c.name);
      final name = await showDialog<String>(
        context: context,
        builder: (ctx) => AlertDialog(
          backgroundColor: AppColors.surface,
          title: const Text('Rename computer'),
          content: TextField(controller: ctrl, autofocus: true),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            TextButton(onPressed: () => Navigator.pop(ctx, ctrl.text), child: const Text('Save')),
          ],
        ),
      );
      if (name != null) await _state.rename(c, name);
    }
  }
}

class _AddChip extends StatelessWidget {
  const _AddChip({required this.onTap});
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => InkWell(
        borderRadius: BorderRadius.circular(20),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
          decoration: BoxDecoration(color: AppColors.surface2, borderRadius: BorderRadius.circular(20), border: Border.all(color: AppColors.border)),
          child: const Row(mainAxisSize: MainAxisSize.min, children: [
            Icon(Icons.add_rounded, size: 16, color: AppColors.accent),
            SizedBox(width: 4),
            Text('Add', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: AppColors.text)),
          ]),
        ),
      );
}

class _ComputerCard extends StatelessWidget {
  const _ComputerCard({required this.computer, required this.availability, required this.onConnect, required this.onMenu});
  final Computer computer;
  final Availability availability;
  final VoidCallback onConnect;
  final VoidCallback onMenu;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final style = availabilityStyle(availability);
    final online = availability == Availability.lan || availability == Availability.internet;
    return Material(
      color: AppColors.surface,
      borderRadius: BorderRadius.circular(20),
      child: InkWell(
        borderRadius: BorderRadius.circular(20),
        onTap: onConnect,
        onLongPress: onMenu,
        child: Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(borderRadius: BorderRadius.circular(20), border: Border.all(color: AppColors.border)),
          child: Row(children: [
            Container(
              width: 52,
              height: 52,
              decoration: BoxDecoration(
                gradient: online ? AppColors.accentGradient : null,
                color: online ? null : AppColors.surface3,
                borderRadius: BorderRadius.circular(15),
              ),
              child: const Icon(Icons.desktop_windows_rounded, color: Colors.white, size: 26),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(computer.name, style: t.titleMedium, maxLines: 1, overflow: TextOverflow.ellipsis),
                const SizedBox(height: 3),
                Text(computer.formattedId, style: t.bodySmall?.copyWith(fontFeatures: const [FontFeature.tabularFigures()])),
                const SizedBox(height: 6),
                Row(children: [
                  StatusDot(style.color, size: 7, glow: online),
                  const SizedBox(width: 6),
                  Text(style.label, style: t.bodySmall?.copyWith(color: online ? AppColors.text : AppColors.muted)),
                ]),
              ]),
            ),
            IconButton(onPressed: onMenu, icon: const Icon(Icons.more_horiz_rounded, color: AppColors.muted)),
            FilledButton(
              onPressed: onConnect,
              style: FilledButton.styleFrom(minimumSize: const Size(0, 40), padding: const EdgeInsets.symmetric(horizontal: 16)),
              child: const Text('Connect'),
            ),
          ]),
        ),
      ),
    );
  }
}

class _DiscoveredCard extends StatelessWidget {
  const _DiscoveredCard({required this.host, required this.onConnect});
  final DiscoveredHost host;
  final VoidCallback onConnect;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: AppColors.surface, borderRadius: BorderRadius.circular(18), border: Border.all(color: AppColors.border)),
      child: Row(children: [
        const Icon(Icons.wifi_rounded, color: AppColors.success),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(host.name, style: t.titleMedium),
            Text('ID ${DeviceIds.format(host.id)}', style: t.bodySmall),
          ]),
        ),
        OutlinedButton(onPressed: onConnect, style: OutlinedButton.styleFrom(minimumSize: const Size(0, 38)), child: const Text('Connect')),
      ]),
    );
  }
}
