"""Knowledge section: give JARVIS books, articles, notes and videos to study."""

from __future__ import annotations

import logging

from PySide6.QtCore import QObject, Qt, Signal
from PySide6.QtGui import QDragEnterEvent, QDropEvent
from PySide6.QtWidgets import (QFileDialog, QHBoxLayout, QHeaderView, QLabel, QLineEdit, QProgressBar, QPushButton,
                               QTableWidget, QTableWidgetItem, QVBoxLayout, QWidget)

from jarvis.gui.controller import Controller
from jarvis.gui.workers import run_bg
from jarvis.knowledge.extract import SUPPORTED_SUFFIXES

log = logging.getLogger(__name__)

KIND = {"file": "файл", "web": "сайт", "youtube": "YouTube"}


class _Sig(QObject):
    progress = Signal(str, int, int)
    done = Signal(str)


class KnowledgePage(QWidget):
    def __init__(self, ctl: Controller) -> None:
        super().__init__()
        self.ctl = ctl
        self.kb = ctl.app.knowledge
        self.setAcceptDrops(True)
        self._sig = _Sig()
        self._queue: list[tuple[str, str]] = []
        self._busy = False
        root = QVBoxLayout(self)
        root.setContentsMargins(24, 20, 24, 20)
        title = QLabel("Знания")
        title.setObjectName("h1")
        root.addWidget(title)
        info = QLabel("Дайте JARVIS материалы — учебники, статьи, заметки, видео с субтитрами. Он их изучит и будет "
                      "отвечать по ним, называя источник. Перетащите файлы в это окно или добавьте кнопками. "
                      "Поддерживаются PDF (с текстом), DOCX, TXT, MD, HTML, ссылки на сайты и YouTube.")
        info.setObjectName("dim")
        info.setWordWrap(True)
        root.addWidget(info)

        row = QHBoxLayout()
        add_files = QPushButton("＋ Файлы…")
        add_files.setObjectName("primary")
        add_files.clicked.connect(self._pick_files)
        self.url = QLineEdit()
        self.url.setPlaceholderText("Ссылка на статью, PDF или видео YouTube")
        self.url.returnPressed.connect(self._add_url)
        add_url = QPushButton("Изучить ссылку")
        add_url.clicked.connect(self._add_url)
        row.addWidget(add_files)
        row.addWidget(self.url, 1)
        row.addWidget(add_url)
        root.addLayout(row)

        self.status = QLabel("")
        self.status.setWordWrap(True)
        root.addWidget(self.status)
        self.bar = QProgressBar()
        self.bar.setVisible(False)
        root.addWidget(self.bar)

        self.table = QTableWidget(0, 5)
        self.table.setHorizontalHeaderLabels(["материал", "тип", "фрагментов", "добавлен", ""])
        self.table.horizontalHeader().setSectionResizeMode(0, QHeaderView.ResizeMode.Stretch)
        self.table.verticalHeader().setVisible(False)
        root.addWidget(self.table, 1)
        hint = QLabel("Спросите, например: «Объясни закон Ома по моему учебнику» — JARVIS найдёт нужные страницы.")
        hint.setObjectName("dim")
        root.addWidget(hint)

        self._sig.progress.connect(self._on_progress)
        self._sig.done.connect(self._on_done)
        self.refresh()

    # ------------------------------------------------------------- data
    def refresh(self) -> None:
        srcs = self.kb.sources()
        self.table.setRowCount(len(srcs))
        for i, s in enumerate(srcs):
            for j, val in enumerate([s.title, KIND.get(s.kind, s.kind), str(s.chunks), s.added_at[:10]]):
                item = QTableWidgetItem(val)
                item.setToolTip(s.location)
                self.table.setItem(i, j, item)
            btn = QPushButton("Удалить")
            btn.setObjectName("danger")
            btn.clicked.connect(lambda _=False, sid=s.id: self._delete(sid))
            self.table.setCellWidget(i, 4, btn)

    def _delete(self, source_id: int) -> None:
        self.kb.delete(source_id)
        self.status.setText("Материал удалён из базы знаний.")
        self.refresh()

    # ------------------------------------------------------------- adding
    def _pick_files(self) -> None:
        exts = " ".join(f"*{e}" for e in sorted(SUPPORTED_SUFFIXES))
        paths, _ = QFileDialog.getOpenFileNames(self, "Материалы для JARVIS", "", f"Документы ({exts})")
        for p in paths:
            self.enqueue("file", p)

    def _add_url(self) -> None:
        url = self.url.text().strip()
        if url:
            self.url.clear()
            self.enqueue("url", url)

    def enqueue(self, kind: str, value: str) -> None:
        self._queue.append((kind, value))
        self._next()

    def _next(self) -> None:
        if self._busy or not self._queue:
            return
        self._busy = True
        kind, value = self._queue.pop(0)
        left = len(self._queue)

        def work() -> None:
            try:
                cb = lambda t, d, n: self._sig.progress.emit(t + (f" (в очереди ещё {left})" if left else ""), d, n)  # noqa: E731
                src = self.kb.add_file(value, cb) if kind == "file" else self.kb.add_url(value, cb)
                self._sig.done.emit(f"Изучено: «{src.title}» — {src.chunks} фрагментов.")
            except Exception as exc:  # noqa: BLE001
                log.exception("Knowledge import failed")
                self._sig.done.emit(f"Не получилось изучить {value}: {exc}")
        run_bg(work, "knowledge-import")

    def _on_progress(self, text: str, done: int, total: int) -> None:
        self.status.setText(text)
        self.bar.setVisible(total > 0)
        if total > 0:
            self.bar.setMaximum(total)
            self.bar.setValue(done)

    def _on_done(self, text: str) -> None:
        self._busy = False
        self.bar.setVisible(False)
        self.status.setText(text)
        self.refresh()
        self._next()

    # ------------------------------------------------------------- drag & drop
    def dragEnterEvent(self, event: QDragEnterEvent) -> None:  # noqa: N802
        if event.mimeData().hasUrls():
            event.acceptProposedAction()

    def dropEvent(self, event: QDropEvent) -> None:  # noqa: N802
        for u in event.mimeData().urls():
            if u.isLocalFile():
                self.enqueue("file", u.toLocalFile())
            elif u.scheme() in ("http", "https"):
                self.enqueue("url", u.toString())
        event.acceptProposedAction()
