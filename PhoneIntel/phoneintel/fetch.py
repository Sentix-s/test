"""Reading found pages to verify that the number is really there.

Rules (nothing is bypassed):
* robots.txt of every site is honoured for our User-Agent; if robots.txt cannot be read
  because the server fails, the site is treated as disallowed (RFC 9309, section 2.3.1.4);
* an honest User-Agent; no logins, cookies, captcha solving, proxies or paywall tricks;
* only public http(s) pages, text/html or text/plain, size-limited; private addresses refused;
* a page that refuses (403/429/robots) stays unread — its search snippet is used instead.
"""
from __future__ import annotations

import asyncio
import ipaddress
import json
import logging
from dataclasses import dataclass, field
from datetime import date
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit
from urllib.robotparser import RobotFileParser

import httpx

from .search.base import parse_date

log = logging.getLogger(__name__)

USER_AGENT = "PhoneIntelBot/1.0 (public-source phone number verification; respects robots.txt)"
ROBOTS_AGENT = "PhoneIntelBot"


@dataclass
class StructuredContact:
    """A schema.org object on the page that declares a telephone."""

    type: str
    name: str
    telephone: str
    locality: str = ""
    region: str = ""
    country: str = ""

    @property
    def is_person(self) -> bool:
        return self.type.lower() == "person"


@dataclass
class Page:
    url: str
    title: str = ""
    text: str = ""
    tel_links: list[str] = field(default_factory=list)
    contacts: list[StructuredContact] = field(default_factory=list)
    published: date | None = None


@dataclass
class FetchFailure:
    url: str
    reason: str
    robots: bool = False


