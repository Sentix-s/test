"""Getting plain text out of files, web pages and YouTube videos."""

from __future__ import annotations

import html as _html
import re
from dataclasses import dataclass
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import httpx

TEXT_SUFFIXES = {".txt", ".md", ".markdown", ".csv", ".json", ".py", ".js", ".ts", ".html", ".htm", ".xml",
                 ".yaml", ".yml", ".ini", ".log", ".rst", ".tex", ".srt", ".vtt"}
SUPPORTED_SUFFIXES = TEXT_SUFFIXES | {".pdf", ".docx"}
HONEST_UA = "JARVIS-local-assistant/0.4 (personal desktop assistant; python-httpx)"


@dataclass
class Document:
    title: str
    text: str
    kind: str        # file | web | youtube
    location: str    # path or URL


class _TextFromHTML(HTMLParser):
    SKIP = {"script", "style", "noscript", "svg", "nav", "footer", "header", "form", "aside"}
    BLOCK = {"p", "div", "br", "li", "h1", "h2", "h3", "h4", "h5", "h6", "tr", "section", "article", "pre"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.title = ""
        self._skip = 0
        self._in_title = False

    def handle_starttag(self, tag: str, attrs: object) -> None:
        if tag in self.SKIP:
            self._skip += 1
        elif tag == "title":
            self._in_title = True
        elif tag in self.BLOCK:
            self.parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        if tag in self.SKIP and self._skip:
            self._skip -= 1
        elif tag == "title":
            self._in_title = False
        elif tag in self.BLOCK:
            self.parts.append("\n")

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.title += data
        elif not self._skip:
            self.parts.append(data)


def html_to_text(raw: str) -> tuple[str, str]:
    p = _TextFromHTML()
    p.feed(raw)
    text = re.sub(r"[ \t ]+", " ", "".join(p.parts))
    text = re.sub(r"\n\s*\n+", "\n\n", text)
    return _html.unescape(p.title.strip()), text.strip()


def read_file(path: Path) -> Document:
    suffix = path.suffix.lower()
    if suffix == ".pdf":
        from pypdf import PdfReader

        reader = PdfReader(str(path))
        pages = [(page.extract_text() or "") for page in reader.pages]
        text = "\n\n".join(f"[стр. {i + 1}]\n{t}" for i, t in enumerate(pages) if t.strip())
        if not text.strip():
            raise ValueError("В PDF нет текстового слоя (это скан). Нужен PDF с текстом.")
    elif suffix == ".docx":
        import docx

        d = docx.Document(str(path))
        text = "\n".join(p.text for p in d.paragraphs)
        for table in d.tables:
            for row in table.rows:
                text += "\n" + " | ".join(c.text for c in row.cells)
    elif suffix in (".html", ".htm"):
        _title, text = html_to_text(path.read_text(encoding="utf-8", errors="replace"))
    elif suffix in TEXT_SUFFIXES:
        raw = path.read_bytes()
        for enc in ("utf-8", "cp1251", "latin-1"):
            try:
                text = raw.decode(enc)
                break
            except UnicodeDecodeError:
                continue
    else:
        raise ValueError(f"Формат {suffix or 'без расширения'} не поддерживается. "
                         f"Поддерживаются: PDF, DOCX, TXT, MD, HTML и другие текстовые.")
    if not text.strip():
        raise ValueError("Файл пустой")
    return Document(path.stem, text, "file", str(path))


def youtube_id(url: str) -> str | None:
    u = urlparse(url)
    host = (u.hostname or "").lower()
    if host.endswith("youtu.be"):
        return u.path.strip("/")[:11] or None
    if "youtube.com" in host:
        if u.path.startswith(("/shorts/", "/embed/", "/live/")):
            return u.path.split("/")[2][:11]
        return (parse_qs(u.query).get("v") or [None])[0]
    return None


def read_youtube(url: str) -> Document:
    vid = youtube_id(url)
    if not vid:
        raise ValueError("Не удалось понять ID видео в ссылке")
    from youtube_transcript_api import YouTubeTranscriptApi

    try:
        fetched = YouTubeTranscriptApi().fetch(vid, languages=("ru", "en", "uk"))
    except Exception as exc:  # noqa: BLE001 - many specific errors: disabled, blocked, no transcript
        raise ValueError(f"У видео нет доступных субтитров ({type(exc).__name__}). "
                         "Подойдут только видео с субтитрами (в т.ч. автоматическими).") from exc
    text = " ".join(s.text for s in fetched.snippets)
    title = vid
    try:
        page = httpx.get(f"https://www.youtube.com/watch?v={vid}", timeout=15, follow_redirects=True,
                         headers={"Accept-Language": "ru"}, cookies={"CONSENT": "YES+cb", "SOCS": "CAI"}).text
        m = re.search(r"<title>(.*?)</title>", page, re.S)
        if m:
            title = _html.unescape(m.group(1)).replace(" - YouTube", "").strip() or vid
    except httpx.HTTPError:
        pass
    return Document(title, text, "youtube", url)


def read_wikipedia(url: str) -> Document | None:
    """Wikipedia articles through the official API: clean article text, no menus (and no scraping blocks)."""
    from urllib.parse import unquote

    u = urlparse(url)
    host = (u.hostname or "").lower()
    if not host.endswith("wikipedia.org") or not u.path.startswith("/wiki/"):
        return None
    title = unquote(u.path[len("/wiki/"):]).replace("_", " ")
    resp = httpx.get(f"https://{host}/w/api.php", timeout=30, headers={"User-Agent": HONEST_UA},
                     params={"action": "query", "prop": "extracts", "explaintext": "1", "redirects": "1",
                             "format": "json", "formatversion": "2", "titles": title})
    if resp.status_code in (403, 429):
        raise ValueError(f"Википедия не пускает с этого подключения (HTTP {resp.status_code}). "
                         "Сохраните статью как файл (Ctrl+S) и добавьте его.")
    resp.raise_for_status()
    pages = resp.json().get("query", {}).get("pages", [])
    if not pages or pages[0].get("missing") or not pages[0].get("extract"):
        raise ValueError(f"Статья «{title}» не найдена в Википедии")
    return Document(pages[0].get("title", title), pages[0]["extract"], "web", url)


def read_url(url: str) -> Document:
    if youtube_id(url):
        return read_youtube(url)
    wiki = read_wikipedia(url) if "wikipedia.org/wiki/" in url else None
    if wiki is not None:
        return wiki
    from jarvis.browser.web import UA, normalize_url

    url = normalize_url(url)
    resp = httpx.get(url, timeout=30, follow_redirects=True, headers={"User-Agent": UA, "Accept-Language": "ru,en"})
    if resp.status_code in (403, 429):
        # Some sites (Wikipedia) refuse requests that pretend to be a browser; an honest program name works.
        resp = httpx.get(url, timeout=30, follow_redirects=True,
                         headers={"User-Agent": HONEST_UA, "Accept-Language": "ru,en"})
    if resp.status_code in (401, 403):
        raise ValueError(f"Сайт не пускает (HTTP {resp.status_code}). Сохраните страницу как файл "
                         "(Ctrl+S в браузере) и добавьте его.")
    resp.raise_for_status()
    ctype = resp.headers.get("content-type", "")
    if "pdf" in ctype or url.lower().endswith(".pdf"):
        import tempfile

        with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as fh:
            fh.write(resp.content)
        try:
            doc = read_file(Path(fh.name))
        finally:
            Path(fh.name).unlink(missing_ok=True)
        return Document(Path(urlparse(url).path).stem or url, doc.text, "web", url)
    title, text = html_to_text(resp.text)
    if len(text) < 200:
        raise ValueError("На странице почти нет текста (возможно, она требует входа или JavaScript)")
    return Document(title or urlparse(url).netloc, text, "web", url)


def chunk_text(text: str, size: int = 900, overlap: int = 150) -> list[str]:
    """Split into ~size-character fragments on paragraph/sentence boundaries, with overlap for context."""
    text = re.sub(r"[ \t]+", " ", text).strip()
    paras = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
    pieces: list[str] = []
    for p in paras:  # break very long paragraphs into sentences
        if len(p) <= size:
            pieces.append(p)
        else:
            pieces.extend(s.strip() for s in re.split(r"(?<=[.!?…])\s+", p) if s.strip())
    chunks: list[str] = []
    cur = ""
    for piece in pieces:
        while len(piece) > size:  # a single huge "sentence"
            chunks.append(piece[:size])
            piece = piece[size - overlap:]
        if cur and len(cur) + len(piece) + 1 > size:
            chunks.append(cur)
            cur = cur[-overlap:].split(" ", 1)[-1] + " " + piece if overlap else piece
        else:
            cur = f"{cur}\n{piece}" if cur else piece
    if cur.strip():
        chunks.append(cur)
    return [c.strip() for c in chunks if len(c.strip()) > 20]
