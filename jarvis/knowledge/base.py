"""Knowledge base storage and semantic search (SQLite + numpy)."""

from __future__ import annotations

import logging
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

from jarvis.knowledge.extract import Document, chunk_text, read_file, read_url
from jarvis.memory.database import Database
from jarvis.settings.schema import KnowledgeSettings

log = logging.getLogger(__name__)

Progress = Callable[[str, int, int], None]  # (stage text, done, total)
BATCH = 16


@dataclass
class Source:
    id: int
    title: str
    kind: str
    location: str
    added_at: str
    chunks: int
    chars: int


@dataclass
class SearchHit:
    source_id: int
    source: str
    location: str
    text: str
    score: float


class KnowledgeBase:
    def __init__(self, db: Database, client: Any, settings: KnowledgeSettings) -> None:
        self.db = db
        self.client = client  # OllamaClient: has_model / pull / embed
        self.settings = settings
        self._matrix: Any = None
        self._meta: list[tuple[int, int]] = []  # (chunk id, source id) per matrix row
        self._lock = threading.Lock()

    # ------------------------------------------------------------- model
    def ensure_model(self, progress: Progress | None = None) -> None:
        model = self.settings.embed_model
        if self.client.has_model(model):
            return
        if progress:
            progress(f"Скачивание модели знаний {model} (~1.2 ГБ, один раз)…", 0, 0)

        def cb(d: dict[str, Any]) -> None:
            if progress and d.get("total"):
                progress(f"Скачивание модели знаний {model}", int(d.get("completed", 0)), int(d["total"]))
        self.client.pull(model, cb)

    def _embed(self, texts: list[str]) -> Any:
        import numpy as np

        vecs = np.asarray(self.client.embed(self.settings.embed_model, texts), dtype=np.float32)
        norms = np.linalg.norm(vecs, axis=1, keepdims=True)
        return vecs / np.maximum(norms, 1e-9)

    # ------------------------------------------------------------- adding
    def add_document(self, doc: Document, progress: Progress | None = None, cancel: Any = None) -> Source:
        chunks = chunk_text(doc.text)
        if not chunks:
            raise ValueError("В документе не нашлось текста")
        self.ensure_model(progress)
        vectors = []
        for i in range(0, len(chunks), BATCH):
            if cancel is not None:
                cancel.raise_if_cancelled()
            vectors.extend(self._embed(chunks[i:i + BATCH]))
            if progress:
                progress(f"Изучаю «{doc.title}»", min(i + BATCH, len(chunks)), len(chunks))
        with self.db.transaction() as conn:
            cur = conn.execute(
                "INSERT INTO kb_sources(title, kind, location, chunks, chars, embed_model) VALUES (?,?,?,?,?,?)",
                (doc.title[:200], doc.kind, doc.location, len(chunks), len(doc.text), self.settings.embed_model))
            sid = int(cur.lastrowid)
            conn.executemany("INSERT INTO kb_chunks(source_id, ord, text, embedding) VALUES (?,?,?,?)",
                             [(sid, n, c, v.tobytes()) for n, (c, v) in enumerate(zip(chunks, vectors))])
        self._invalidate()
        log.info("Knowledge: added %r (%d fragments)", doc.title, len(chunks))
        return self.get(sid)  # type: ignore[return-value]

    def add_file(self, path: Path | str, progress: Progress | None = None, cancel: Any = None) -> Source:
        if progress:
            progress(f"Читаю {Path(path).name}…", 0, 0)
        return self.add_document(read_file(Path(path)), progress, cancel)

    def add_url(self, url: str, progress: Progress | None = None, cancel: Any = None) -> Source:
        if progress:
            progress(f"Загружаю {url}…", 0, 0)
        return self.add_document(read_url(url), progress, cancel)

    # ------------------------------------------------------------- listing
    def sources(self) -> list[Source]:
        rows = self.db.query("SELECT id, title, kind, location, added_at, chunks, chars FROM kb_sources ORDER BY id DESC")
        return [Source(*tuple(r)) for r in rows]

    def get(self, source_id: int) -> Source | None:
        rows = self.db.query("SELECT id, title, kind, location, added_at, chunks, chars FROM kb_sources WHERE id = ?",
                             (source_id,))
        return Source(*tuple(rows[0])) if rows else None

    def delete(self, source_id: int) -> bool:
        ok = self.db.execute("DELETE FROM kb_sources WHERE id = ?", (source_id,)).rowcount > 0
        self._invalidate()
        return ok

    # ------------------------------------------------------------- search
    def _invalidate(self) -> None:
        with self._lock:
            self._matrix = None

    def _load(self) -> None:
        import numpy as np

        with self._lock:
            if self._matrix is not None:
                return
            rows = self.db.query("SELECT id, source_id, embedding FROM kb_chunks ORDER BY id")
            if not rows:
                self._matrix, self._meta = np.zeros((0, 1), dtype=np.float32), []
                return
            self._matrix = np.vstack([np.frombuffer(r["embedding"], dtype=np.float32) for r in rows])
            self._meta = [(r["id"], r["source_id"]) for r in rows]

    def search(self, query: str, k: int | None = None, min_score: float | None = None) -> list[SearchHit]:
        import numpy as np

        self._load()
        if self._matrix is None or len(self._meta) == 0:
            return []
        q = self._embed([query])[0]
        if q.shape[0] != self._matrix.shape[1]:
            raise ValueError("База знаний создана другой моделью; добавьте материалы заново")
        scores = self._matrix @ q
        k = k or self.settings.top_k
        threshold = self.settings.min_score if min_score is None else min_score
        order = np.argsort(-scores)[: k * 3]
        hits: list[SearchHit] = []
        titles = {s.id: s for s in self.sources()}
        for idx in order:
            score = float(scores[idx])
            if score < threshold:
                break
            chunk_id, sid = self._meta[idx]
            row = self.db.query("SELECT text FROM kb_chunks WHERE id = ?", (chunk_id,))
            src = titles.get(sid)
            if not row or src is None:
                continue
            hits.append(SearchHit(sid, src.title, src.location, row[0]["text"], round(score, 3)))
            if len(hits) >= k:
                break
        return hits

    def prompt_hint(self) -> str:
        """Lines for the system prompt so the model knows when to look things up."""
        srcs = self.sources()
        if not srcs:
            return ""
        titles = "; ".join(f"«{s.title}»" for s in srcs[:25]) + (" и др." if len(srcs) > 25 else "")
        return ("У пользователя есть база знаний — материалы, которые он дал тебе изучить: " + titles + ". "
                "Если вопрос может касаться этих тем, сначала вызови search_knowledge и отвечай, опираясь на "
                "найденные фрагменты; называй источник. Если там ответа нет — так и скажи и ответь сам.")
