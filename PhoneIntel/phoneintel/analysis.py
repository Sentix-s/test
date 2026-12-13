"""Derived conclusions: reputation, signs of reuse, geography, recommendations.

Each conclusion is a Signal that names the findings supporting it. Conclusions never
exceed the confidence of their evidence, and reputation built from user reports is never
higher than POSSIBLE.
"""
from __future__ import annotations

from collections import defaultdict

from .models import (Category, Confidence, Fact, Finding, NumberInfo, Reputation, Signal,
                     SubjectRole, Verification)


def _usable(findings: list[Finding]) -> list[Finding]:
    return [f for f in findings if f.confidence != Confidence.UNVERIFIED]


def _best(findings: list[Finding]) -> Confidence:
    if not findings:
        return Confidence.UNVERIFIED
    return max((f.confidence for f in findings), key=lambda c: c.rank)


def reputation(findings: list[Finding], searched: bool) -> Reputation:
    if not searched:
        return Reputation("unknown", "Поиск по интернету не выполнялся (не настроены поисковые API).")
    usable = _usable(findings)
    scam = [f for f in usable if f.scam_signal]
    reports = [f for f in usable if f.category == Category.SCAM_REPORT]
    by_level = defaultdict(list)
    for f in scam:
        by_level[f.scam_level].append(f)
    signals: list[Signal] = []
    if by_level["high"]:
        signals.append(Signal(f"Сообщения о мошенничестве: {len(by_level['high'])} источн.",
                              Confidence.POSSIBLE, [f.id for f in by_level["high"]]))
    if by_level["medium"]:
        signals.append(Signal(f"Жалобы на спам/навязчивые звонки: {len(by_level['medium'])} источн.",
                              Confidence.POSSIBLE, [f.id for f in by_level["medium"]]))
    if by_level["low"]:
        signals.append(Signal(f"Рекламные звонки/опросы: {len(by_level['low'])} источн.",
                              Confidence.POSSIBLE, [f.id for f in by_level["low"]]))
    neutral_reports = [f for f in reports if not f.scam_signal]
    if neutral_reports:
        signals.append(Signal(f"Страницы отзывов о номере без явных жалоб: {len(neutral_reports)}",
                              Confidence.POSSIBLE, [f.id for f in neutral_reports]))

    if len(by_level["high"]) >= 2 or len(scam) >= 4:
        level = "high"
    elif by_level["high"] or by_level["medium"]:
        level = "medium"
    elif by_level["low"]:
        level = "low"
    elif usable:
        level = "clean"
    else:
        level = "unknown"
    summary = {
        "high": "Несколько независимых публичных сообщений о мошенничестве/спаме.",
        "medium": "Есть публичные жалобы на этот номер.",
        "low": "Встречаются отметки о рекламных звонках.",
        "clean": "В найденных публичных источниках жалоб на номер нет.",
        "unknown": "Публичных сведений о репутации номера не найдено.",
    }[level]
    summary += " Отзывы пишут пользователи сайтов; их содержание не проверено."
    return Reputation(level, summary, signals)


def reuse_signals(findings: list[Finding], historical_months: int, searched: bool = True) -> list[Signal]:
    if not searched:
        return [Signal("Поиск по интернету не выполнялся — признаки прежнего использования не проверены",
                       Confidence.UNVERIFIED)]
    usable = _usable(findings)
    out: list[Signal] = []
    if usable:
        out.append(Signal(
            f"Номер ранее публично использовался: точное совпадение в {len(usable)} источн.",
            _best(usable), [f.id for f in usable]))
    old = [f for f in usable if f.historical]
    if old:
        dates = sorted(f.published for f in old if f.published)
        span = f" ({dates[0].isoformat()} — {dates[-1].isoformat()})" if dates else ""
        out.append(Signal(f"Упоминания старше {historical_months} мес.{span}: {len(old)}",
                          _best(old), [f.id for f in old]))
    prev = [f for f in usable if f.role == SubjectRole.PREVIOUS_USER]
    if prev:
        out.append(Signal(
            "Возможный предыдущий пользователь: старые объявления/профили или номер удалён со страницы — "
            "это не обязательно тот же человек или нынешний владелец",
            Confidence.POSSIBLE, [f.id for f in prev]))
    orgs: dict[str, list[Finding]] = defaultdict(list)
    for f in usable:
        if f.role == SubjectRole.ORGANIZATION and f.organization:
            orgs[f.organization.strip().lower()].append(f)
    if len(orgs) >= 2:
        names = ", ".join(sorted({fs[0].organization for fs in orgs.values()})[:5])
        out.append(Signal(
            f"Номер указан как контакт разных организаций ({len(orgs)}): {names}. Возможны смена "
            f"владельца, общий колл-центр или ошибка каталога — субъекты не объединяются",
            Confidence.POSSIBLE, [f.id for fs in orgs.values() for f in fs]))
    ads = [f for f in usable if f.category == Category.CLASSIFIED]
    if ads:
        out.append(Signal(f"Номер встречается в объявлениях: {len(ads)}", _best(ads), [f.id for f in ads]))
    removed = [f for f in findings if f.verification == Verification.SNIPPET
               and f.confidence == Confidence.UNVERIFIED]
    if removed:
        out.append(Signal(f"Номер был в копии поисковика, но удалён со страниц: {len(removed)}",
                          Confidence.UNVERIFIED, [f.id for f in removed]))
    dated = sorted(f.published for f in usable if f.published)
    if len(dated) >= 2 and (dated[-1] - dated[0]).days > 730:
        out.append(Signal(
            f"Публичные следы номера охватывают более двух лет ({dated[0].year}–{dated[-1].year})",
            Confidence.POSSIBLE, [f.id for f in usable if f.published]))
    if not out:
        out.append(Signal("В проверенных публичных источниках следов прежнего использования не найдено "
                          "(это не гарантия, что номер не использовался)", Confidence.UNVERIFIED))
    return out