class _Extractor(HTMLParser):
    _SKIP = {"script", "style", "noscript", "template", "svg"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.tel_links: list[str] = []
        self.jsonld: list[str] = []
        self.title = ""
        self.meta_dates: list[str] = []
        self._skip = 0
        self._in_title = False
        self._in_jsonld = False
        self._buf: list[str] = []

    def handle_starttag(self, tag, attrs):
        a = {k.lower(): (v or "") for k, v in attrs}
        if tag == "script" and a.get("type", "").lower() == "application/ld+json":
            self._in_jsonld = True
            self._buf = []
            return
        if tag in self._SKIP:
            self._skip += 1
        elif tag == "title":
            self._in_title = True
        elif tag == "a" and a.get("href", "").lower().startswith(("tel:", "callto:")):
            self.tel_links.append(a["href"])
        elif tag == "meta":
            key = (a.get("property") or a.get("name") or a.get("itemprop") or "").lower()
            if key in ("article:published_time", "datepublished", "date", "dc.date", "og:updated_time"):
                self.meta_dates.append(a.get("content", ""))
        elif tag == "time" and a.get("datetime"):
            self.meta_dates.append(a["datetime"])
        if tag in ("br", "p", "div", "li", "tr", "td", "h1", "h2", "h3", "section", "article"):
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag == "script" and self._in_jsonld:
            self._in_jsonld = False
            self.jsonld.append("".join(self._buf))
            return
        if tag in self._SKIP and self._skip:
            self._skip -= 1
        elif tag == "title":
            self._in_title = False

    def handle_data(self, data):
        if self._in_jsonld:
            self._buf.append(data)
        elif self._in_title:
            self.title += data
        elif not self._skip:
            self.parts.append(data)


def _walk_jsonld(node, out: list[StructuredContact]) -> None:
    if isinstance(node, list):
        for n in node:
            _walk_jsonld(n, out)
        return
    if not isinstance(node, dict):
        return
    phones = node.get("telephone")
    if phones:
        t = node.get("@type") or ""
        if isinstance(t, list):
            t = t[0] if t else ""
        addr = node.get("address") or {}
        if isinstance(addr, list):
            addr = addr[0] if addr else {}
        if not isinstance(addr, dict):
            addr = {}
        country = addr.get("addressCountry") or ""
        if isinstance(country, dict):
            country = country.get("name") or ""
        for ph in phones if isinstance(phones, list) else [phones]:
            out.append(StructuredContact(
                type=str(t), name=str(node.get("name") or "")[:200], telephone=str(ph),
                locality=str(addr.get("addressLocality") or ""),
                region=str(addr.get("addressRegion") or ""), country=str(country),
            ))
    for key, value in node.items():
        if key in ("telephone", "address"):
            continue
        if isinstance(value, (dict, list)):
            _walk_jsonld(value, out)


def parse_html(url: str, html: str) -> Page:
    ex = _Extractor()
    try:
        ex.feed(html)
        ex.close()
    except Exception:  # malformed markup: keep what was parsed
        pass
    contacts: list[StructuredContact] = []
    for raw in ex.jsonld:
        try:
            _walk_jsonld(json.loads(raw), contacts)
        except (json.JSONDecodeError, RecursionError):
            continue
    text = " ".join("".join(ex.parts).split(" "))
    text = "\n".join(line.strip() for line in text.splitlines() if line.strip())
    published = next((d for d in (parse_date(v) for v in ex.meta_dates) if d), None)
    return Page(url=url, title=" ".join(ex.title.split()), text=text, tel_links=ex.tel_links,
                contacts=contacts, published=published)


def _public_host(host: str) -> bool:
    if not host or host == "localhost" or host.endswith((".local", ".internal", ".localhost")):
        return False
    try:
        ip = ipaddress.ip_address(host.strip("[]"))
    except ValueError:
        return True
    return ip.is_global


class PageFetcher:
    def __init__(self, client: httpx.AsyncClient | None = None, *, max_bytes: int = 2_000_000,
                 timeout: float = 12.0, concurrency: int = 4, user_agent: str = USER_AGENT):
        self._own = client is None
        self.client = client or httpx.AsyncClient(timeout=timeout,
                                                  headers={"User-Agent": user_agent})
        self.max_bytes = max_bytes
        self.user_agent = user_agent
        self._sem = asyncio.Semaphore(concurrency)
        self._robots: dict[str, RobotFileParser | None] = {}
        self._robots_lock = asyncio.Lock()

    async def aclose(self):
        if self._own:
            await self.client.aclose()

    async def _robots_for(self, origin: str) -> RobotFileParser | None:
        """None means: the whole site is off-limits."""
        async with self._robots_lock:
            if origin in self._robots:
                return self._robots[origin]
            rp = RobotFileParser()
            try:
                r = await self.client.get(origin + "/robots.txt", follow_redirects=True,
                                          headers={"User-Agent": self.user_agent})
                if r.status_code >= 500:
                    result = None
                elif r.status_code >= 400:
                    rp.parse([])  # no robots.txt: everything allowed
                    result = rp
                else:
                    rp.parse(r.text.splitlines())
                    result = rp
            except httpx.HTTPError:
                result = None
            self._robots[origin] = result
            return result

    async def _allowed(self, url: str) -> FetchFailure | None:
        parts = urlsplit(url)
        if parts.scheme not in ("http", "https"):
            return FetchFailure(url, "не веб-страница")
        if not _public_host(parts.hostname or ""):
            return FetchFailure(url, "непубличный адрес")
        rp = await self._robots_for(f"{parts.scheme}://{parts.netloc}")
        if rp is None:
            return FetchFailure(url, "robots.txt недоступен — сайт не читаем", robots=True)
        if not rp.can_fetch(ROBOTS_AGENT, url):
            return FetchFailure(url, "сайт запрещает автоматическое чтение (robots.txt)", robots=True)
        return None

    async def fetch(self, url: str, max_redirects: int = 5) -> Page | FetchFailure:
        async with self._sem:
            current = url
            for _ in range(max_redirects + 1):
                refused = await self._allowed(current)
                if refused:
                    refused.url = url
                    return refused
                try:
                    async with self.client.stream("GET", current, follow_redirects=False,
                                                  headers={"User-Agent": self.user_agent}) as r:
                        if r.status_code in (301, 302, 303, 307, 308) and r.headers.get("location"):
                            current = urljoin(current, r.headers["location"])
                            continue
                        if r.status_code in (401, 403, 429, 451):
                            return FetchFailure(url, f"сайт отказал в доступе ({r.status_code})")
                        if r.status_code >= 400:
                            return FetchFailure(url, f"страница недоступна ({r.status_code})")
                        ctype = r.headers.get("content-type", "").lower()
                        if ctype and not any(t in ctype for t in ("text/html", "text/plain", "xhtml")):
                            return FetchFailure(url, f"не текстовая страница ({ctype.split(';')[0]})")
                        chunks, size = [], 0
                        async for chunk in r.aiter_bytes():
                            chunks.append(chunk)
                            size += len(chunk)
                            if size >= self.max_bytes:
                                break
                        raw = b"".join(chunks)
                        encoding = r.encoding or "utf-8"
                        break
                except httpx.HTTPError as e:
                    return FetchFailure(url, f"сеть: {e.__class__.__name__}")
            else:
                return FetchFailure(url, "слишком много перенаправлений")
        try:
            body = raw.decode(encoding, errors="replace")
        except LookupError:
            body = raw.decode("utf-8", errors="replace")
        if "html" in ctype or body.lstrip()[:1] == "<":
            return parse_html(current, body)
        return Page(url=current, text=body)
