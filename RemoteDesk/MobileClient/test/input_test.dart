import 'dart:ui';

import 'package:fake_async/fake_async.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:remotedesk_mobile/input/gesture_interpreter.dart';
import 'package:remotedesk_mobile/input/hid.dart';
import 'package:remotedesk_mobile/input/input_controller.dart';
import 'package:remotedesk_mobile/input/viewport.dart';
import 'package:remotedesk_mobile/keyboard/text_diff.dart';
import 'package:remotedesk_mobile/models/app_settings.dart';
import 'package:remotedesk_mobile/protocol/messages.dart';

class Recorder implements GestureActions {
  final log = <String>[];
  @override
  void pointerTo(Offset p) => log.add('to(${p.dx.round()},${p.dy.round()})');
  @override
  void pointerBy(Offset d, Duration e) => log.add('by');
  @override
  void button(MouseButton b, bool down) => log.add('${b.name}-${down ? 'down' : 'up'}');
  @override
  void click(MouseButton b) => log.add('click-${b.name}');
  @override
  void scrollBy(Offset d) => log.add('scroll');
  @override
  void zoomBy(double f, Offset focal) => log.add('zoom');
  @override
  void panBy(Offset d) => log.add('pan');
  @override
  void feedback() {}
}

void main() {
  group('trackpad gestures', () {
    test('tap clicks after the double-tap window', () {
      fakeAsync((fa) {
        final r = Recorder();
        final g = GestureInterpreter(r);
        g.down(1, const Offset(100, 100));
        fa.elapse(const Duration(milliseconds: 80));
        g.up(1);
        expect(r.log, isEmpty);
        fa.elapse(const Duration(milliseconds: 300));
        expect(r.log, ['click-left']);
      });
    });

    test('double tap gives two clicks, tap-and-drag holds the button', () {
      fakeAsync((fa) {
        final r = Recorder();
        final g = GestureInterpreter(r);
        g.down(1, const Offset(100, 100));
        g.up(1);
        fa.elapse(const Duration(milliseconds: 100));
        g.down(2, const Offset(100, 100));
        g.up(2);
        expect(r.log, ['click-left', 'click-left']);

        r.log.clear();
        fa.elapse(const Duration(seconds: 1));
        g.down(3, const Offset(100, 100));
        g.up(3);
        fa.elapse(const Duration(milliseconds: 100));
        g.down(4, const Offset(100, 100));
        g.move(4, const Offset(130, 100));
        g.move(4, const Offset(160, 100));
        g.up(4);
        expect(r.log, ['left-down', 'by', 'by', 'left-up']);
      });
    });

    test('move is relative; two-finger tap is a right click; three is middle', () {
      fakeAsync((fa) {
        final r = Recorder();
        final g = GestureInterpreter(r);
        g.down(1, const Offset(10, 10));
        g.move(1, const Offset(40, 10));
        g.move(1, const Offset(50, 12));
        g.up(1);
        fa.elapse(const Duration(seconds: 1));
        expect(r.log, ['by', 'by']);

        r.log.clear();
        g.down(1, const Offset(10, 10));
        g.down(2, const Offset(60, 10));
        g.up(1);
        g.up(2);
        expect(r.log, ['click-right']);

        r.log.clear();
        g.down(1, const Offset(10, 10));
        g.down(2, const Offset(60, 10));
        g.down(3, const Offset(110, 10));
        g.up(1);
        g.up(2);
        g.up(3);
        expect(r.log, ['click-middle']);
      });
    });

    test('two-finger drag scrolls, pinch zooms', () {
      fakeAsync((fa) {
        final r = Recorder();
        final g = GestureInterpreter(r);
        g.down(1, const Offset(100, 100));
        g.down(2, const Offset(160, 100));
        g.move(1, const Offset(100, 130));
        g.move(2, const Offset(160, 130));
        g.up(1);
        g.up(2);
        expect(r.log.toSet(), {'scroll'});

        r.log.clear();
        g.down(1, const Offset(100, 100));
        g.down(2, const Offset(160, 100));
        g.move(2, const Offset(260, 100));
        g.up(1);
        g.up(2);
        expect(r.log, containsAllInOrder(['zoom', 'pan']));
        expect(r.log.contains('click-right'), isFalse);
      });
    });
  });

  group('touch gestures', () {
    test('tap clicks at the finger; drag is a left-button drag; long press right-clicks', () {
      fakeAsync((fa) {
        final r = Recorder();
        final g = GestureInterpreter(r, mode: InputMode.touch);
        g.down(1, const Offset(50, 60));
        g.up(1);
        expect(r.log, ['to(50,60)', 'click-left']);

        r.log.clear();
        g.down(1, const Offset(50, 60));
        g.move(1, const Offset(80, 60));
        g.up(1);
        expect(r.log, ['to(50,60)', 'left-down', 'to(80,60)', 'left-up']);

        r.log.clear();
        g.down(1, const Offset(20, 30));
        fa.elapse(const Duration(milliseconds: 600));
        g.up(1);
        expect(r.log, ['to(20,30)', 'click-right']);
      });
    });
  });

  group('viewport', () {
    test('maps view points to normalised host coordinates with letterboxing and zoom', () {
      final v = DeskViewport()
        ..setView(const Size(400, 400))
        ..setContent(const Size(1920, 1080));
      expect(v.fitRect, const Rect.fromLTWH(0, 87.5, 400, 225));
      expect(v.toNormalized(const Offset(200, 200)), const Offset(0.5, 0.5));
      expect(v.toNormalized(const Offset(0, 0)), const Offset(0, 0)); // clamped
      v.zoomBy(2, const Offset(200, 200));
      expect(v.scale, 2);
      final n = v.toNormalized(const Offset(200, 200));
      expect(n.dx, closeTo(0.5, 1e-9));
      expect(n.dy, closeTo(0.5, 1e-9));
      v.panBy(const Offset(10000, 0)); // clamped to the left edge
      expect(v.displayRect.left, 0);
      v.reset();
      expect(v.isZoomed, isFalse);
    });
  });

  group('input controller', () {
    late List<Json> sent;
    late InputController c;
    setUp(() {
      sent = [];
      c = InputController(
        sink: (m) {
          sent.add(m);
          return true;
        },
        viewport: DeskViewport()
          ..setView(const Size(960, 540))
          ..setContent(const Size(1920, 1080)),
        settings: AppSettings(),
      );
    });

    test('natural two-finger scroll: fingers down = wheel up', () {
      c.scrollBy(const Offset(0, 50));
      expect(sent.single['type'], 'wheel');
      expect(sent.single['dy'], greaterThan(0));
    });

    test('latched Ctrl turns typed c into Ctrl+C', () {
      c.toggleLatch(Hid.controlLeft);
      c.text('c');
      expect(sent.single, {'type': 'shortcut', 'usages': [Hid.controlLeft, Hid.letter('c')]});
      sent.clear();
      c.text('c');
      expect(sent.single, {'type': 'text', 'text': 'c'});
    });

    test('key up is only sent for keys that were pressed', () {
      c.key(Hid.letter('a'), false);
      expect(sent, isEmpty);
      c.key(Hid.letter('a'), true);
      c.key(Hid.letter('a'), false);
      expect(sent.map((m) => m['down']), [true, false]);
    });

    test('relative motion scales to host pixels', () {
      c.moveRelative(const Offset(10, 0), const Duration(milliseconds: 100));
      expect(sent.single['type'], 'mouse-rel');
      expect(sent.single['dx'], closeTo(20, 0.01)); // 1920 host px over 960 view px, slow = no accel
    });
  });

  group('text diff', () {
    test('insert, backspace, emoji', () {
      const s = TextDiff.sentinel;
      expect(TextDiff.diff(s, '${s}a').inserted, 'a');
      expect(TextDiff.diff('${s}ab', '${s}a').backspaces, 1);
      final e = TextDiff.diff(s, s.substring(1));
      expect(e.backspaces, 1);
      expect(e.inserted, '');
      expect(TextDiff.diff(s, '$s😀').inserted, '😀');
      expect(TextDiff.diff('$s😀', s).backspaces, 1); // one Backspace per character
    });
  });

  test('HID helpers', () {
    expect(Hid.letter('a'), 0x00070004);
    expect(Hid.letter('Z'), 0x0007001D);
    expect(Hid.digit(1), 0x0007001E);
    expect(Hid.digit(0), 0x00070027);
    expect(Hid.f(1), 0x0007003A);
    expect(Hid.f(12), 0x00070045);
    expect(Hid.isSupported(Hid.volumeUp), isTrue);
    expect(Hid.isSupported(0x00010001), isFalse);
  });
}
