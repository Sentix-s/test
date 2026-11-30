import os
import subprocess
import sys
import time

import pytest

from fake_ollama import text_turn, tool_turn
from jarvis.core.errors import ToolError
from jarvis.tools.builtin import window_tools
from jarvis.windows import control


@pytest.mark.parametrize("combo,expected", [
    ("ctrl+t", [0x11, ord("T")]), ("Ctrl + Shift + T", [0x11, 0x10, ord("T")]), ("f", [ord("F")]),
    ("F11", [0x7A]), ("alt+f4", [0x12, 0x73]), ("shift+.", [0x10, 0xBE]), ("пробел", [0x20]), ("win+d", [0x5B, ord("D")]),
])
def test_parse_combo(combo, expected):
    assert control.parse_combo(combo) == expected


@pytest.mark.parametrize("bad", ["ctrl+щ", "", "superkey"])
def test_parse_combo_rejects(bad):
    with pytest.raises(ValueError):
        control.parse_combo(bad)


class FakeWin:
    def __init__(self):
        self.calls = []
        self.win = control.WindowInfo(42, "Lofi radio - YouTube - Google Chrome", "chrome.exe", 1, False, False)

    def install(self, monkeypatch):
        monkeypatch.setattr(control, "find_window", lambda q: self.win if q else None)
        monkeypatch.setattr(control, "focus", lambda w: self.calls.append(("focus", w.hwnd)) or True)
        monkeypatch.setattr(control, "press_combo", lambda c, times=1: self.calls.append(("keys", c, times)))
        monkeypatch.setattr(control, "type_text", lambda t: self.calls.append(("type", t)))
        monkeypatch.setattr(control, "window_action", lambda w, a: self.calls.append(("window", a)))
        return self


def test_youtube_control_uses_player_shortcuts(monkeypatch):
    fw = FakeWin().install(monkeypatch)
    window_tools.youtube_control("fullscreen")
    window_tools.youtube_control("forward", times=3)
    assert fw.calls == [("focus", 42), ("keys", "f", 1), ("focus", 42), ("keys", "l", 3)]


def test_window_and_keyboard_tools(monkeypatch):
    fw = FakeWin().install(monkeypatch)
    assert "maximize" in window_tools.window_control("хром", "maximize")
    window_tools.press_keys("ctrl+t", target="хром")
    window_tools.type_text("котики", target="хром", press_enter=True)
    assert fw.calls == [("window", "maximize"), ("focus", 42), ("keys", "ctrl+t", 1), ("focus", 42), ("type", "котики\n")]
    with pytest.raises(ToolError, match="Неизвестная клавиша"):
        window_tools.press_keys("ctrl+щ")
    monkeypatch.setattr(control, "find_window", lambda q: None)
    with pytest.raises(ToolError, match="не найдено"):
        window_tools.youtube_control("fullscreen")


def test_agent_fullscreen_youtube(app, fake_ollama, monkeypatch):
    fw = FakeWin().install(monkeypatch)
    fake_ollama.turns = [tool_turn("youtube_control", {"action": "fullscreen"}), text_turn("На весь экран, сэр.")]
    events = list(app.ask(app.conversations.create(), "сделай видео на полный экран"))
    assert ("keys", "f", 1) in fw.calls and events[-1].text == "На весь экран, сэр."
    prompt = fake_ollama.chat_requests()[0]["messages"][0]["content"]
    assert "youtube_control" in prompt and "эмодзи" in prompt


@pytest.mark.skipif(sys.platform != "win32" or os.environ.get("JARVIS_TEST_DESKTOP") != "1",
                    reason="real Windows desktop (CI sets JARVIS_TEST_DESKTOP=1)")
def test_real_notepad_typing_and_window():
    proc = subprocess.Popen(["notepad.exe"])
    try:
        w = None
        for _ in range(50):
            time.sleep(0.2)
            w = control.find_window("блокнот") or control.find_window("notepad")
            if w:
                break
        assert w is not None, [x.title for x in control.list_windows()]
        assert control.focus(w)
        control.type_text("Привет от JARVIS 123")
        control.press_combo("ctrl+a")
        control.press_combo("ctrl+c")
        time.sleep(0.3)
        clip = subprocess.run(["powershell", "-NoProfile", "-Command", "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Clipboard"], capture_output=True,
                              text=True, encoding="utf-8").stdout.strip()
        assert clip == "Привет от JARVIS 123", clip
        control.window_action(w, "maximize")
        time.sleep(0.3)
        import ctypes
        assert ctypes.windll.user32.IsZoomed(w.hwnd)
    finally:
        subprocess.run(["taskkill", "/F", "/IM", "notepad.exe"], capture_output=True)
        proc.kill()
