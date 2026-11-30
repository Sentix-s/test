"""AI Models section: Ollama status, installed models, switching and downloading models."""

from __future__ import annotations

import logging

from PySide6.QtCore import QObject, Qt, Signal
from PySide6.QtWidgets import (QComboBox, QHBoxLayout, QLabel, QLineEdit, QListWidget, QListWidgetItem, QProgressBar,
                               QPushButton, QVBoxLayout, QWidget)

from jarvis.ai.ollama_client import OllamaClient
from jarvis.gui.controller import Controller
from jarvis.gui.workers import run_bg

log = logging.getLogger(__name__)

# (tag, description, VRAM note). Budgets for a 12 GB card with ~1.5 GB for speech recognition.
RECOMMENDED = [
    ("qwen3:8b", "Стандарт: быстрая и толковая (5.2 ГБ)", "≈6.5 ГБ видеопамяти — с голосом на видеокарте с запасом"),
    ("qwen3:8b-q8_0", "Та же 8B, но точнее: меньше ошибок и «тупняка» (8.9 ГБ)",
     "≈10 ГБ — вместе с распознаванием речи на видеокарте впритык; ответы чуть медленнее"),
    ("qwen3:14b", "Самая умная, что помещается в 12 ГБ (9.3 ГБ)",
     "≈11 ГБ — распознаванию речи на видеокарте места почти не остаётся: часть слоёв уйдёт на процессор, "
     "ответы станут медленнее. Лучше выбрать в «Голосе» распознавание small/medium"),
    ("qwen2.5:7b-instruct", "Запасная, очень надёжно вызывает инструменты (4.7 ГБ)", "≈6 ГБ"),
    ("qwen3:4b", "Лёгкая — когда видеокарта нужна для игр (2.6 ГБ)", "≈3.5 ГБ"),
]


class _Sig(QObject):
    progress = Signal(int, int)
    message = Signal(str)
    refreshed = Signal(object)


