import 'dart:math' as math;
import 'dart:ui';

import 'package:flutter/foundation.dart';

/// Zoom/pan state of the remote desktop inside the session view, and the mapping
/// between view coordinates and normalised host coordinates (0..1).
class DeskViewport extends ChangeNotifier {
  static const double maxScale = 5;

  Size _view = Size.zero;
  Size _content = const Size(16, 9);
  double _scale = 1;
  Offset _translate = Offset.zero;

  double get scale => _scale;
  Size get viewSize => _view;
  bool get isZoomed => _scale > 1.01;

  void setView(Size view) {
    if (view == _view || view.isEmpty) return;
    _view = view;
    _clamp();
    notifyListeners();
  }

  /// Remote video resolution (aspect ratio is what matters).
  void setContent(Size content) {
    if (content.isEmpty || content == _content) return;
    _content = content;
    _clamp();
    notifyListeners();
  }

  /// The video rectangle at scale 1 (contain fit, centred).
  Rect get fitRect {
    if (_view.isEmpty) return Rect.zero;
    final s = math.min(_view.width / _content.width, _view.height / _content.height);
    final w = _content.width * s, h = _content.height * s;
    return Rect.fromLTWH((_view.width - w) / 2, (_view.height - h) / 2, w, h);
  }

  /// Where the video is drawn now.
  Rect get displayRect {
    final f = fitRect;
    return Rect.fromLTWH(f.left * _scale + _translate.dx, f.top * _scale + _translate.dy, f.width * _scale, f.height * _scale);
  }

  /// View point -> normalised host point, clamped to the screen edges.
  Offset toNormalized(Offset viewPoint) {
    final r = displayRect;
    if (r.isEmpty) return const Offset(0.5, 0.5);
    return Offset(((viewPoint.dx - r.left) / r.width).clamp(0.0, 1.0), ((viewPoint.dy - r.top) / r.height).clamp(0.0, 1.0));
  }

  Offset toView(Offset normalized) {
    final r = displayRect;
    return Offset(r.left + normalized.dx * r.width, r.top + normalized.dy * r.height);
  }

  void zoomBy(double factor, Offset focal) {
    final next = (_scale * factor).clamp(1.0, maxScale);
    if (next == _scale) return;
    // keep the content point under the focal point fixed
    _translate = focal - (focal - _translate) * (next / _scale);
    _scale = next;
    _clamp();
    notifyListeners();
  }

  void panBy(Offset delta) {
    if (!isZoomed) return;
    _translate += delta;
    _clamp();
    notifyListeners();
  }

  void reset() {
    _scale = 1;
    _translate = Offset.zero;
    notifyListeners();
  }

  /// Pans so that a normalised host point stays inside the view (trackpad cursor follow).
  void ensureVisible(Offset normalized, {double margin = 48}) {
    if (!isZoomed) return;
    final p = toView(normalized);
    var dx = 0.0, dy = 0.0;
    final m = math.min(margin, _view.shortestSide / 4);
    if (p.dx < m) dx = m - p.dx;
    if (p.dx > _view.width - m) dx = _view.width - m - p.dx;
    if (p.dy < m) dy = m - p.dy;
    if (p.dy > _view.height - m) dy = _view.height - m - p.dy;
    if (dx != 0 || dy != 0) panBy(Offset(dx, dy));
  }

  void _clamp() {
    final f = fitRect;
    double axis(double t, double fitStart, double fitLen, double viewLen) {
      final len = fitLen * _scale;
      if (len <= viewLen) return (viewLen - len) / 2 - fitStart * _scale;
      final start = (fitStart * _scale + t).clamp(viewLen - len, 0.0);
      return start - fitStart * _scale;
    }

    _translate = Offset(axis(_translate.dx, f.left, f.width, _view.width), axis(_translate.dy, f.top, f.height, _view.height));
  }
}
