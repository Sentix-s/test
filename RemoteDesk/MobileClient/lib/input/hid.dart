/// USB HID usages, encoded as (page << 16) | id — the same encoding the host's
/// HidKeyMap.cs expects and that Flutter's PhysicalKeyboardKey.usbHidUsage produces.
abstract final class Hid {
  static const int _kb = 0x00070000;
  static const int _consumer = 0x000C0000;

  static int letter(String c) => _kb | (0x04 + c.toUpperCase().codeUnitAt(0) - 0x41);
  static int digit(int d) => _kb | (d == 0 ? 0x27 : 0x1D + d);
  static int f(int n) => _kb | (n <= 12 ? 0x39 + n : 0x68 + n - 13);

  static const enter = _kb | 0x28;
  static const escape = _kb | 0x29;
  static const backspace = _kb | 0x2A;
  static const tab = _kb | 0x2B;
  static const space = _kb | 0x2C;
  static const minus = _kb | 0x2D;
  static const equal = _kb | 0x2E;
  static const bracketLeft = _kb | 0x2F;
  static const bracketRight = _kb | 0x30;
  static const backslash = _kb | 0x31;
  static const semicolon = _kb | 0x33;
  static const quote = _kb | 0x34;
  static const backquote = _kb | 0x35;
  static const comma = _kb | 0x36;
  static const period = _kb | 0x37;
  static const slash = _kb | 0x38;
  static const capsLock = _kb | 0x39;
  static const printScreen = _kb | 0x46;
  static const scrollLock = _kb | 0x47;
  static const pause = _kb | 0x48;
  static const insert = _kb | 0x49;
  static const home = _kb | 0x4A;
  static const pageUp = _kb | 0x4B;
  static const delete = _kb | 0x4C;
  static const end = _kb | 0x4D;
  static const pageDown = _kb | 0x4E;
  static const arrowRight = _kb | 0x4F;
  static const arrowLeft = _kb | 0x50;
  static const arrowDown = _kb | 0x51;
  static const arrowUp = _kb | 0x52;
  static const numLock = _kb | 0x53;
  static const contextMenu = _kb | 0x65;
  static const controlLeft = _kb | 0xE0;
  static const shiftLeft = _kb | 0xE1;
  static const altLeft = _kb | 0xE2;
  static const metaLeft = _kb | 0xE3; // Windows key
  static const controlRight = _kb | 0xE4;
  static const shiftRight = _kb | 0xE5;
  static const altRight = _kb | 0xE6;
  static const metaRight = _kb | 0xE7;

  static const mute = _consumer | 0xE2;
  static const volumeUp = _consumer | 0xE9;
  static const volumeDown = _consumer | 0xEA;
  static const playPause = _consumer | 0xCD;
  static const nextTrack = _consumer | 0xB5;
  static const previousTrack = _consumer | 0xB6;

  static bool isModifier(int usage) => usage >= controlLeft && usage <= metaRight;

  /// Keys a hardware/software keyboard produces that the host can inject.
  static bool isSupported(int usage) {
    final page = usage >> 16;
    final id = usage & 0xFFFF;
    if (page == 0x07) return id >= 0x04 && id <= 0xE7;
    if (page == 0x0C) return const {0xE2, 0xE9, 0xEA, 0xCD, 0xB5, 0xB6, 0xB7}.contains(id);
    return false;
  }
}
