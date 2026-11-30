"""Voice section: voice choice with preview, speed, volume, wake word, idle timer, devices, STT model."""

from __future__ import annotations

import logging

from PySide6.QtCore import QObject, Qt, Signal
from PySide6.QtWidgets import (QComboBox, QFormLayout, QHBoxLayout, QLabel, QLineEdit, QPushButton, QSlider,
                               QVBoxLayout, QWidget)

from jarvis.gui.controller import Controller
from jarvis.gui.workers import run_bg
from jarvis.settings.schema import IDLE_TIMEOUT_CHOICES
from jarvis.voice.models import VOICE_CATALOG, ModelStore

log = logging.getLogger(__name__)

PREVIEW_RU = "Здравствуйте, сэр. Я Джарвис, ваш персональный ассистент. Чем могу помочь?"
PREVIEW_EN = "Good evening, sir. All systems are online."


class _Sig(QObject):
    message = Signal(str)


class VoicePage(QWidget):
    def __init__(self, ctl: Controller) -> None:
        super().__init__()
        self.ctl = ctl
        self.store = ModelStore(ctl.paths.data_dir / "models")
        self._sig = _Sig()
        v = ctl.settings.voice
        root = QVBoxLayout(self)
        root.setContentsMargins(24, 20, 24, 20)
        title = QLabel("Голос")
        title.setObjectName("h1")
        root.addWidget(title)
        form = QFormLayout()
        form.setLabelAlignment(Qt.AlignmentFlag.AlignRight)
        form.setVerticalSpacing(12)

        self.voice = QComboBox()
        self.voice_en = QComboBox()
        self.voice_en.addItem("— как основной голос —", "")
        installed = set(self.store.installed_voices())
        for info in VOICE_CATALOG:
            label = f"{info.description}  [{info.language}]" + ("  ✓" if info.id in installed else "")
            self.voice.addItem(label, info.id)
            if info.language == "en":
                self.voice_en.addItem(label, info.id)
        for custom in sorted(installed - {i.id for i in VOICE_CATALOG}):
            self.voice.addItem(f"{custom} (свой)", custom)
        self._select(self.voice, v.tts_voice)
        self._select(self.voice_en, v.tts_voice_en)
        play = QPushButton("▶ Прослушать")
        play.clicked.connect(lambda: self._preview(self.voice.currentData(), PREVIEW_RU))
        play_en = QPushButton("▶")
        play_en.clicked.connect(lambda: self.voice_en.currentData() and self._preview(self.voice_en.currentData(), PREVIEW_EN))
        add_voice = QPushButton("＋ Свой голос…")
        add_voice.setToolTip("Добавить голос Piper из файла .onnx (рядом должен лежать .onnx.json)")
        add_voice.clicked.connect(self._import_voice)
        form.addRow("Голос JARVIS", self._row(self.voice, play, add_voice))
        form.addRow("Для английского текста", self._row(self.voice_en, play_en))

        self.speed = self._slider(50, 200, int(v.tts_speed * 100))
        self.speed_label = QLabel()
        self.speed.valueChanged.connect(lambda x: self.speed_label.setText(f"{x / 100:.2f}×"))
        self.speed.valueChanged.emit(self.speed.value())
        form.addRow("Скорость речи", self._row(self.speed, self.speed_label))
        self.volume = self._slider(10, 200, int(v.tts_volume * 100))
        self.volume_label = QLabel()
        self.volume.valueChanged.connect(lambda x: self.volume_label.setText(f"{x}%"))
        self.volume.valueChanged.emit(self.volume.value())
        form.addRow("Громкость", self._row(self.volume, self.volume_label))

        self.wake_engine = QComboBox()
        self.wake_engine.addItem("Любое слово (распознавание речи)", "whisper")
        self.wake_engine.addItem("«Hey Jarvis» (сверхлёгкий детектор)", "openwakeword")
        self._select(self.wake_engine, v.wake_engine)
        form.addRow("Ключевое слово: способ", self.wake_engine)
        self.wake_words = QLineEdit(", ".join(v.wake_words))
        self.wake_words.setToolTip("Через запятую. Например: джарвис, jarvis, пятница")
        form.addRow("Ключевые слова", self.wake_words)
        self.timeout = QComboBox()
        for t in IDLE_TIMEOUT_CHOICES:
            self.timeout.addItem(f"{t} секунд", t)
        self._select(self.timeout, v.idle_timeout_seconds)
        form.addRow("Засыпать после тишины", self.timeout)
        self.activation = QLineEdit(v.activation_phrase)
        form.addRow("Фраза при активации", self.activation)
        self.farewell = QLineEdit(v.farewell_phrase)
        form.addRow("Прощальная фраза", self.farewell)

        self.mic = QComboBox()
        self.out = QComboBox()
        # Never store None as item data: PySide6 mis-counts references to None (crashes on Python 3.11).
        self.mic.addItem("По умолчанию (Windows)", "")
        self.out.addItem("По умолчанию (Windows)", "")
        try:
            from jarvis.voice.audio import list_devices

            for d in list_devices():
                if d["inputs"]:
                    self.mic.addItem(d["name"], d["name"])
                if d["outputs"]:
                    self.out.addItem(d["name"], d["name"])
        except Exception as exc:  # noqa: BLE001 - no audio system (e.g. remote session)
            log.warning("Audio devices unavailable: %s", exc)
        self._select(self.mic, v.input_device or "")
        self._select(self.out, v.output_device or "")
        form.addRow("Микрофон", self.mic)
        form.addRow("Динамики", self.out)

        self.stt_model = QComboBox()
        for label, val in [("Авто (видеокарта: large-v3-turbo, иначе small)", "auto"), ("small — быстро, для процессора", "small"),
                           ("medium", "medium"), ("large-v3-turbo — быстро и точно (видеокарта)", "large-v3-turbo"),
                           ("large-v3 — максимальная точность, медленнее (~3 ГБ видеопамяти)", "large-v3")]:
            self.stt_model.addItem(label, val)
        self._select(self.stt_model, v.stt_model)
        form.addRow("Распознавание речи", self.stt_model)
        self.pause = self._slider(5, 25, int(v.end_silence_ms / 100))
        self.pause_label = QLabel()
        self.pause.valueChanged.connect(lambda x: self.pause_label.setText(f"{x / 10:.1f} с"))
        self.pause.valueChanged.emit(self.pause.value())
        self.pause.setToolTip("Сколько тишины считать концом фразы. Если JARVIS обрывает вас на полуслове — увеличьте.")
        form.addRow("Конец фразы после паузы", self._row(self.pause, self.pause_label))
        root.addLayout(form)

        # ---- GPU acceleration for speech recognition
        self.gpu_label = QLabel("")
        self.gpu_label.setObjectName("dim")
        self.gpu_label.setWordWrap(True)
        self.gpu_btn = QPushButton("⚡ Ускорить распознавание на видеокарте NVIDIA (~1 ГБ, один раз)")
        self.gpu_btn.clicked.connect(self._install_gpu)
        form.addRow("Видеокарта", self.gpu_label)
        form.addRow("", self.gpu_btn)
        self._refresh_gpu()

        save = QPushButton("Сохранить и применить")
        save.setObjectName("primary")
        save.clicked.connect(self.apply)
        self.msg = QLabel("")
        self.msg.setObjectName("dim")
        self.msg.setWordWrap(True)
        self._sig.message.connect(self.msg.setText)
        root.addWidget(save, 0, Qt.AlignmentFlag.AlignLeft)
        root.addWidget(self.msg)
        root.addStretch(1)

    @staticmethod
    def _row(*widgets: QWidget) -> QWidget:
        w = QWidget()
        lay = QHBoxLayout(w)
        lay.setContentsMargins(0, 0, 0, 0)
        for i, x in enumerate(widgets):
            lay.addWidget(x, 1 if i == 0 else 0)
        return w

    @staticmethod
    def _slider(lo: int, hi: int, val: int) -> QSlider:
        s = QSlider(Qt.Orientation.Horizontal)
        s.setRange(lo, hi)
        s.setValue(val)
        return s

    @staticmethod
    def _select(combo: QComboBox, value: object) -> None:
        idx = combo.findData(value)
        if idx >= 0:
            combo.setCurrentIndex(idx)

    def _import_voice(self) -> None:
        from PySide6.QtWidgets import QFileDialog

        path, _ = QFileDialog.getOpenFileName(self, "Голос Piper (.onnx)", "", "Голос Piper (*.onnx)")
        if path:
            self.import_voice_file(path)

    def import_voice_file(self, path: str) -> str | None:
        from pathlib import Path

        try:
            vid = self.store.import_voice(Path(path))
        except (ValueError, OSError) as exc:
            self.msg.setText(f"Не удалось добавить голос: {exc}")
            return None
        if self.voice.findData(vid) < 0:
            self.voice.addItem(f"{vid} (свой)", vid)
        self.voice.setCurrentIndex(self.voice.findData(vid))
        self.msg.setText(f"Голос {vid} добавлен. Нажмите «Прослушать», затем «Сохранить и применить».")
        return vid

    def _refresh_gpu(self) -> None:
        from jarvis.voice import cuda_libs
        from jarvis.voice.stt import _cuda_libs_present

        voice = self.ctl.voice
        stt = getattr(voice, "stt", None) if voice is not None else None
        running = f"Сейчас: {stt.model_name} на {'видеокарте' if stt.device == 'cuda' else 'процессоре'}. " \
            if stt is not None and stt.device else ""
        if not cuda_libs.nvidia_gpu_present():
            self.gpu_label.setText(running + "Видеокарта NVIDIA не найдена — распознавание работает на процессоре.")
            self.gpu_btn.setVisible(False)
        elif _cuda_libs_present():
            self.gpu_label.setText(running + "Библиотеки CUDA установлены — используется видеокарта.")
            self.gpu_btn.setVisible(False)
        else:
            self.gpu_label.setText(running + "Есть видеокарта NVIDIA, но нет библиотек CUDA для распознавания речи: "
                                   "сейчас оно идёт на процессоре (медленнее и менее точно).")
            self.gpu_btn.setVisible(True)

    def _install_gpu(self) -> None:
        from jarvis.voice import cuda_libs

        self.gpu_btn.setEnabled(False)

        def work() -> None:
            try:
                last = [0]

                def progress(label: str, done: int, total: int) -> None:
                    pct = int(done * 100 / max(total, 1))
                    if pct != last[0]:
                        last[0] = pct
                        self._sig.message.emit(f"Скачивание {label}: {pct}% из {total / 2**20:.0f} МБ")
                cuda_libs.download(self.ctl.paths.data_dir, progress)
                self._sig.message.emit("Готово. Перезапускаю голос на видеокарте (скачается модель large-v3-turbo, ~1.6 ГБ)…")
                import jarvis.voice.stt as stt_mod

                stt_mod._dll_setup_done = False  # pick up the new DLL folder
                self.ctl.restart_voice()
            except Exception as exc:  # noqa: BLE001
                self._sig.message.emit(f"Не удалось скачать библиотеки CUDA: {exc}")
        run_bg(work, "cuda-download")

    def _preview(self, voice_id: str, text: str) -> None:
        speed, volume, device = self.speed.value() / 100, self.volume.value() / 100, self.out.currentData() or None

        def work() -> None:
            try:
                from jarvis.voice.audio import AudioOutput
                from jarvis.voice.tts import PiperTTS

                if not self.store.voice_installed(voice_id):
                    self._sig.message.emit(f"Скачивание голоса {voice_id} (~60 МБ)…")
                tts = PiperTTS(self.store, voice_id, speed=speed, volume=volume)
                speech = tts.synthesize(text)
                self._sig.message.emit(f"🔊 {voice_id}")
                if speech is not None:
                    AudioOutput(device).play(speech.audio, speech.sample_rate)
                self._sig.message.emit("")
            except Exception as exc:  # noqa: BLE001
                log.exception("Preview failed")
                self._sig.message.emit(f"Не удалось воспроизвести: {exc}")
        run_bg(work, "voice-preview")

    def apply(self) -> None:
        v = self.ctl.settings.voice
        words = [w.strip() for w in self.wake_words.text().split(",") if w.strip()]
        if not words:
            self.msg.setText("Укажите хотя бы одно ключевое слово.")
            return
        v.tts_voice = self.voice.currentData()
        v.tts_voice_en = self.voice_en.currentData() or ""
        v.tts_speed = self.speed.value() / 100
        v.tts_volume = self.volume.value() / 100
        v.wake_engine = self.wake_engine.currentData()
        v.wake_words = words
        v.idle_timeout_seconds = self.timeout.currentData()
        v.activation_phrase = self.activation.text().strip()
        v.farewell_phrase = self.farewell.text().strip()
        v.input_device = self.mic.currentData() or None
        v.output_device = self.out.currentData() or None
        v.stt_model = self.stt_model.currentData()
        v.end_silence_ms = self.pause.value() * 100
        self.ctl.save_settings()
        self.ctl.restart_voice()
        self.msg.setText("Сохранено. Голосовой модуль перезапускается с новыми настройками.")
