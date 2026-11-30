"""``jarvis selftest``: checks that every bundled component loads (useful for the installed app)."""

from __future__ import annotations

import importlib
import tempfile
from pathlib import Path
from typing import Callable

from rich.console import Console
from rich.table import Table


def _docx_roundtrip() -> str:
    import docx

    with tempfile.TemporaryDirectory() as td:
        p = Path(td) / "t.docx"
        d = docx.Document()  # needs the bundled default template
        d.add_paragraph("JARVIS")
        d.save(p)
        from jarvis.knowledge.extract import read_file

        assert read_file(p).text.strip() == "JARVIS"
    return "чтение/запись Word"


def _piper_phonemes() -> str:
    from piper import phonemize_espeak  # noqa: F401 - imports the bundled espeak-ng data

    return "espeak-ng данные на месте"


def _sounddevice() -> str:
    import sounddevice as sd

    return f"PortAudio {sd.get_portaudio_version()[1].split(',')[0]}"


def _ctranslate2() -> str:
    import ctranslate2

    return f"CTranslate2 {ctranslate2.__version__}, CUDA-устройств: {ctranslate2.get_cuda_device_count()}"


CHECKS: list[tuple[str, Callable[[], str]]] = [
    ("Окно (Qt)", lambda: importlib.import_module("PySide6.QtWidgets") and "PySide6"),
    ("Синтез речи (Piper)", _piper_phonemes),
    ("Распознавание речи", _ctranslate2),
    ("Whisper", lambda: importlib.import_module("faster_whisper") and "faster-whisper"),
    ("VAD", lambda: importlib.import_module("webrtcvad") and "webrtcvad"),
    ("Звук", _sounddevice),
    ("Знания: PDF", lambda: importlib.import_module("pypdf") and "pypdf"),
    ("Знания: Word", _docx_roundtrip),
    ("Знания: YouTube", lambda: importlib.import_module("youtube_transcript_api") and "субтитры YouTube"),
    ("Числа (numpy)", lambda: f"numpy {importlib.import_module('numpy').__version__}"),
]


def run(console: Console) -> int:
    t = Table("компонент", "статус", "детали", title="JARVIS selftest")
    failed = 0
    for name, check in CHECKS:
        try:
            detail = str(check())
            t.add_row(name, "[green]OK[/green]", detail)
        except Exception as exc:  # noqa: BLE001 - report every failure
            failed += 1
            t.add_row(name, "[red]FAIL[/red]", f"{type(exc).__name__}: {exc}"[:200])
    console.print(t)
    return 1 if failed else 0
