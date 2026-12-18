import 'package:material_ui/material_ui.dart';

import '../networking/session_stats.dart';
import '../theme/app_theme.dart';
import 'common.dart';

class StatsOverlay extends StatelessWidget {
  const StatsOverlay({super.key, required this.stats});
  final SessionStats stats;

  @override
  Widget build(BuildContext context) {
    final rows = <(String, String)>[
      ('FPS', stats.fps.toStringAsFixed(0)),
      ('Latency', stats.rttMs == null ? '—' : '${stats.rttMs!.toStringAsFixed(0)} ms'),
      ('Bitrate', stats.bitrateKbps >= 1000 ? '${(stats.bitrateKbps / 1000).toStringAsFixed(1)} Mbps' : '${stats.bitrateKbps} kbps'),
      ('Loss', '${stats.lossPercent.toStringAsFixed(1)} %'),
      ('Link', stats.connectionType),
      ('Video', stats.width > 0 ? '${stats.width}×${stats.height}' : '—'),
      if (stats.encoder.isNotEmpty) ('Encoder', stats.encoder),
    ];
    return IgnorePointer(
      child: GlassPanel(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        radius: 14,
        child: DefaultTextStyle(
          style: const TextStyle(fontSize: 11.5, color: AppColors.text, fontFeatures: [FontFeature.tabularFigures()]),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            for (final (k, v) in rows)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 1),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  SizedBox(width: 58, child: Text(k, style: const TextStyle(color: AppColors.muted))),
                  Text(v),
                ]),
              ),
          ]),
        ),
      ),
    );
  }
}
