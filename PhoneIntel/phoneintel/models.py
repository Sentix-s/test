"""Data model of a phone intelligence check.

Every fact in a report is a :class:`Finding` that carries its source, URL, discovery time,
a short description, a confidence level and the reason it is linked to the number.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass, field
from datetime import date, datetime, timezone
from enum import Enum
from typing import Any


class Confidence(str, Enum):
    """How well a statement is supported."""

    CONFIRMED = "confirmed"    # backed by a reliable primary source, checked directly
    POSSIBLE = "possible"      # exact number found, but the relation needs more checking
    UNVERIFIED = "unverified"  # not confirmed (could not be checked, or only a search engine said so)

    @property
    def label(self) -> str:
        return {"confirmed": "Confirmed", "possible": "Possible", "unverified": "Unverified"}[self.value]

    @property
    def icon(self) -> str:
        return {"confirmed": "🟢", "possible": "🟡", "unverified": "⚪"}[self.value]

    @property
    def rank(self) -> int:
        return {"confirmed": 2, "possible": 1, "unverified": 0}[self.value]


class SubjectRole(str, Enum):
    """Who the number is associated with in a given source. These are never merged."""

    CURRENT_OWNER = "current_owner"            # never derivable from public sources; kept for completeness
    PREVIOUS_USER = "previous_user"            # used the number in the past (dated, historical source)
    MENTIONER = "mentioner"                    # someone who wrote about the number (forum, review, report)
    ORGANIZATION = "organization_contact"      # an organization publishes the number as its contact
    SELF_DECLARED = "self_declared_profile"    # a public profile lists this number itself
    ADVERTISER = "advertiser"                  # the number is the contact of a classified ad
    UNKNOWN = "unknown"

    @property
    def label(self) -> str:
        return {
            "current_owner": "текущий владелец",
            "previous_user": "возможный предыдущий пользователь",
            "mentioner": "упомянул номер (не владелец)",
            "organization_contact": "организация, контактный номер",
            "self_declared_profile": "профиль сам указывает номер",
            "advertiser": "контакт в объявлении",
            "unknown": "роль не определена",
        }[self.value]


class Category(str, Enum):
    MENTION = "mention"
    CLASSIFIED = "classified"
    FORUM = "forum"
    SCAM_REPORT = "scam_report"
    BUSINESS = "business"
    PROFILE = "profile"
    REGISTRY = "registry"

    @property
    def label(self) -> str:
        return {
            "mention": "упоминание",
            "classified": "объявление",
            "forum": "форум",
            "scam_report": "сообщение о мошенничестве/спаме",
            "business": "бизнес-профиль/контакты",
            "profile": "публичный профиль",
            "registry": "реестр нумерации",
        }[self.value]


class Verification(str, Enum):
    """How the presence of the number in the source was established."""

    STRUCTURED = "structured"    # tel: link or schema.org telephone on the fetched page
    PAGE_TEXT = "page_text"      # exact number in the fetched page text
    SNIPPET = "snippet"          # exact number in the search engine snippet only
    ENGINE_ONLY = "engine_only"  # the engine returned it, the number could not be seen
    REGISTRY = "registry"        # official numbering data


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(microsecond=0)


@dataclass
class Finding:
    source_name: str
    url: str
    title: str
    summary: str
    category: Category
    role: SubjectRole
    confidence: Confidence
    reason: str
    verification: Verification
    discovered_at: datetime = field(default_factory=utcnow)
    published: date | None = None
    matched_text: str = ""          # the exact string from the source that matched the number
    query: str = ""                 # the search query that surfaced it
    provider: str = ""              # search provider
    organization: str = ""          # organization name, only for organization sources
    business_region: str = ""       # locality/region an organization publishes (never a street address)
    scam_signal: bool = False
    scam_level: str = ""           # high | medium | low | ''
    historical: bool = False
    id: str = ""

    @property
    def domain(self) -> str:
        from urllib.parse import urlsplit

        host = urlsplit(self.url).hostname or ""
        return host.removeprefix("www.")

    def to_dict(self) -> dict[str, Any]:
        d = asdict(self)
        for k in ("category", "role", "confidence", "verification"):
            d[k] = getattr(self, k).value
        d["discovered_at"] = self.discovered_at.isoformat()
        d["published"] = self.published.isoformat() if self.published else None
        return d


@dataclass
class Fact:
    """A single statement about the number itself (country, operator, type ...)."""

    name: str
    value: str
    source_name: str
    confidence: Confidence
    reason: str
    url: str = ""

    def to_dict(self) -> dict[str, Any]:
        d = asdict(self)
        d["confidence"] = self.confidence.value
        return d


@dataclass
class NumberInfo:
    raw_input: str
    e164: str = ""
    international: str = ""
    national: str = ""
    region_code: str = ""
    country: str = ""
    is_possible: bool = False
    is_valid: bool = False
    number_type: str = ""
    facts: list[Fact] = field(default_factory=list)
    error: str = ""

    def fact(self, name: str) -> Fact | None:
        return next((f for f in self.facts if f.name == name), None)


@dataclass
class Signal:
    """A derived conclusion (reputation, reuse) with the findings that support it."""

    text: str
    confidence: Confidence
    evidence: list[str] = field(default_factory=list)  # Finding ids

    def to_dict(self) -> dict[str, Any]:
        return {"text": self.text, "confidence": self.confidence.value, "evidence": self.evidence}


@dataclass
class Reputation:
    level: str                       # "unknown" | "clean" | "low" | "medium" | "high"
    summary: str
    signals: list[Signal] = field(default_factory=list)

    @property
    def label(self) -> str:
        return {
            "unknown": "нет данных",
            "clean": "негативных сообщений не найдено",
            "low": "низкий риск",
            "medium": "есть жалобы",
            "high": "много жалоб",
        }.get(self.level, self.level)


@dataclass
class Report:
    number: NumberInfo
    findings: list[Finding] = field(default_factory=list)
    reputation: Reputation | None = None
    reuse_signals: list[Signal] = field(default_factory=list)
    geo: list[Fact] = field(default_factory=list)
    limitations: list[str] = field(default_factory=list)
    recommendations: list[str] = field(default_factory=list)
    providers_used: list[str] = field(default_factory=list)
    queries: list[str] = field(default_factory=list)
    started_at: datetime = field(default_factory=utcnow)
    finished_at: datetime | None = None
    stats: dict[str, int] = field(default_factory=dict)

    def by_category(self, *cats: Category) -> list[Finding]:
        return [f for f in self.findings if f.category in cats]

    def to_dict(self) -> dict[str, Any]:
        n = self.number
        return {
            "number": {
                "input": n.raw_input, "e164": n.e164, "international": n.international,
                "national": n.national, "region_code": n.region_code, "country": n.country,
                "is_possible": n.is_possible, "is_valid": n.is_valid, "type": n.number_type,
                "facts": [f.to_dict() for f in n.facts], "error": n.error,
            },
            "geo": [f.to_dict() for f in self.geo],
            "findings": [f.to_dict() for f in self.findings],
            "reputation": None if not self.reputation else {
                "level": self.reputation.level, "summary": self.reputation.summary,
                "signals": [s.to_dict() for s in self.reputation.signals],
            },
            "reuse_signals": [s.to_dict() for s in self.reuse_signals],
            "limitations": self.limitations,
            "recommendations": self.recommendations,
            "providers_used": self.providers_used,
            "queries": self.queries,
            "started_at": self.started_at.isoformat(),
            "finished_at": self.finished_at.isoformat() if self.finished_at else None,
            "stats": self.stats,
        }