def geography(number: NumberInfo, findings: list[Finding]) -> list[Fact]:
    """Numbering geography and regions that organizations publish. Never a person's address."""
    out: list[Fact] = []
    for name in ("Страна", "Регион нумерации", "Регион нумерации (реестр Минцифры)", "Часовой пояс"):
        f = number.fact(name)
        if f:
            out.append(f)
    seen: set[str] = set()
    for f in findings:
        if f.role != SubjectRole.ORGANIZATION or not f.business_region:
            continue
        key = (f.organization + f.business_region).lower()
        if key in seen:
            continue
        seen.add(key)
        out.append(Fact(
            "Регион бизнеса (публично указан)",
            f"{f.organization or 'организация'} — {f.business_region}",
            f.source_name, f.confidence,
            "регион, который организация сама публикует в разметке страницы", f.url))
    return out


def limitations(*, providers: list[str], missing_providers: list[str], fetch_pages: bool,
                robots_skipped: int, fetch_failed: int, blocked: int, lookalikes: int, absent: int,
                search_errors: list[str], registry_loaded: bool, region: str) -> list[str]:
    out = []
    if not providers:
        out.append("Поисковые API не настроены — публичные упоминания не искались. "
                   "Добавьте BRAVE_API_KEY или GOOGLE_CSE_KEY + GOOGLE_CSE_CX.")
    if missing_providers:
        out.append("Не подключены: " + ", ".join(missing_providers) + " — охват поиска ниже.")
    out.extend(search_errors)
    if not fetch_pages:
        out.append("Чтение страниц отключено: совпадения проверены только по описаниям поисковика.")
    if robots_skipped:
        out.append(f"{robots_skipped} стр. не прочитано: сайты запрещают автоматическое чтение (robots.txt). "
                   "Для них использовано только описание из поисковика.")
    if fetch_failed:
        out.append(f"{fetch_failed} стр. недоступно (отказ сайта, ошибка сети, не HTML).")
    if lookalikes:
        out.append(f"Отброшено {lookalikes} результ. с похожими, но другими номерами.")
    if absent:
        out.append(f"Отброшено {absent} результ.: страница прочитана, точного номера на ней нет.")
    if blocked:
        out.append(f"Исключено {blocked} результ. из источников, несовместимых с политикой приватности "
                   "(слитые базы, сборщики записных книжек, «пробив», досье на людей).")
    if region == "RU" and not registry_loaded:
        out.append("Реестр нумерации Минцифры не подключён (PHONEINTEL_RU_REGISTRY) — оператор по "
                   "диапазону определён только по данным libphonenumber.")
    out += [
        "Оператор указан по выделению диапазона; из-за переноса номеров (MNP) текущий оператор может отличаться.",
        "Текущий владелец номера по публичным источникам не устанавливается и в отчёте не указывается.",
        "Закрытые базы, утечки, аккаунты и сервисы «кто звонил» на основе чужих записных книжек не используются.",
        "Поисковики индексируют не всё: отсутствие упоминаний не доказывает, что номер «чистый».",
        "Даты публикаций берутся из метаданных страниц и поисковиков и могут быть неточными.",
    ]
    return out


def recommendations(number: NumberInfo, rep: Reputation, reuse: list[Signal],
                    findings: list[Finding]) -> list[str]:
    out = []
    if not number.is_valid:
        out.append("Номер некорректен по плану нумерации — уточните его у продавца до покупки.")
        return out
    if "мобильный" not in number.number_type and number.number_type:
        out.append(f"Тип номера — «{number.number_type}»: убедитесь, что он подходит для ваших целей "
                   "(SMS, мессенджеры, банковские уведомления).")
    if rep.level in ("high", "medium"):
        out.append("На номер есть публичные жалобы: после покупки возможны звонки/SMS, адресованные "
                   "прежнему пользователю, а антиспам-сервисы могут помечать ваши звонки. Учтите это при выборе.")
    if any(s.evidence and "предыдущий" in s.text.lower() for s in reuse) or \
            any(f.category == Category.CLASSIFIED for f in findings):
        out.append("Есть следы прежнего использования: заложите время на звонки «по старым объявлениям».")
    if any(f.role == SubjectRole.ORGANIZATION for f in findings):
        out.append("Номер публикуется как контакт организации: уточните у продавца, отключён ли он у неё, "
                   "иначе клиенты организации будут звонить вам.")
    out += [
        "Проверьте текущего оператора номера через официальный сервис оператора или регулятора (с учётом MNP).",
        "Попросите продавца подтвердить, что номер не привязан к его банкам, госуслугам и мессенджерам.",
        "Сразу после покупки привяжите номер к своим аккаунтам и проверьте, не приходят ли коды от чужих сервисов; "
        "при необходимости обратитесь в поддержку этих сервисов (не входите в чужие аккаунты).",
        "Повторите проверку непосредственно перед сделкой — публичные данные меняются.",
    ]
    return out
