"""Accuracy engine: turns a search result (+ the page, if it could be read) into a Finding
with a confidence level, a subject role and an explicit reason — or rejects it.

Confidence
* CONFIRMED  — the number is on the page itself in a machine-readable contact
               (``tel:`` link or schema.org ``telephone``) and the page owner is the one
               declaring it (organization, directory listing, ad, profile).
* POSSIBLE   — the exact number is in the page text or in the search snippet, but the
               relation of the number to that page's subject needs more checking; also all
               user-generated content (reports, forum posts) whatever how it was seen.
* UNVERIFIED — the number could not be seen at all (page unreadable, snippet without it),
               or it was in the search engine's copy but is no longer on the page.

Results that only contain a *similar* number are rejected, never shown as findings.
Subjects are never merged: each finding keeps its own role.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from .catalog import Catalog
from .fetch import FetchFailure, Page
from .matching import find_number, same_number, tel_link_matches
from .models import Category, Confidence, Finding, SubjectRole, Verification
from .search.base import SearchResult


@dataclass
class Rejection:
    url: str
    kind: str      # blocked | lookalike | absent
    reason: str


def _excerpt(text: str, needle: str, width: int = 110) -> str:
    i = text.find(needle) if needle else -1
    if i < 0:
        return ""
    a, b = max(0, i - width), min(len(text), i + len(needle) + width)
    s = " ".join(text[a:b].split())
    return ("…" if a else "") + s + ("…" if b < len(text) else "")


def _short(s: str, n: int = 240) -> str:
    s = " ".join((s or "").split())
    return s if len(s) <= n else s[: n - 1].rstrip() + "…"


def assess(result: SearchResult, page: Page | FetchFailure | None, *, e164: str, region: str,
           catalog: Catalog, historical_before: date) -> Finding | Rejection:
    blocked = catalog.is_blocked(result.url, result.title, result.snippet)
    if blocked:
        return Rejection(result.url, "blocked", blocked)

    category = catalog.classify(result.url)
    snippet_match = find_number(f"{result.title}\n{result.snippet}", e164, region)
    page_ok = isinstance(page, Page)

    verification: Verification
    matched = ""
    org_name, biz_region, person_struct = "", "", False
    removed_from_page = False

    if page_ok:
        tel_hit = next((t for t in page.tel_links if tel_link_matches(t, e164, region)), "")
        struct = [c for c in page.contacts if same_number(c.telephone, e164, region)]
        text_match = find_number(f"{page.title}\n{page.text}", e164, region)
        if tel_hit or struct:
            verification = Verification.STRUCTURED
            matched = tel_hit or struct[0].telephone
            org = next((c for c in struct if not c.is_person), None)
            person_struct = any(c.is_person for c in struct) and org is None
            if org:
                org_name = org.name
                # Only locality / region / country of an organization; never a street address.
                biz_region = ", ".join(x for x in (org.locality, org.region, org.country) if x)
        elif text_match.found:
            verification = Verification.PAGE_TEXT
            matched = text_match.exact[0]
        elif snippet_match.found:
            verification = Verification.SNIPPET
            matched = snippet_match.exact[0]
            removed_from_page = True
        elif text_match.lookalikes or snippet_match.lookalikes:
            alike = (text_match.lookalikes or snippet_match.lookalikes)[0]
            return Rejection(result.url, "lookalike", f"на странице только похожий номер «{alike}»")
        else:
            return Rejection(result.url, "absent", "страница прочитана, номера на ней нет")
    else:
        if snippet_match.found:
            verification = Verification.SNIPPET
            matched = snippet_match.exact[0]
        elif snippet_match.lookalikes:
            return Rejection(result.url, "lookalike",
                             f"в выдаче только похожий номер «{snippet_match.lookalikes[0]}»")
        else:
            verification = Verification.ENGINE_ONLY

    title = (page.title if page_ok and page.title else "") or result.title
    published = (page.published if page_ok else None) or result.published
    historical = bool(published and published < historical_before)
    context = " ".join([result.title, result.snippet,
                        _excerpt(page.text, matched) if page_ok and matched else ""])
    scam = catalog.scam_level(context) if category in (Category.SCAM_REPORT, Category.FORUM,
                                                       Category.MENTION) else ""
    orgish = bool(org_name) or catalog.looks_like_organization(title)

    # ---- role -------------------------------------------------------------------------
    if category in (Category.SCAM_REPORT, Category.FORUM):
        role = SubjectRole.MENTIONER
    elif category == Category.CLASSIFIED:
        role = SubjectRole.ADVERTISER
    elif category == Category.PROFILE:
        role = SubjectRole.SELF_DECLARED if verification == Verification.STRUCTURED else SubjectRole.UNKNOWN
        if org_name or (orgish and not person_struct):
            role = SubjectRole.ORGANIZATION
    elif category == Category.BUSINESS:
        role = SubjectRole.ORGANIZATION
    else:
        if verification == Verification.STRUCTURED and not person_struct and orgish:
            role = SubjectRole.ORGANIZATION
        elif person_struct:
            role = SubjectRole.SELF_DECLARED
        elif orgish and verification in (Verification.STRUCTURED, Verification.PAGE_TEXT):
            role = SubjectRole.ORGANIZATION
        else:
            role = SubjectRole.UNKNOWN
    if role == SubjectRole.ORGANIZATION and not org_name:
        org_name = _short(title, 90)  # as the page itself names it
    if role != SubjectRole.ORGANIZATION:
        org_name, biz_region = "", ""
    if historical and role in (SubjectRole.ADVERTISER, SubjectRole.SELF_DECLARED, SubjectRole.UNKNOWN):
        role = SubjectRole.PREVIOUS_USER
    if removed_from_page and role in (SubjectRole.ADVERTISER, SubjectRole.SELF_DECLARED, SubjectRole.UNKNOWN):
        role = SubjectRole.PREVIOUS_USER

    # ---- confidence and reason ----------------------------------------------------------
    user_generated = category in (Category.SCAM_REPORT, Category.FORUM)
    if verification == Verification.STRUCTURED and not user_generated:
        confidence = Confidence.CONFIRMED
        reason = {
            SubjectRole.ORGANIZATION: "страница публикует номер как контакт организации (tel:/schema.org)",
            SubjectRole.SELF_DECLARED: "профиль сам указывает этот номер в контактах (tel:/schema.org)",
            SubjectRole.ADVERTISER: "номер указан как контакт объявления (tel:)",
            SubjectRole.PREVIOUS_USER: "номер указан как контакт на странице (tel:/schema.org); "
                                       "запись старая — возможно, прежний пользователь",
        }.get(role, "номер указан на странице как контакт (tel:/schema.org)")
    elif verification in (Verification.STRUCTURED, Verification.PAGE_TEXT):
        confidence = Confidence.POSSIBLE
        reason = "точное совпадение номера в тексте прочитанной страницы"
        if user_generated:
            reason += "; содержание — пользовательские сообщения, не проверено"
    elif verification == Verification.SNIPPET and not removed_from_page:
        confidence = Confidence.POSSIBLE
        reason = (f"точное совпадение номера в описании поисковика; страницу прочитать нельзя "
                  f"({page.reason})" if isinstance(page, FetchFailure) else
                  "точное совпадение номера в описании поисковика; страница не проверялась")
    elif removed_from_page:
        confidence = Confidence.UNVERIFIED
        reason = "номер был в копии поисковика, но на странице сейчас отсутствует (возможно, удалён)"
    else:
        confidence = Confidence.UNVERIFIED
        why = page.reason if isinstance(page, FetchFailure) else "страница не проверялась"
        reason = f"поисковик связал страницу с запросом, но номер увидеть не удалось ({why})"

    if role == SubjectRole.PREVIOUS_USER and published:
        reason += f"; дата публикации {published.isoformat()}"

    summary = _short(result.snippet) or _short(_excerpt(page.text, matched) if page_ok else "") or _short(title)
    return Finding(
        source_name=catalog.source_name(result.url),
        url=result.url,
        title=_short(title, 140),
        summary=summary,
        category=category,
        role=role,
        confidence=confidence,
        reason=reason,
        verification=verification,
        published=published,
        matched_text=matched,
        query=result.query,
        provider=result.provider,
        organization=org_name,
        business_region=biz_region,
        scam_signal=bool(scam),
        scam_level=scam,
        historical=historical,
    )
