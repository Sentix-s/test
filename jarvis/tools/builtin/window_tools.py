"""Tools for working *inside* applications: windows, keyboard, typing, YouTube player keys."""

from __future__ import annotations

from typing import Annotated, Any, Literal

from jarvis.core.errors import ToolError
from jarvis.tools.base import RiskLevel, tool
from jarvis.windows import control


def _target(name: str) -> control.WindowInfo:
    try:
        w = control.find_window(name)
    except OSError as exc:
        raise ToolError(str(exc)) from exc
    if w is None:
        raise ToolError(f"Окно '{name}' не найдено. Вызови list_windows, чтобы увидеть открытые окна.")
    return w


@tool(risk=RiskLevel.SAFE, category="windows")
def list_windows() -> list[dict[str, Any]]:
    """List open windows (title and program) so you can pick one to control."""
    try:
        return [{"title": w.title, "program": w.process, "minimized": w.minimized, "maximized": w.maximized}
                for w in control.list_windows()[:40]]
    except OSError as exc:
        raise ToolError(str(exc)) from exc


@tool(risk=RiskLevel.MODERATE, category="windows")
def window_control(target: Annotated[str, "Window title text or program, e.g. 'YouTube', 'хром', 'Word', 'Блокнот'"],
                   action: Annotated[Literal["focus", "maximize", "minimize", "restore", "close", "fullscreen"],
                                     "fullscreen = F11 (browsers and most apps); close = like clicking ×"]) -> str:
    """Control an application window: bring to front, maximize, minimize, restore, close, or make full screen."""
    w = _target(target)
    try:
        control.window_action(w, action)
    except (OSError, ValueError) as exc:
        raise ToolError(str(exc)) from exc
    return f"{action}: «{w.title}» ({w.process})"


@tool(risk=RiskLevel.MODERATE, category="windows")
def press_keys(keys: Annotated[str, "Key combination, e.g. 'ctrl+t', 'ctrl+shift+t', 'f5', 'space', 'alt+tab', 'ctrl+w'"],
               target: Annotated[str, "Window to focus first (title or program); empty = the current window"] = "",
               times: Annotated[int, "How many times to press"] = 1) -> str:
    """Press a keyboard shortcut in an application, like the user would: new tab, reload, save, switch windows, etc."""
    try:
        control.parse_combo(keys)
    except ValueError as exc:
        raise ToolError(str(exc)) from exc
    w = _target(target) if target else None
    try:
        if w is not None:
            control.focus(w)
        control.press_combo(keys, min(max(times, 1), 20))
    except OSError as exc:
        raise ToolError(str(exc)) from exc
    return f"Нажато {keys}" + (f" ×{times}" if times > 1 else "") + (f" в «{w.title}»" if w else "")


@tool(risk=RiskLevel.MODERATE, category="windows")
def type_text(text: Annotated[str, "Text to type (any language)"],
              target: Annotated[str, "Window to focus first; empty = the current window"] = "",
              press_enter: Annotated[bool, "Press Enter after typing"] = False) -> str:
    """Type text into an application as if from the keyboard (search boxes, documents, chats)."""
    w = _target(target) if target else None
    try:
        if w is not None:
            control.focus(w)
        control.type_text(text + ("\n" if press_enter else ""))
    except OSError as exc:
        raise ToolError(str(exc)) from exc
    return f"Напечатано {len(text)} символов" + (f" в «{w.title}»" if w else "")


@tool(risk=RiskLevel.MODERATE, category="browser")
def youtube_control(action: Annotated[Literal["fullscreen", "play_pause", "mute", "next", "previous", "forward",
                                              "back", "captions", "faster", "slower", "theater", "volume_up",
                                              "volume_down"],
                                      "fullscreen toggles full screen; forward/back = 10 seconds"],
                    times: Annotated[int, "Repeat (e.g. forward 3 times = 30 seconds)"] = 1) -> str:
    """Control the YouTube video playing in the browser: full screen, pause/play, mute, next video, seek, subtitles, speed."""
    w = _target("YouTube")
    try:
        if not control.focus(w):
            raise ToolError("Не удалось переключиться на окно YouTube")
        control.press_combo(control.YOUTUBE_KEYS[action], min(max(times, 1), 20))
    except OSError as exc:
        raise ToolError(str(exc)) from exc
    return f"YouTube: {action}" + (f" ×{times}" if times > 1 else "")
