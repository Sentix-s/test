"""Speech-to-text with faster-whisper.

On Windows with an NVIDIA GPU, CTranslate2 needs cuBLAS 12 and cuDNN 9
DLLs. They are installed as pip packages (nvidia-cublas-cu12,
nvidia-cudnn-cu12) and their ``bin`` folders are added to the DLL search
path here, *before* CTranslate2 is imported. If CUDA still cannot be used,
recognition falls back to the CPU instead of crashing.
"""

from __future__ import annotations

import logging
import os
import sys
import threading
from pathlib import Path
from typing import Any, Callable

from jarvis.voice.models import ModelStore

log = logging.getLogger(__name__)

_dll_setup_done = False
LEAD_SILENCE_S = 0.3


_extra_cuda_dir: Path | None = None


def set_cuda_dir(path: Path) -> None:
    """Folder with CUDA DLLs downloaded by the app (see jarvis.voice.cuda_libs)."""
    global _extra_cuda_dir
    _extra_cuda_dir = path


def setup_cuda_dlls() -> list[str]:
    """Make pip-installed NVIDIA DLLs visible to CTranslate2 (Windows only)."""
    global _dll_setup_done
    added: list[str] = []
    if sys.platform != "win32" or _dll_setup_done:
        return added
    _dll_setup_done = True
    if _extra_cuda_dir is not None and _extra_cuda_dir.is_dir():
        os.add_dll_directory(str(_extra_cuda_dir))  # type: ignore[attr-defined]
        os.environ["PATH"] = str(_extra_cuda_dir) + os.pathsep + os.environ.get("PATH", "")
        added.append(str(_extra_cuda_dir))
    for entry in sys.path:
        nvidia = Path(entry) / "nvidia"
        if not nvidia.is_dir():
            continue
        for bin_dir in nvidia.glob("*/bin"):
            try:
                os.add_dll_directory(str(bin_dir))  # type: ignore[attr-defined]
            except OSError:
                continue
            os.environ["PATH"] = str(bin_dir) + os.pathsep + os.environ.get("PATH", "")
            added.append(str(bin_dir))
    if added:
        log.info("CUDA DLL directories: %s", added)
    return added


def cuda_available() -> bool:
    setup_cuda_dlls()
    try:
        import ctranslate2

        return ctranslate2.get_cuda_device_count() > 0
    except Exception:  # noqa: BLE001
        return False


def _cuda_libs_present() -> bool:
    """cuDNN/cuBLAS must be loadable, otherwise CTranslate2 aborts at the first
    transcription. Check the DLLs exist before choosing the GPU."""
    if sys.platform != "win32":
        return True
    if _extra_cuda_dir is not None and (_extra_cuda_dir / "cudnn64_9.dll").exists() \
            and (_extra_cuda_dir / "cublas64_12.dll").exists():
        return True
    found = {"cublas": False, "cudnn": False}
    for entry in sys.path:
        for lib in found:
            if (Path(entry) / "nvidia" / lib / "bin").is_dir():
                found[lib] = True
    return all(found.values())


def resolve_device(device: str, model: str) -> tuple[str, str, str]:
    """Return (device, compute_type, model) for 'auto' settings."""
    use_cuda = device == "cuda" or (device == "auto" and cuda_available() and _cuda_libs_present())
    if use_cuda:
        return "cuda", "int8_float16", ("large-v3-turbo" if model == "auto" else model)
    return "cpu", "int8", ("small" if model == "auto" else model)


class WhisperSTT:
    def __init__(self, store: ModelStore, model: str = "auto", device: str = "auto", language: str = "ru",
                 beam_size: int | None = None, cpu_threads: int = 4, progress: Callable[[str], None] | None = None,
                 hotwords: list[str] | None = None) -> None:
        self.store = store
        self.requested_model = model
        self.requested_device = device
        self.language = None if language == "auto" else language
        self.beam_size = beam_size
        self.cpu_threads = cpu_threads
        self.progress = progress
        # Names Whisper does not know ("Джарвис") are spelled right when given as hotwords.
        self.hotwords = ", ".join(w.capitalize() for w in hotwords) if hotwords else None
        self.device = ""
        self.model_name = ""
        self._model: Any = None
        self._lock = threading.Lock()

    @property
    def loaded(self) -> bool:
        return self._model is not None

    def load(self) -> None:
        with self._lock:
            if self._model is not None:
                return
            device, compute, model = resolve_device(self.requested_device, self.requested_model)
            path = self.store.ensure_whisper(model, self.progress)
            from faster_whisper import WhisperModel

            try:
                self._model = WhisperModel(path, device=device, compute_type=compute, cpu_threads=self.cpu_threads)
                if device == "cuda":  # surface missing cuDNN now, not mid-conversation
                    import numpy as np

                    list(self._model.transcribe(np.zeros(16000, dtype=np.float32), language="ru")[0])
            except Exception as exc:  # noqa: BLE001
                if device != "cuda":
                    raise
                log.warning("Whisper on CUDA failed (%s); falling back to CPU", exc)
                device, compute = "cpu", "int8"
                if self.requested_model == "auto":
                    model = "small"
                    path = self.store.ensure_whisper(model, self.progress)
                self._model = WhisperModel(path, device=device, compute_type=compute, cpu_threads=self.cpu_threads)
            self.device, self.model_name = device, model
            if self.beam_size is None:  # accurate beam search on the GPU, fast greedy decoding on the CPU
                self.beam_size = 5 if device == "cuda" else 1
            log.info("Whisper %s loaded on %s (%s), beam %s", model, device, compute, self.beam_size)

    def transcribe(self, audio: Any, max_seconds: float | None = None, language: str | None = None) -> str:
        """``audio``: 16 kHz mono int16 or float32 numpy array."""
        import numpy as np

        self.load()
        data = np.asarray(audio)
        if data.dtype == np.int16:
            data = data.astype(np.float32) / 32768.0
        if max_seconds:
            data = data[: int(16000 * max_seconds)]
        # Whisper tends to drop the first word (often the wake word) when speech starts at sample 0.
        data = np.concatenate([np.zeros(int(16000 * LEAD_SILENCE_S), dtype=np.float32), data.astype(np.float32)])
        segments, _info = self._model.transcribe(
            data, language=language or self.language, beam_size=self.beam_size or 1, vad_filter=False,
            condition_on_previous_text=False, without_timestamps=True, hotwords=self.hotwords,
        )
        kept = []
        for seg in segments:
            # Whisper invents text over silence/noise; such segments have low confidence and a high
            # "no speech" probability. Dropping them beats executing a hallucinated command.
            if seg.no_speech_prob > 0.6 and seg.avg_logprob < -0.7:
                log.info("Dropped unreliable segment %r (no_speech=%.2f, logprob=%.2f)",
                         seg.text, seg.no_speech_prob, seg.avg_logprob)
                continue
            kept.append(seg.text.strip())
        return " ".join(kept).strip()

    def unload(self) -> None:
        with self._lock:
            self._model = None
