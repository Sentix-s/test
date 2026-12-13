"""Official search API providers. Only documented APIs with the user's own keys are used."""
from __future__ import annotations

import html
import re
from dataclasses import dataclass
from datetime import date, datetime
from typing import Protocol

_TAG = re.compile(r"<[^>]+>")


class SearchError(RuntimeError):
    pass


@dataclass
class SearchResult:
    title: str
    url: str
    snippet: str
    provider: str
    query: str = ""
    published: date | None = None


class SearchProvider(Protocol):
    name: str

    async def search(self, query: str, count: int = 10) -> list[SearchResult]: ...


def clean(text: str | None) -> str:
    return html.unescape(_TAG.sub("", text or "")).strip()


def parse_date(value: str | None) -> date | None:
    """ISO-like dates from APIs: '2023-05-01', '2023-05-01T10:00:00', '2023-05-01T10:00:00Z'."""
    if not value:
        return None
    v = value.strip()
    try:
        return datetime.fromisoformat(v.replace("Z", "+00:00")).date()
    except ValueError:
        pass
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})", v)
    if m:
        try:
            return date(int(m[1]), int(m[2]), int(m[3]))
        except ValueError:
            return None
    return None
