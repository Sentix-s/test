"""Orchestrator: number analysis → search → page verification → accuracy → analysis → report."""
from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable
from datetime import date, timedelta
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from . import analysis, numbering
from .accuracy import Rejection, assess
from .catalog import Catalog
from .config import Settings
from .fetch import FetchFailure, Page, PageFetcher
from .models import Category, Confidence, Finding, Report, SubjectRole, utcnow
from .queries import plan
from .search import BraveSearch, GoogleCSE, SearchError, SearchProvider, SearchResult

log = logging.getLogger(__name__)

Progress = Callable[[str], Awaitable[None]]

_TRACKING = {"yclid", "gclid", "fbclid", "_openstat", "msclkid"}


def _clean_query(query: str) -> str:
    return urlencode([(k, v) for k, v in parse_qsl(query, keep_blank_values=True)
                      if not (k.lower().startswith("utm_") or k.lower() in _TRACKING)])


def strip_tracking(url: str) -> str:
    """The same page without tracking parameters and fragment (this URL is what gets read and shown)."""
    p = urlsplit(url)
    return urlunsplit((p.scheme, p.netloc, p.path, _clean_query(p.query), ""))


def canonical_url(url: str) -> str:
    """Key for de-duplication: scheme, www./m. and trailing slash do not matter."""
    p = urlsplit(url)
    path = p.path.rstrip("/") or "/"
    host = (p.hostname or "").lower().removeprefix("www.").removeprefix("m.")
    return urlunsplit(("https", host, path, _clean_query(p.query), ""))


def _sort_key(f: Finding):
    return (-f.confidence.rank, f.category.value, f.source_name)


class Engine:
    def __init__(self, settings: Settings, *, providers: list[SearchProvider] | None = None,
                 fetcher: PageFetcher | None = None, catalog: Catalog | None = None,
                 registry: numbering.RuRegistry | None = None):
        self.settings = settings
        self.catalog = catalog or Catalog.load(settings.sources_file or None)
        self.missing_providers: list[str] = []
        if providers is None:
            providers = []
            if settings.brave_api_key:
                providers.append(BraveSearch(settings.brave_api_key))
            else:
                self.missing_providers.append("Brave Search API")
            if settings.google_cse_key and settings.google_cse_cx:
                providers.append(GoogleCSE(settings.google_cse_key, settings.google_cse_cx))
            else:
                self.missing_providers.append("Google Custom Search API")
        self.providers = providers
        self.fetcher = fetcher
        self.registry = registry
        if registry is None and settings.ru_registry:
            try:
                self.registry = numbering.RuRegistry.from_files(settings.ru_registry)
            except OSError as e:
                log.warning("RU registry not loaded: %s", e)

    async def aclose(self):
        if self.fetcher:
            await self.fetcher.aclose()

    async def _search_all(self, queries, report: Report, errors: list[str]) -> list[SearchResult]:
        async def one(provider: SearchProvider, q: str) -> list[SearchResult]:
            try:
                return await provider.search(q, self.settings.results_per_query)
            except SearchError as e:
                if str(e) not in errors:
                    errors.append(str(e))
                return []
            except Exception as e:  # a provider bug must not kill the whole check
                log.exception("search failed")
                msg = f"{provider.name}: сбой ({e.__class__.__name__})"
                if msg not in errors:
                    errors.append(msg)
                return []

        tasks = [one(p, pq.query) for pq in queries for p in self.providers]
        report.queries = [pq.query for pq in queries]
        batches = await asyncio.gather(*tasks)
        merged: dict[str, SearchResult] = {}
        for batch in batches:
            for r in batch:
                r.url = strip_tracking(r.url)
                key = canonical_url(r.url)
                old = merged.get(key)
                if old is None:
                    merged[key] = r
                else:  # keep the richer snippet and any date
                    if len(r.snippet) > len(old.snippet):
                        old.snippet = r.snippet
                    old.published = old.published or r.published
        return list(merged.values())

    async def check(self, raw: str, progress: Progress | None = None) -> Report:
        async def say(msg: str):
            if progress:
                try:
                    await progress(msg)
                except Exception:  # progress is cosmetic
                    pass

        s = self.settings
        number = numbering.analyze(raw, s.default_region, self.registry)
        report = Report(number=number, providers_used=[p.name for p in self.providers])
        if number.error or not number.e164:
            report.limitations = [number.error or "Номер не распознан."]
            report.finished_at = utcnow()
            return report

        await say("📇 Номер разобран, ищу публичные упоминания…")
        errors: list[str] = []
        results: list[SearchResult] = []
        if self.providers and number.is_valid:
            results = await self._search_all(plan(number.e164, number.region_code, s.max_queries), report, errors)

        pages: dict[str, Page | FetchFailure] = {}
        if results and s.fetch_pages:
            await say(f"🔎 Найдено страниц: {len(results)}. Проверяю, есть ли на них номер…")
            fetcher = self.fetcher or PageFetcher()
            self.fetcher = fetcher
            # Blocklisted sources are never contacted, not even to read them.
            to_read = [r for r in results if not self.catalog.is_blocked(r.url, r.title, r.snippet)]
            to_read = to_read[: s.max_pages]
            got = await asyncio.gather(*(fetcher.fetch(r.url) for r in to_read))
            pages = {r.url: p for r, p in zip(to_read, got)}

        await say("⚖️ Оцениваю достоверность…")
        cutoff = date.today() - timedelta(days=30 * s.historical_months)
        stats = {"search_results": len(results), "blocked": 0, "lookalike": 0, "absent": 0,
                 "robots_skipped": 0, "fetch_failed": 0, "pages_read": 0}
        for p in pages.values():
            if isinstance(p, Page):
                stats["pages_read"] += 1
            elif p.robots:
                stats["robots_skipped"] += 1
            else:
                stats["fetch_failed"] += 1
        findings: list[Finding] = []
        for r in results:
            out = assess(r, pages.get(r.url), e164=number.e164, region=number.region_code,
                         catalog=self.catalog, historical_before=cutoff)
            if isinstance(out, Rejection):
                stats[out.kind] += 1
                continue
            findings.append(out)
        findings.sort(key=_sort_key)
        for i, f in enumerate(findings, 1):
            f.id = f"S{i}"
        report.findings = findings
        stats["findings"] = len(findings)
        for c in Confidence:
            stats[c.value] = sum(f.confidence == c for f in findings)
        report.stats = stats

        searched = bool(self.providers) and number.is_valid and not (errors and not results)
        report.reputation = analysis.reputation(findings, searched)
        report.reuse_signals = analysis.reuse_signals(findings, s.historical_months, searched)
        report.geo = analysis.geography(number, findings)
        report.limitations = analysis.limitations(
            providers=report.providers_used, missing_providers=self.missing_providers,
            fetch_pages=s.fetch_pages, robots_skipped=stats["robots_skipped"],
            fetch_failed=stats["fetch_failed"], blocked=stats["blocked"], lookalikes=stats["lookalike"],
            absent=stats["absent"], search_errors=errors, registry_loaded=self.registry is not None,
            region=number.region_code)
        report.recommendations = analysis.recommendations(number, report.reputation,
                                                          report.reuse_signals, findings)
        report.finished_at = utcnow()
        return report


__all__ = ["Engine", "canonical_url", "Category", "SubjectRole"]
