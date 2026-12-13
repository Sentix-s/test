"""Search plan: which queries are sent to the search APIs for a number."""
from __future__ import annotations

from dataclasses import dataclass

from .matching import search_variants


@dataclass(frozen=True)
class PlannedQuery:
    intent: str   # general | reputation | classified | business | profile | forum
    query: str


def plan(e164: str, region: str, limit: int = 8) -> list[PlannedQuery]:
    v = search_variants(e164, region)
    q = lambda s: f'"{s}"'  # noqa: E731  exact phrase
    ru = region in ("RU", "KZ", "BY", "UA") or e164.startswith("+7")
    primary = v[0]                       # +79161234567
    local = v[3] if ru and len(v) > 3 else v[2]   # 89161234567 for RU, national format otherwise
    pretty = v[1]                        # +7 916 123-45-67
    both = f"{q(primary)} OR {q(local)}"
    out = [
        PlannedQuery("general", q(primary)),
        PlannedQuery("general", q(local)),
        PlannedQuery("general", q(pretty)),
    ]
    if ru:
        out += [
            PlannedQuery("reputation", f"{both} кто звонил отзывы"),
            PlannedQuery("business", f"{both} контакты"),
            PlannedQuery("classified", f"{both} объявление"),
            PlannedQuery("profile", f"{both} site:hh.ru OR site:vk.com OR site:linkedin.com"),
            PlannedQuery("forum", f"{both} форум"),
        ]
    else:
        out += [
            PlannedQuery("reputation", f"{both} who called reviews"),
            PlannedQuery("business", f"{both} contact"),
            PlannedQuery("classified", f"{both} for sale"),
            PlannedQuery("profile", f"{both} site:linkedin.com"),
            PlannedQuery("forum", f"{both} forum"),
        ]
    return out[: max(1, limit)]
