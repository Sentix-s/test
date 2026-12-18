/// Result of comparing the hidden text field's value before and after an edit.
class TextEdit {
  const TextEdit(this.backspaces, this.inserted);
  final int backspaces;
  final String inserted;

  bool get isEmpty => backspaces == 0 && inserted.isEmpty;

  @override
  String toString() => 'TextEdit($backspaces, "$inserted")';
}

/// The iOS keyboard is attached to an invisible text field that always contains
/// [sentinel] (so Backspace works on an "empty" field). Each edit is converted
/// into backspaces + inserted text and the field is reset.
abstract final class TextDiff {
  /// Two zero-width spaces: room for a double backspace before the field is empty.
  static const String sentinel = '​​';

  static TextEdit diff(String before, String after) {
    var common = 0;
    final max = before.length < after.length ? before.length : after.length;
    while (common < max && before.codeUnitAt(common) == after.codeUnitAt(common)) {
      common++;
    }
    // don't split a surrogate pair (emoji)
    if (common > 0 && common < before.length && _isLowSurrogate(before.codeUnitAt(common))) common--;
    final inserted = after.substring(common).replaceAll('​', '');
    // One Backspace per deleted character (code point), so an emoji is one press.
    return TextEdit(before.substring(common).runes.length, inserted);
  }

  static bool _isLowSurrogate(int c) => c >= 0xDC00 && c <= 0xDFFF;
}
