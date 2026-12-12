namespace RemoteDesk.Host.Core.InputControl;

/// <summary>
/// Maps USB HID usages (as sent by the phone, (page &lt;&lt; 16) | id) to Windows set-1 scan codes.
/// Scan codes are layout independent, so a physical key on the phone's Bluetooth keyboard produces
/// whatever that key produces with the keyboard layout active on the PC.
/// </summary>
public static class HidKeyMap
{
    public const int KeyboardPage = 0x07;
    public const int ConsumerPage = 0x0C;

    private static readonly Dictionary<int, KeyMapping> Map = Build();

    public static bool TryMap(int usage, out KeyMapping mapping)
    {
        // Accept bare keyboard-page ids (0x04) as well as full usages (0x00070004).
        if (usage is > 0 and <= 0xFF) usage |= KeyboardPage << 16;
        return Map.TryGetValue(usage, out mapping);
    }

    public static bool IsModifier(int usage) => (usage & 0xFFFF) is >= 0xE0 and <= 0xE7 && (usage >> 16) is 0 or KeyboardPage;

    private static Dictionary<int, KeyMapping> Build()
    {
        var m = new Dictionary<int, KeyMapping>();
        void K(int id, ushort sc, bool ext = false) => m[(KeyboardPage << 16) | id] = new KeyMapping(sc, ext);
        void Vk(int id, ushort vk, bool ext = false) => m[(KeyboardPage << 16) | id] = new KeyMapping(0, ext, vk);
        void C(int id, ushort sc) => m[(ConsumerPage << 16) | id] = new KeyMapping(sc, true);

        // Letters A..Z
        ushort[] letters = [0x1E, 0x30, 0x2E, 0x20, 0x12, 0x21, 0x22, 0x23, 0x17, 0x24, 0x25, 0x26, 0x32,
                            0x31, 0x18, 0x19, 0x10, 0x13, 0x1F, 0x14, 0x16, 0x2F, 0x11, 0x2D, 0x15, 0x2C];
        for (var i = 0; i < letters.Length; i++) K(0x04 + i, letters[i]);
        // Digits 1..9, 0
        for (var i = 0; i < 9; i++) K(0x1E + i, (ushort)(0x02 + i));
        K(0x27, 0x0B);

        K(0x28, 0x1C); // Enter
        K(0x29, 0x01); // Escape
        K(0x2A, 0x0E); // Backspace
        K(0x2B, 0x0F); // Tab
        K(0x2C, 0x39); // Space
        K(0x2D, 0x0C); // - _
        K(0x2E, 0x0D); // = +
        K(0x2F, 0x1A); // [ {
        K(0x30, 0x1B); // ] }
        K(0x31, 0x2B); // \ |
        K(0x32, 0x2B); // Non-US # ~
        K(0x33, 0x27); // ; :
        K(0x34, 0x28); // ' "
        K(0x35, 0x29); // ` ~
        K(0x36, 0x33); // , <
        K(0x37, 0x34); // . >
        K(0x38, 0x35); // / ?
        K(0x39, 0x3A); // Caps Lock

        for (var i = 0; i < 10; i++) K(0x3A + i, (ushort)(0x3B + i)); // F1..F10
        K(0x44, 0x57); // F11
        K(0x45, 0x58); // F12

        K(0x46, 0x37, true); // Print Screen
        K(0x47, 0x46);       // Scroll Lock
        Vk(0x48, 0x13);      // Pause (its scan sequence E1 1D 45 cannot be sent as one scan code)
        K(0x49, 0x52, true); // Insert
        K(0x4A, 0x47, true); // Home
        K(0x4B, 0x49, true); // Page Up
        K(0x4C, 0x53, true); // Delete
        K(0x4D, 0x4F, true); // End
        K(0x4E, 0x51, true); // Page Down
        K(0x4F, 0x4D, true); // Right
        K(0x50, 0x4B, true); // Left
        K(0x51, 0x50, true); // Down
        K(0x52, 0x48, true); // Up

        Vk(0x53, 0x90, true); // Num Lock
        K(0x54, 0x35, true);  // KP /
        K(0x55, 0x37);        // KP *
        K(0x56, 0x4A);        // KP -
        K(0x57, 0x4E);        // KP +
        K(0x58, 0x1C, true);  // KP Enter
        ushort[] keypad = [0x4F, 0x50, 0x51, 0x4B, 0x4C, 0x4D, 0x47, 0x48, 0x49, 0x52]; // KP1..KP9, KP0
        for (var i = 0; i < keypad.Length; i++) K(0x59 + i, keypad[i]);
        K(0x63, 0x53);        // KP .
        K(0x64, 0x56);        // Non-US \ |
        K(0x65, 0x5D, true);  // Application / Menu
        K(0x67, 0x59);        // KP =

        ushort[] f13 = [0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6A, 0x6B, 0x6C, 0x6D, 0x6E, 0x76]; // F13..F24
        for (var i = 0; i < f13.Length; i++) K(0x68 + i, f13[i]);

        K(0x7F, 0x20, true); // Mute
        K(0x80, 0x30, true); // Volume Up
        K(0x81, 0x2E, true); // Volume Down

        K(0x87, 0x73); // International1 (Ro)
        K(0x88, 0x70); // International2 (Katakana/Hiragana)
        K(0x89, 0x7D); // International3 (Yen)
        K(0x8A, 0x79); // International4 (Henkan)
        K(0x8B, 0x7B); // International5 (Muhenkan)
        K(0x90, 0x72); // LANG1 (Hangul/English)
        K(0x91, 0x71); // LANG2 (Hanja)

        K(0xE0, 0x1D);       // Left Ctrl
        K(0xE1, 0x2A);       // Left Shift
        K(0xE2, 0x38);       // Left Alt
        K(0xE3, 0x5B, true); // Left Win
        K(0xE4, 0x1D, true); // Right Ctrl
        K(0xE5, 0x36);       // Right Shift
        K(0xE6, 0x38, true); // Right Alt (AltGr)
        K(0xE7, 0x5C, true); // Right Win

        // Consumer page (media keys on Bluetooth keyboards)
        C(0xE2, 0x20); // Mute
        C(0xE9, 0x30); // Volume Up
        C(0xEA, 0x2E); // Volume Down
        C(0xCD, 0x22); // Play/Pause
        C(0xB5, 0x19); // Next track
        C(0xB6, 0x10); // Previous track
        C(0xB7, 0x24); // Stop
        return m;
    }
}
