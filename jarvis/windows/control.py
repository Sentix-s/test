"""Windows and keyboard control through the Win32 API (ctypes, no extra packages).

* windows: list visible top-level windows, focus, maximize/minimize/restore/close
* keyboard: key combinations ("ctrl+t", "f", "shift+n") and typing Unicode text via SendInput

Everything goes to the *foreground* window, like a real keyboard, so the
target window is focused first. Windows restricts focus stealing from
background processes; the usual remedy (a synthetic Alt tap before
SetForegroundWindow) is applied.
"""

from __future__ import annotations

import sys
import time
from dataclasses import dataclass

from jarvis.voice.text import normalize

VK_NAMES: dict[str, int] = {
    "ctrl": 0x11, "control": 0x11, "shift": 0x10, "alt": 0x12, "win": 0x5B, "windows": 0x5B,
    "enter": 0x0D, "return": 0x0D, "esc": 0x1B, "escape": 0x1B, "tab": 0x09, "space": 0x20,
    "backspace": 0x08, "delete": 0x2E, "del": 0x2E, "insert": 0x2D, "home": 0x24, "end": 0x23,
    "pageup": 0x21, "pagedown": 0x22, "up": 0x26, "down": 0x28, "left": 0x25, "right": 0x27,
    "capslock": 0x14, "printscreen": 0x2C,
    ".": 0xBE, ",": 0xBC, "-": 0xBD, "=": 0xBB, "/": 0xBF, ";": 0xBA, "'": 0xDE, "[": 0xDB, "]": 0xDD,
    "\\": 0xDC, "`": 0xC0,
    # Russian names people say
    "пробел": 0x20, "ввод": 0x0D, "энтер": 0x0D, "эскейп": 0x1B, "таб": 0x09, "удалить": 0x2E,
    "вверх": 0x26, "вниз": 0x28, "влево": 0x25, "вправо": 0x27, "контрл": 0x11, "шифт": 0x10, "альт": 0x12,
}
VK_NAMES.update({f"f{i}": 0x6F + i for i in range(1, 13)})
EXTENDED = {0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2D, 0x2E, 0x5B}
MODIFIERS = {0x11, 0x10, 0x12, 0x5B}


def parse_combo(combo: str) -> list[int]:
    """'Ctrl + Shift + T' -> [VK_CONTROL, VK_SHIFT, 'T']; raises ValueError for unknown keys."""
    parts = [p.strip().lower() for p in combo.replace(" + ", "+").split("+")]
    if combo.strip().endswith("++"):  # "ctrl++" means ctrl and the plus/equals key
        parts = [p for p in parts if p] + ["="]
    keys: list[int] = []
    for p in parts:
        if not p:
            continue
        if p in VK_NAMES:
            keys.append(VK_NAMES[p])
        elif len(p) == 1 and ("a" <= p <= "z" or "0" <= p <= "9"):
            keys.append(ord(p.upper()))
        else:
            raise ValueError(f"Неизвестная клавиша: {p!r}")
    if not keys:
        raise ValueError("Пустое сочетание клавиш")
    return keys


@dataclass
class WindowInfo:
    hwnd: int
    title: str
    process: str
    pid: int
    minimized: bool
    maximized: bool


def _require_windows() -> None:
    if sys.platform != "win32":
        raise OSError("Управление окнами работает только в Windows")


def list_windows() -> list[WindowInfo]:
    _require_windows()
    import ctypes
    from ctypes import wintypes

    import psutil

    user32 = ctypes.windll.user32
    out: list[WindowInfo] = []

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def cb(hwnd: int, _lp: int) -> bool:
        if not user32.IsWindowVisible(hwnd) or user32.GetWindow(hwnd, 4):  # skip owned (dialogs/tooltips)
            return True
        length = user32.GetWindowTextLengthW(hwnd)
        if length == 0:
            return True
        buf = ctypes.create_unicode_buffer(length + 1)
        user32.GetWindowTextW(hwnd, buf, length + 1)
        pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        try:
            proc = psutil.Process(pid.value).name()
        except psutil.Error:
            proc = ""
        if buf.value in ("Program Manager",) or proc.lower() in ("textinputhost.exe", "applicationframehost.exe"):
            return True
        out.append(WindowInfo(int(hwnd), buf.value, proc, pid.value, bool(user32.IsIconic(hwnd)),
                              bool(user32.IsZoomed(hwnd))))
        return True

    user32.EnumWindows(cb, 0)
    return out


