"""Classification of found pages by source type, and the privacy blocklist."""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from importlib import resources
from pathlib import Path
from urllib.parse import urlsplit

import yaml

from .models import Category


def _host_matches(host: str, entry: str) -> bool:
    host = host.lower().removeprefix("www.")
    entry = entry.lower().removeprefix("www.")
    if entry.endswith("."):  # any zone: "olx." -> olx.ua, m.olx.pl
        labels = host.split(".")
        return entry[:-1] in labels[:-1]
    return host == entry or host.endswith("." + entry)


@dataclass
class Catalog:
    scam_report: list[str] = field(default_factory=list)
    classified: list[str] = field(default_factory=list)
    business: list[str] = field(default_factory=list)
    business_paths: list[str] = field(default_factory=list)
    profile: list[str] = field(default_factory=list)
    forum: list[str] = field(default_factory=list)
    forum_markers: list[str] = field(default_factory=list)
    blocked: list[str] = field(default_factory=list)
    blocked_keywords: list[str] = field(default_factory=list)
    scam_keywords: dict[str, list[str]] = field(default_factory=dict)
    organization_markers: list[str] = field(default_factory=list)

    @classmethod
    def load(cls, path: str | Path | None = None) -> "Catalog":
        if path:
            data = yaml.safe_load(Path(path).read_text(encoding="utf-8"))
        else:
            data = yaml.safe_load(resources.files("phoneintel").joinpath("sources.yaml").read_text("utf-8"))
        known = {k: v for k, v in (data or {}).items() if k in cls.__dataclass_fields__}
        return cls(**known)

    # --- privacy -------------------------------------------------------------------------
    def is_blocked(self, url: str, title: str = "", snippet: str = "") -> str:
        """Return the reason a result must not be used, or '' if it may be used."""
        host = urlsplit(url).hostname or ""
        for d in self.blocked:
            if _host_matches(host, d):
                return f"сервис из стоп-листа приватности ({d})"
        text = f"{title} {snippet}".lower()
        for kw in self.blocked_keywords:
            if kw.lower() in text:
                return f"признак слитой базы/«пробива» («{kw}»)"
        return ""

    # --- classification ------------------------------------------------------------------
    def classify(self, url: str) -> Category:
        parts = urlsplit(url)
        host = (parts.hostname or "").lower()
        path = (parts.path or "").lower()
        hostpath = host.removeprefix("www.") + path
        if any(_host_matches(host, d) for d in self.scam_report):
            return Category.SCAM_REPORT
        if any(_host_matches(host, d) for d in self.classified):
            return Category.CLASSIFIED
        if any(_host_matches(host, d) for d in self.business):
            return Category.BUSINESS
        if any(hostpath.startswith(p.lower()) for p in self.business_paths):
            return Category.BUSINESS
        if any(_host_matches(host, d) for d in self.profile):
            return Category.PROFILE
        if any(_host_matches(host, d) for d in self.forum):
            return Category.FORUM
        full = host + path
        if any(m.lower() in full for m in self.forum_markers):
            return Category.FORUM
        return Category.MENTION

    def scam_level(self, text: str) -> str:
        """'high' | 'medium' | 'low' | '' — the strongest scam/spam marker in the text."""
        t = (text or "").lower()
        for level in ("high", "medium", "low"):
            if any(kw.lower() in t for kw in self.scam_keywords.get(level, [])):
                return level
        return ""

    def looks_like_organization(self, text: str) -> bool:
        for m in self.organization_markers:
            # whole-word match so that "АО" does not fire inside "КАОС"
            if re.search(rf"(?<![\w]){re.escape(m)}(?![\w])", text or "", flags=re.IGNORECASE):
                return True
        return False

    def source_name(self, url: str) -> str:
        host = (urlsplit(url).hostname or "").removeprefix("www.")
        return host or url
