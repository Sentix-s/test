"""PHONE INTELLIGENCE REPORT for Telegram (HTML parse mode).

Every line closes its own tags, so the text can be split on any line boundary to stay under
Telegram's 4096-character message limit. All third-party text is escaped.
"""
from __future__ import annotations

import html
import re

from ..models import Category, Confidence, Fact, Finding, Report, SubjectRole

LIMIT = 3900
PER_SECTION = 6

e = lambda s: html.escape(str(s or ""), quote=False)  # noqa: E731


def _a(url: str, text: str) -> str:
    return f'<a href="{html.escape(url, quote=True)}">{e(text)}</a>'


def _fact(f: Fact) -> list[str]:
    src = _a(f.url, f.source_name) if f.url else e(f.source_name)
    return [f"{f.confidence.icon} <b>{e(f.name)}:</b> {e(f.value)}",
            f"    <i>{e(f.reason)}</i> · {src} · {f.confidence.label}"]


def _finding(f: Finding, *, show_role: bool = True) -> list[str]:
    title = f.title or f.source_name
    lines = [f"{f.confidence.icon} <b>[{e(f.id)}]</b> {_a(f.url, title)}"]
    meta = [e(f.source_name), e(f.category.label)]
    if show_role:
        meta.append("роль: " + e(f.role.label))
    meta.append(f.confidence.label)
    lines.append("    " + " · ".join(meta))
    if f.organization:
        org = f"    🏢 {e(f.organization)}"
        if f.business_region:
            org += f" — {e(f.business_region)}"
        lines.append(org)
    if f.summary:
        lines.append(f"    «{e(f.summary)}»")
    dates = f"обнаружено {f.discovered_at:%Y-%m-%d}"
    if f.published:
        dates += f" · опубликовано {f.published.isoformat()}"
    lines.append(f"    🕓 {dates}")
    lines.append(f"    🔗 <i>{e(f.reason)}</i>")
    return lines


def _list(findings: list[Finding], empty: str, **kw) -> list[str]:
    if not findings:
        return [f"<i>{e(empty)}</i>"]
    out: list[str] = []
    for f in findings[:PER_SECTION]:
        out += _finding(f, **kw)
    if len(findings) > PER_SECTION:
        out.append(f"<i>…и ещё {len(findings) - PER_SECTION} — полный список в файле отчёта.</i>")
    return out


