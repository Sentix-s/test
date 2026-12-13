"""Google Programmable Search Engine, Custom Search JSON API —
https://developers.google.com/custom-search/v1/reference/rest/v1/cse/list"""
from __future__ import annotations

import httpx

from .base import SearchError, SearchResult, clean, parse_date

ENDPOINT = "https://www.googleapis.com/customsearch/v1"
_DATE_KEYS = ("article:published_time", "og:updated_time", "article:modified_time", "date", "dc.date")


class GoogleCSE:
    name = "Google Custom Search API"

    def __init__(self, api_key: str, cx: str, client: httpx.AsyncClient | None = None, timeout: float = 15.0):
        self.api_key = api_key
        self.cx = cx
        self._client = client
        self.timeout = timeout

    async def search(self, query: str, count: int = 10) -> list[SearchResult]:
        client = self._client or httpx.AsyncClient(timeout=self.timeout)
        try:
            r = await client.get(ENDPOINT, params={
                "key": self.api_key, "cx": self.cx, "q": query, "num": min(max(count, 1), 10),
            })
        except httpx.HTTPError as e:
            raise SearchError(f"{self.name}: сеть недоступна ({e.__class__.__name__})") from e
        finally:
            if self._client is None:
                await client.aclose()
        if r.status_code == 429:
            raise SearchError(f"{self.name}: исчерпан дневной лимит запросов")
        if r.status_code in (400, 401, 403):
            raise SearchError(f"{self.name}: ключ или cx не приняты ({r.status_code})")
        if r.status_code >= 400:
            raise SearchError(f"{self.name}: ошибка {r.status_code}")
        out = []
        for item in r.json().get("items") or []:
            url = item.get("link")
            if not url:
                continue
            published = None
            for meta in (item.get("pagemap") or {}).get("metatags") or []:
                for k in _DATE_KEYS:
                    published = published or parse_date(meta.get(k))
            out.append(SearchResult(
                title=clean(item.get("title")),
                url=url,
                snippet=clean(item.get("snippet")),
                provider=self.name,
                query=query,
                published=published,
            ))
        return out
