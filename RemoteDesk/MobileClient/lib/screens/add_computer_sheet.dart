import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../app.dart';
import '../models/computer.dart';
import '../protocol/device_ids.dart';
import '../services/pairing_link.dart';
import '../theme/app_theme.dart';
import 'qr_scan_screen.dart';

/// Bottom sheet: scan the PC's QR code (recommended: pins the PC's key) or type its 9-digit ID.
Future<Computer?> showAddComputerSheet(BuildContext context) => showModalBottomSheet<Computer>(
      context: context,
      isScrollControlled: true,
      builder: (_) => const _AddComputerSheet(),
    );

class _AddComputerSheet extends StatefulWidget {
  const _AddComputerSheet();

  @override
  State<_AddComputerSheet> createState() => _AddComputerSheetState();
}

class _AddComputerSheetState extends State<_AddComputerSheet> {
  final _id = TextEditingController();
  final _name = TextEditingController();
  String? _error;

  Future<void> _scan() async {
    final text = await Navigator.of(context).push<String>(MaterialPageRoute(builder: (_) => const QrScanScreen()));
    if (text == null || !mounted) return;
    final link = PairingLink.tryParse(text);
    if (link == null) {
      setState(() => _error = 'That QR code is not a RemoteDesk pairing code.');
      return;
    }
    final c = await AppScope.read(context).addFromPairing(link);
    if (mounted) Navigator.of(context).pop(c);
  }

  Future<void> _addById() async {
    final id = DeviceIds.normalize(_id.text);
    if (id == null) {
      setState(() => _error = 'Enter the 9-digit ID shown in RemoteDesk on the PC.');
      return;
    }
    final c = await AppScope.read(context).addById(id, _name.text);
    if (mounted) Navigator.of(context).pop(c);
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 0, 20, MediaQuery.viewInsetsOf(context).bottom + 24),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text('Add a computer', style: t.titleLarge),
        const SizedBox(height: 6),
        Text('Open RemoteDesk on the PC — its ID and QR code are on the Overview page.', style: t.bodySmall),
        const SizedBox(height: 20),
        if (!kIsWeb) ...[
          FilledButton.icon(onPressed: _scan, icon: const Icon(Icons.qr_code_scanner_rounded), label: const Text('Scan QR code')),
          const SizedBox(height: 8),
          Text('Recommended: the code also carries the PC\'s security key.', style: t.bodySmall, textAlign: TextAlign.center),
          const SizedBox(height: 20),
          const Row(children: [
            Expanded(child: Divider()),
            Padding(padding: EdgeInsets.symmetric(horizontal: 12), child: Text('or', style: TextStyle(color: AppColors.muted))),
            Expanded(child: Divider()),
          ]),
          const SizedBox(height: 20),
        ],
        TextField(
          controller: _id,
          keyboardType: TextInputType.number,
          inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9 ]')), LengthLimitingTextInputFormatter(11)],
          style: const TextStyle(fontSize: 20, letterSpacing: 2, fontWeight: FontWeight.w600),
          decoration: const InputDecoration(labelText: 'Computer ID', hintText: '123 456 789'),
          onChanged: (_) => setState(() => _error = null),
        ),
        const SizedBox(height: 12),
        TextField(controller: _name, decoration: const InputDecoration(labelText: 'Name (optional)', hintText: 'Home PC')),
        if (_error != null) ...[
          const SizedBox(height: 10),
          Text(_error!, style: const TextStyle(color: AppColors.danger, fontSize: 13)),
        ],
        const SizedBox(height: 16),
        OutlinedButton(onPressed: _addById, child: const Text('Add by ID')),
      ]),
    );
  }
}