class ModelsPage(QWidget):
    def __init__(self, ctl: Controller) -> None:
        super().__init__()
        self.ctl = ctl
        self._sig = _Sig()
        root = QVBoxLayout(self)
        root.setContentsMargins(24, 20, 24, 20)
        title = QLabel("Модели ИИ")
        title.setObjectName("h1")
        root.addWidget(title)
        self.info = QLabel("…")
        self.info.setWordWrap(True)
        root.addWidget(self.info)
        row0 = QHBoxLayout()
        row0.addWidget(QLabel("Характер JARVIS:"))
        self.personality = QComboBox()
        for label, val in [("Серьёзный — только по делу", "serious"), ("Остроумный дворецкий (как в фильмах)", "witty"),
                           ("Саркастичный", "sarcastic")]:
            self.personality.addItem(label, val)
        self.personality.setCurrentIndex(max(0, self.personality.findData(ctl.settings.ai.personality)))
        self.personality.currentIndexChanged.connect(self._personality_changed)
        row0.addWidget(self.personality, 1)
        root.addLayout(row0)
        root.addWidget(self._h2("Установленные модели"))
        self.models = QListWidget()
        self.models.setMaximumHeight(180)
        root.addWidget(self.models)
        row = QHBoxLayout()
        use = QPushButton("Использовать выбранную")
        use.clicked.connect(self._use_selected)
        refresh = QPushButton("Обновить")
        refresh.clicked.connect(self.refresh)
        row.addWidget(use)
        row.addWidget(refresh)
        row.addStretch(1)
        root.addLayout(row)

        root.addWidget(self._h2("Скачать модель"))
        for name, desc, vram in RECOMMENDED:
            b = QPushButton(f"{name} — {desc}")
            b.setStyleSheet("text-align: left;")
            b.setToolTip(vram)
            b.clicked.connect(lambda _=False, n=name: self.pull(n))
            root.addWidget(b)
            note = QLabel("    " + vram)
            note.setObjectName("dim")
            note.setWordWrap(True)
            root.addWidget(note)
        row2 = QHBoxLayout()
        self.custom = QLineEdit()
        self.custom.setPlaceholderText("другая модель из ollama.com/library, например llama3.1:8b")
        pull = QPushButton("Скачать")
        pull.clicked.connect(lambda: self.custom.text().strip() and self.pull(self.custom.text().strip()))
        row2.addWidget(self.custom, 1)
        row2.addWidget(pull)
        root.addLayout(row2)
        self.bar = QProgressBar()
        self.bar.setVisible(False)
        root.addWidget(self.bar)
        self.msg = QLabel("")
        self.msg.setObjectName("dim")
        self.msg.setWordWrap(True)
        root.addWidget(self.msg)
        root.addStretch(1)

        self._sig.progress.connect(self._on_progress)
        self._sig.message.connect(self.msg.setText)
        self._sig.refreshed.connect(self._on_refreshed)
        ctl.power_changed.connect(lambda _p: self.refresh())

    @staticmethod
    def _h2(text: str) -> QLabel:
        lbl = QLabel(text)
        lbl.setObjectName("h2")
        return lbl

    def _client(self) -> OllamaClient:
        a = self.ctl.settings.ai
        return OllamaClient(a.host, connect_timeout=a.connect_timeout)

    def refresh(self) -> None:
        def work() -> None:
            data: dict = {}
            try:
                with self._client() as c:
                    data["version"] = c.version()
                    data["models"] = c.list_models()
                    data["loaded"] = c.loaded_models()
            except Exception as exc:  # noqa: BLE001
                data["error"] = str(exc)
            self._sig.refreshed.emit(data)
        run_bg(work, "models-refresh")

    def _on_refreshed(self, data: dict) -> None:
        a = self.ctl.settings.ai
        if "error" in data:
            self.info.setText(f"Ollama недоступна: {data['error']}")
            return
        loaded = ", ".join(f"{m['name']} ({m.get('size_vram', 0) / 2**30:.1f} ГБ VRAM)" for m in data["loaded"]) or "нет"
        self.info.setText(f"Ollama {data['version']} · выбрана модель: <b>{a.model}</b> · сейчас в памяти: {loaded}<br>"
                          f"Контекст {a.num_ctx} токенов · температура {a.temperature}")
        self.info.setTextFormat(Qt.TextFormat.RichText)
        self.models.clear()
        embed = self.ctl.settings.knowledge.embed_model
        for m in data["models"]:
            is_embed = m["name"].split(":")[0] == embed.split(":")[0] or "embed" in m["name"]
            mark = "   ★" if m["name"] == a.model else ("   (модель для «Знаний», не для разговора)" if is_embed else "")
            item = QListWidgetItem(f"{m['name']}   ·   {m.get('size', 0) / 2**30:.1f} ГБ" + mark)
            if is_embed:
                item.setFlags(item.flags() & ~Qt.ItemFlag.ItemIsSelectable)
            item.setData(Qt.ItemDataRole.UserRole, m["name"])
            self.models.addItem(item)

    def _personality_changed(self) -> None:
        self.ctl.settings.ai.personality = self.personality.currentData()
        self.ctl.save_settings()
        self.msg.setText("Характер изменён — действует со следующего ответа.")

    def _use_selected(self) -> None:
        item = self.models.currentItem()
        if item is None:
            return
        name = item.data(Qt.ItemDataRole.UserRole)
        self.ctl.switch_model(name)
        self.msg.setText(f"Переключаюсь на {name}: выгружаю старую модель и загружаю новую…")

    def pull(self, name: str) -> None:
        self.bar.setVisible(True)
        self.bar.setValue(0)
        self.msg.setText(f"Скачивание {name}…")

        def work() -> None:
            try:
                with self._client() as c:
                    c.pull(name, lambda d: d.get("total") and self._sig.progress.emit(d.get("completed", 0), d["total"]))
                self._sig.message.emit(f"Готово: {name}. Выберите её в списке и нажмите «Использовать».")
            except Exception as exc:  # noqa: BLE001
                self._sig.message.emit(f"Ошибка скачивания: {exc}")
            self.refresh()
        run_bg(work, "model-pull")

    def _on_progress(self, done: int, total: int) -> None:
        self.bar.setMaximum(1000)
        self.bar.setValue(int(done / max(total, 1) * 1000))
        self.bar.setFormat(f"{done / 2**30:.2f} / {total / 2**30:.2f} ГБ")
