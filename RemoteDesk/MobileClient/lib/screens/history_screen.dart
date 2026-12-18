import 'package:material_ui/material_ui.dart';

import '../app.dart';
import '../models/computer.dart';
import '../theme/app_theme.dart';
import '../widgets/common.dart';

class HistoryScreen extends StatelessWidget {
  const HistoryScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Connection history'), actions: [
        if (state.history.isNotEmpty) TextButton(onPressed: state.clearHistory, child: const Text('Clear')),
      ]),
      body: state.history.isEmpty
          ? const Padding(
              padding: EdgeInsets.all(20),
              child: EmptyState(icon: Icons.history_rounded, title: 'No sessions yet', message: 'Your connections will appear here.'),
            )
          : ListView(padding: const EdgeInsets.all(20), children: [for (final h in state.history) HistoryTile(entry: h)]),
    );
  }
}

class HistoryTile extends StatelessWidget {
  const HistoryTile({super.key, required this.entry});
  final HistoryEntry entry;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final ok = entry.result == 'Connected';
    final d = entry.duration;
    final dur = d.inHours > 0 ? '${d.inHours} h ${d.inMinutes % 60} min' : (d.inMinutes > 0 ? '${d.inMinutes} min' : '${d.inSeconds} s');
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Row(children: [
        Container(
          width: 38,
          height: 38,
          decoration: BoxDecoration(color: AppColors.surface2, borderRadius: BorderRadius.circular(12)),
          child: Icon(entry.route == ConnectionRoute.lan ? Icons.wifi_rounded : Icons.public_rounded, size: 19, color: ok ? AppColors.accent : AppColors.muted),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(entry.computerName, style: t.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
            Text(ok ? '${_when(entry.started)} · $dur' : '${_when(entry.started)} · ${entry.result}',
                style: t.bodySmall, maxLines: 1, overflow: TextOverflow.ellipsis),
          ]),
        ),
      ]),
    );
  }

  static String _when(DateTime t) {
    final now = DateTime.now();
    final hm = '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';
    if (now.year == t.year && now.month == t.month && now.day == t.day) return 'Today $hm';
    return '${t.day.toString().padLeft(2, '0')}.${t.month.toString().padLeft(2, '0')} $hm';
  }
}
