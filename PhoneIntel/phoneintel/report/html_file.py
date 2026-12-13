"""The full report as a standalone HTML file (sent with the Telegram message)."""
from __future__ import annotations

import html
import json

from ..models import Category, Report, SubjectRole

e = lambda s: html.escape(str(s or ""))  # noqa: E731

CSS = """
body{font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:0;background:#f4f5f7;color:#1b1f24}
main{max-width:880px;margin:0 auto;padding:24px 16px 48px}
h1{font-size:22px;letter-spacing:.04em;margin:0 0 4px}
h2{font-size:17px;margin:28px 0 10px;padding-bottom:6px;border-bottom:1px solid #d9dde3}
.num{font:600 20px ui-monospace,Consolas,monospace}
.muted{color:#5d6670;font-size:13px}
.card{background:#fff;border:1px solid #e1e4e8;border-radius:10px;padding:12px 14px;margin:8px 0}
.badge{display:inline-block;font-size:12px;font-weight:600;border-radius:999px;padding:1px 9px;margin-right:6px}
.confirmed{background:#dcf5e3;color:#11602b}.possible{background:#fff3c9;color:#7a5800}
.unverified{background:#eceef1;color:#4b535c}
table{border-collapse:collapse;width:100%;background:#fff;font-size:13px}
td,th{border:1px solid #e1e4e8;padding:6px 8px;text-align:left;vertical-align:top}
a{color:#0b5cad;word-break:break-word}
"""


def _badge(conf) -> str:
    return f'<span class="badge {conf.value}">{conf.label}</span>'


def render_html(report: Report) -> str:
    n = report.number
    H = [f"<!DOCTYPE html><html lang='ru'><head><meta charset='utf-8'>"
         f"<meta name='viewport' content='width=device-width,initial-scale=1'>"
         f"<title>Phone Intelligence Report {e(n.e164)}</title><style>{CSS}</style></head><body><main>",
         "<h1>PHONE INTELLIGENCE REPORT</h1>",
         f"<div class='num'>{e(n.international or n.raw_input)}</div>",
         f"<div class='muted'>Проверка {report.started_at:%Y-%m-%d %H:%M} UTC · "
         f"поиск: {e(', '.join(report.providers_used) or 'не настроен')}</div>"]
    if n.error:
        H.append(f"<p>{e(n.error)}</p></main></body></html>")
        return "".join(H)

    def fact_card(f) -> str:
        src = f"<a href='{e(f.url)}'>{e(f.source_name)}</a>" if f.url else e(f.source_name)
        return (f"<div class='card'>{_badge(f.confidence)}<b>{e(f.name)}:</b> {e(f.value)}"
                f"<div class='muted'>{e(f.reason)} · {src}</div></div>")

    def finding_card(f) -> str:
        return (
            f"<div class='card'>{_badge(f.confidence)}<b>[{e(f.id)}]</b> "
            f"<a href='{e(f.url)}'>{e(f.title or f.url)}</a>"
            f"<div class='muted'>{e(f.source_name)} · {e(f.category.label)} · роль: {e(f.role.label)}"
            f" · обнаружено {f.discovered_at:%Y-%m-%d %H:%M} UTC"
            f"{' · опубликовано ' + f.published.isoformat() if f.published else ''}</div>"
            + (f"<div>🏢 {e(f.organization)}{' — ' + e(f.business_region) if f.business_region else ''}</div>"
               if f.organization else "")
            + f"<p>«{e(f.summary)}»</p>"
            f"<div class='muted'>Почему связано с номером: {e(f.reason)}"
            f"{' · совпадение: «' + e(f.matched_text) + '»' if f.matched_text else ''}"
            f" · поиск: {e(f.provider)} {e(f.query)}</div></div>")

    def section(title: str, items: list[str], empty: str) -> None:
        H.append(f"<h2>{title}</h2>")
        H.extend(items or [f"<p class='muted'>{e(empty)}</p>"])

    biz_geo = [g for g in report.geo if g.name.startswith("Регион бизнеса")]
    section("1. Основные сведения о номере",
            [f"<div class='card'><b>E.164:</b> {e(n.e164)} · <b>национальный:</b> {e(n.national)}</div>"]
            + [fact_card(f) for f in n.facts if not f.name.startswith("Оператор")], "")
    section("2. Информация об операторе",
            [fact_card(f) for f in n.facts if f.name.startswith("Оператор")],
            "Оператор по открытым данным нумерации не определён.")
    section("3. Публичные упоминания",
            [finding_card(f) for f in report.findings if f.role != SubjectRole.ORGANIZATION
             and f.category != Category.SCAM_REPORT],
            "Публичных упоминаний с точным совпадением номера не найдено.")
    section("4. Публичные бизнес-контакты",
            [finding_card(f) for f in report.findings if f.role == SubjectRole.ORGANIZATION]
            + [fact_card(g) for g in biz_geo],
            "Организаций, публикующих этот номер, не найдено.")
    rep = report.reputation
    H.append(f"<h2>5. Репутация номера: {e(rep.label) if rep else 'нет данных'}</h2>")
    if rep:
        H.append(f"<p>{e(rep.summary)}</p><ul>")
        H += [f"<li>{_badge(s.confidence)}{e(s.text)} <span class='muted'>{e(', '.join(s.evidence))}</span></li>"
              for s in rep.signals]
        H.append("</ul>")
    H += [finding_card(f) for f in report.findings if f.category == Category.SCAM_REPORT]
    H.append("<h2>6. Возможные признаки повторного использования</h2><ul>")
    H += [f"<li>{_badge(s.confidence)}{e(s.text)} <span class='muted'>{e(', '.join(s.evidence))}</span></li>"
          for s in report.reuse_signals]
    H.append("</ul>")
    H.append(f"<h2>7. Источники и ссылки ({len(report.findings)})</h2><ul>")
    seen = set()
    for f in n.facts:
        if f.url and f.source_name not in seen:
            seen.add(f.source_name)
            H.append(f"<li><a href='{e(f.url)}'>{e(f.source_name)}</a> — данные нумерации</li>")
    H += [f"<li>{_badge(f.confidence)}[{e(f.id)}] <a href='{e(f.url)}'>{e(f.url)}</a> "
          f"<span class='muted'>{e(f.category.label)}, обнаружено {f.discovered_at:%Y-%m-%d}</span></li>"
          for f in report.findings]
    H.append("</ul>")

    H.append("<h2>8. Ограничения проверки</h2><ul>")
    H += [f"<li>{e(x)}</li>" for x in report.limitations]
    H.append("</ul><h2>9. Рекомендации перед покупкой</h2><ol>")
    H += [f"<li>{e(x)}</li>" for x in report.recommendations]
    H.append("</ol><p class='muted'>Отчёт составлен только по публичным источникам и официальным API. "
             "Текущий владелец, прежний пользователь, автор упоминания и организация — разные субъекты "
             "и не объединяются без доказательств.</p></main></body></html>")
    return "".join(H)


def render_json(report: Report) -> str:
    return json.dumps(report.to_dict(), ensure_ascii=False, indent=2)