def find_window(query: str) -> WindowInfo | None:
    """By title text ('YouTube', 'Блокнот') or app name ('хром', 'chrome', 'word')."""
    from jarvis.windows.apps import PROCESS_NAMES, canonical

    windows = list_windows()
    if not query.strip():
        return windows[0] if windows else None
    q = normalize(query)
    procs = {p.lower() for p in PROCESS_NAMES.get(canonical(query), [])}
    for w in windows:  # title match first ("YouTube" -> the tab that plays it)
        if q and q in normalize(w.title):
            return w
    for w in windows:
        if w.process.lower() in procs or (q and q.replace(" ", "") in w.process.lower()):
            return w
    return None


def focus(w: WindowInfo) -> bool:
    _require_windows()
    import ctypes

    user32 = ctypes.windll.user32
    if user32.IsIconic(w.hwnd):
        user32.ShowWindow(w.hwnd, 9)  # SW_RESTORE
    if int(user32.GetForegroundWindow()) != w.hwnd:
        # Windows lets the process that sent the last input change the foreground window. A zero-length
        # mouse move gives us that right without side effects (an Alt tap would open the app's menu bar
        # and swallow the next keystroke - seen in CI: "Привет" typed as "ривет").
        user32.mouse_event(0x0001, 0, 0, 0, 0)  # MOUSEEVENTF_MOVE by (0, 0)
        user32.SetForegroundWindow(w.hwnd)
        user32.BringWindowToTop(w.hwnd)
    for _ in range(20):  # wait until the window really has the keyboard
        if int(user32.GetForegroundWindow()) == w.hwnd:
            time.sleep(0.15)
            return True
        time.sleep(0.05)
    return False


def window_action(w: WindowInfo, action: str) -> None:
    _require_windows()
    import ctypes

    user32 = ctypes.windll.user32
    if action == "close":
        user32.PostMessageW(w.hwnd, 0x0010, 0, 0)  # WM_CLOSE: like clicking ×
        return
    show = {"maximize": 3, "minimize": 6, "restore": 9}.get(action)
    if show is not None:
        user32.ShowWindow(w.hwnd, show)
        if action != "minimize":
            focus(w)
        return
    if action == "focus":
        focus(w)
        return
    if action == "fullscreen":  # F11 = full screen in browsers, Explorer, many apps
        focus(w)
        press_combo("f11")
        return
    raise ValueError(f"Неизвестное действие с окном: {action}")


def _send(inputs: list[tuple[int, int, int]]) -> None:
    """inputs: (vk, scan, flags) keyboard events via SendInput."""
    import ctypes
    from ctypes import wintypes

    class KEYBDINPUT(ctypes.Structure):
        _fields_ = [("wVk", wintypes.WORD), ("wScan", wintypes.WORD), ("dwFlags", wintypes.DWORD),
                    ("time", wintypes.DWORD), ("dwExtraInfo", ctypes.c_size_t)]

    class _U(ctypes.Union):
        _fields_ = [("ki", KEYBDINPUT), ("pad", ctypes.c_byte * 32)]

    class INPUT(ctypes.Structure):
        _fields_ = [("type", wintypes.DWORD), ("u", _U)]

    arr = (INPUT * len(inputs))()
    for i, (vk, scan, flags) in enumerate(inputs):
        arr[i].type = 1  # INPUT_KEYBOARD
        arr[i].u.ki = KEYBDINPUT(vk, scan, flags, 0, 0)
    ctypes.windll.user32.SendInput(len(inputs), arr, ctypes.sizeof(INPUT))


def press_combo(combo: str, times: int = 1) -> None:
    _require_windows()
    keys = parse_combo(combo)
    for _ in range(max(1, times)):
        down = [(k, 0, 0x1 if k in EXTENDED else 0) for k in keys]
        up = [(k, 0, (0x1 if k in EXTENDED else 0) | 0x2) for k in reversed(keys)]
        _send(down + up)
        time.sleep(0.05)


def type_text(text: str) -> None:
    """Type any Unicode text (Russian included) into the focused window."""
    _require_windows()
    events: list[tuple[int, int, int]] = []
    for ch in text.replace("\r\n", "\n"):
        if ch == "\n":
            events += [(0x0D, 0, 0), (0x0D, 0, 2)]
            continue
        units = ch.encode("utf-16-le")
        for i in range(0, len(units), 2):  # characters outside the BMP are two UTF-16 units
            code = int.from_bytes(units[i:i + 2], "little")
            events += [(0, code, 0x4), (0, code, 0x4 | 0x2)]  # KEYEVENTF_UNICODE
    for i in range(0, len(events), 200):
        _send(events[i:i + 200])
        time.sleep(0.01)


# YouTube's own keyboard shortcuts (the player must have focus, which it does after youtube_open).
YOUTUBE_KEYS = {
    "fullscreen": "f", "play_pause": "k", "mute": "m", "next": "shift+n", "previous": "shift+p",
    "forward": "l", "back": "j", "captions": "c", "faster": "shift+.", "slower": "shift+,", "theater": "t",
    "volume_up": "up", "volume_down": "down",
}
