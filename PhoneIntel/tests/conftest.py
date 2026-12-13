from datetime import date

import httpx
import pytest

from phoneintel.catalog import Catalog
from phoneintel.fetch import PageFetcher


@pytest.fixture
def catalog():
    return Catalog.load()


@pytest.fixture
def cutoff():
    return date(2025, 12, 1)


class Web:
    """A tiny fake internet for httpx.MockTransport: url -> (status, headers, body)."""

    def __init__(self):
        self.pages: dict[str, tuple[int, dict, str]] = {}
        self.requested: list[str] = []

    def add(self, url, body="", status=200, ctype="text/html; charset=utf-8", headers=None):
        h = {"content-type": ctype}
        h.update(headers or {})
        self.pages[url] = (status, h, body)

    def handler(self, request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        self.requested.append(url)
        if url in self.pages:
            status, headers, body = self.pages[url]
            return httpx.Response(status, headers=headers, text=body)
        if url.endswith("/robots.txt"):
            return httpx.Response(404, text="")
        return httpx.Response(404, text="not found")

    def fetcher(self) -> PageFetcher:
        return PageFetcher(httpx.AsyncClient(transport=httpx.MockTransport(self.handler)))


@pytest.fixture
def web():
    return Web()