def render(report: Report) -> str:
    n = report.number
    L: list[str] = ["<b>📱 PHONE INTELLIGENCE REPORT</b>"]
    if n.error or not n.e164:
        L += ["", f"❌ {e(n.error or 'Номер не распознан')}", f"Ввод: <code>{e(n.raw_input)}</code>"]
        return "\n".join(L)

    st = report.stats
    L.append(f"<code>{e(n.international)}</code>")
    L.append(f"Проверка: {report.started_at:%Y-%m-%d %H:%M} UTC")
    if not report.providers_used:
        L.append("Поиск по интернету: не настроен (только данные нумерации)")
    elif st.get("findings") is not None:
        L.append(f"Источников с номером: {st.get('findings', 0)} "
                 f"(🟢 {st.get('confirmed', 0)} · 🟡 {st.get('possible', 0)} · ⚪ {st.get('unverified', 0)})")
    L.append("🟢 Confirmed — подтверждено первоисточником · 🟡 Possible — нужна проверка · "
             "⚪ Unverified — не подтверждено")

    # 1 ------------------------------------------------------------------------------------
    L += ["", "<b>1. Основные сведения о номере</b>"]
    L.append(f"Формат E.164: <code>{e(n.e164)}</code> · национальный: <code>{e(n.national)}</code>")
    for name in ("Корректность", "Страна", "Тип номера", "Регион нумерации",
                 "Регион нумерации (реестр Минцифры)", "Часовой пояс"):
        f = n.fact(name)
        if f:
            L += _fact(f)
    L.append("<i>Регион нумерации — это привязка диапазона номеров, а не местоположение абонента.</i>")

    # 2 ------------------------------------------------------------------------------------
    L += ["", "<b>2. Информация об операторе</b>"]
    ops = [f for f in n.facts if f.name.startswith("Оператор")]
    if ops:
        for f in ops:
            L += _fact(f)
    else:
        L.append("⚪ Оператор по открытым данным нумерации не определён.")
    L.append("<i>Номер мог быть перенесён к другому оператору (MNP).</i>")

    # 3 ------------------------------------------------------------------------------------
    mentions = [f for f in report.findings if f.role != SubjectRole.ORGANIZATION
                and f.category != Category.SCAM_REPORT]
    L += ["", "<b>3. Публичные упоминания</b>"]
    L += _list(mentions, "Публичных упоминаний с точным совпадением номера не найдено.")

    # 4 ------------------------------------------------------------------------------------
    orgs = [f for f in report.findings if f.role == SubjectRole.ORGANIZATION]
    L += ["", "<b>4. Публичные бизнес-контакты</b>"]
    L += _list(orgs, "Организаций, публикующих этот номер, не найдено.", show_role=False)
    biz_geo = [g for g in report.geo if g.name.startswith("Регион бизнеса")]
    for g in biz_geo:
        L += _fact(g)

    # 5 ------------------------------------------------------------------------------------
    rep = report.reputation
    L += ["", "<b>5. Репутация номера</b>"]
    if rep:
        icon = {"high": "🔴", "medium": "🟠", "low": "🟡", "clean": "🟢"}.get(rep.level, "⚪")
        L.append(f"{icon} <b>{e(rep.label)}</b> — {e(rep.summary)}")
        for s in rep.signals:
            ev = f" [{', '.join(s.evidence[:8])}]" if s.evidence else ""
            L.append(f"  {s.confidence.icon} {e(s.text)}{e(ev)}")
    L += _list(report.by_category(Category.SCAM_REPORT), "Страниц с отзывами о номере не найдено.")

    # 6 ------------------------------------------------------------------------------------
    L += ["", "<b>6. Возможные признаки повторного использования</b>"]
    for s in report.reuse_signals:
        ev = f" [{', '.join(s.evidence[:8])}]" if s.evidence else ""
        L.append(f"{s.confidence.icon} {e(s.text)}{e(ev)}")
    L.append("<i>Текущий владелец, прежний пользователь, автор упоминания и организация — разные "
             "субъекты; без доказательств они не объединяются.</i>")

    # 7 ------------------------------------------------------------------------------------
    L += ["", "<b>7. Источники и ссылки</b>"]
    seen = set()
    for f in n.facts:
        if f.url and f.source_name not in seen:
            seen.add(f.source_name)
            L.append(f"• {_a(f.url, f.source_name)} — данные нумерации")
    for f in report.findings[:20]:
        L.append(f"• {f.confidence.icon} [{e(f.id)}] {_a(f.url, f.source_name)} — {e(f.category.label)}, "
                 f"{f.discovered_at:%Y-%m-%d}")
    if len(report.findings) > 20:
        L.append(f"<i>…ещё {len(report.findings) - 20} — в файле отчёта.</i>")
    if report.providers_used:
        L.append("Поиск: " + e(", ".join(report.providers_used)))

    # 8 ------------------------------------------------------------------------------------
    L += ["", "<b>8. Ограничения проверки</b>"]
    L += [f"• {e(x)}" for x in report.limitations]

    # 9 ------------------------------------------------------------------------------------
    L += ["", "<b>9. Рекомендации перед покупкой</b>"]
    L += [f"{i}. {e(x)}" for i, x in enumerate(report.recommendations, 1)]
    return "\n".join(L)


def split(text: str, limit: int = LIMIT) -> list[str]:
    """Split on line boundaries, preferring section starts, keeping each part ≤ limit."""
    parts: list[str] = []
    cur: list[str] = []
    size = 0
    for line in text.split("\n"):
        if len(line) > limit:  # a single giant line: cut it at a safe place (no open tags)
            line = re.sub(r"<[^>]+>", "", line)[: limit - 1] + "…"
        starts_section = line.startswith("<b>") and line[3:4].isdigit()
        if cur and (size + len(line) + 1 > limit or (starts_section and size > limit * 0.6)):
            parts.append("\n".join(cur).strip("\n"))
            cur, size = [], 0
        cur.append(line)
        size += len(line) + 1
    if cur:
        parts.append("\n".join(cur).strip("\n"))
    return [p for p in parts if p.strip()]


def to_plain(text: str) -> str:
    """Telegram HTML → plain text for the console."""
    text = re.sub(r'<a href="([^"]*)">(.*?)</a>', lambda m: f"{m[2]} \x00{m[1]}\x01", text)
    text = re.sub(r"<[^>]+>", "", text)
    return html.unescape(text.replace("\x00", "(").replace("\x01", ")"))


__all__ = ["render", "split", "to_plain", "Confidence"]
