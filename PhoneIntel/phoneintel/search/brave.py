"""Brave Search API — https://api.search.brave.com/app/documentation/web-search"""
from __future__ import annotations

import httpx

from .base import SearchError, SearchResult, clean, parse_date

ENDPOINT = "https://api.search.brave.com/res/v1/web/search"


class BraveSearch:
    name = "Brave Search API"

    def __init__(self, api_key: str, client: httpx.AsyncClient | None = None, timeout: float = 15.0):
        self.api_key = api_key
        self._client = client
        self.timeout = timeout

    async def search(self, query: str, count: int = 10) -> list[SearchResult]:
        client = self._client or httpx.AsyncClient(timeout=self.timeout)
        try:
            r = await client.get(
                ENDPOINT,
                params={"q": query, "count": min(max(count, 1), 20), "safesearch": "off"},
                headers={"Accept": "application/json", "X-Subscription-Token": self.api_key},
            )
        except httpx.HTTPError as e:
            raise SearchError(f"{self.name}: сеть недоступна ({e.__class__.__name__})") from e
        finally:
            if self._client is None:
                await client.aclose()
        if r.status_code == 429:
            raise SearchError(f"{self.name}: исчерпан лимит запросов")
        if r.status_code in (401, 403):
            raise SearchError(f"{self.name}: ключ API не принят ({r.status_code})")
        if r.status_code >= 400:
            raise SearchError(f"{self.name}: ошибка {r.status_code}")
        data = r.json()
        out = []
        for item in (data.get("web") or {}).get("results") or []:
            url = item.get("url")
            if not url:
                continue
            out.append(SearchResult(
                title=clean(item.get("title")),
                url=url,
                snippet=clean(" ".join([item.get("description") or "", *(item.get("extra_snippets") or [])])),
                provider=self.name,
                query=query,
                published=parse_date(item.get("page_age")),
            ))
        return out
