import re

from phoneintel.config import Settings
from phoneintel.engine import Engine
from phoneintel.models import Category, Confidence, Finding, Report, SubjectRole, Verification
from phoneintel.numbering import analyze
from phoneintel.report import render, render_html, render_json, split, to_plain
from phoneintel.analysis import reputation, reuse_signals, limitations, recommendations, geography


def make_report(n_findings=3, title="Title"):
    info = analyze("+79161234567")
    fs = []
    for i in range(n_findings):
        fs.append(Finding(
            source_name="site.example", url=f"https://site.example/p/{i}?a=1&b=2", title=title,
            summary="Звонили с 8 916 123-45-67 " * 3, category=Category.FORUM, role=SubjectRole.MENTIONER,
            confidence=[Confidence.CONFIRMED, Confidence.POSSIBLE, Confidence.UNVERIFIED][i % 3],
            reason="точное совпадение", verification=Verification.PAGE_TEXT, id=f"S{i + 1}"))
    rep = Report(number=info, findings=fs, providers_used=["Fake"])
    rep.reputation = reputation(fs, True)
    rep.reuse_signals = reuse_signals(fs, 12)
    rep.geo = geography(info, fs)
    rep.limitations = limitations(providers=["Fake"], missing_providers=[], fetch_pages=True, robots_skipped=1,
                                  fetch_failed=0, blocked=0, lookalikes=0, absent=0, search_errors=[],
                                  registry_loaded=False, region="RU")
    rep.recommendations = recommendations(info, rep.reputation, rep.reuse_signals, fs)
    rep.stats = {"findings": len(fs), "confirmed": 1, "possible": 1, "unverified": 1}
    return rep


def test_all_nine_sections():
    text = render(make_report())
    assert text.startswith("<b>📱 PHONE INTELLIGENCE REPORT</b>")
    for i, name in enumerate(["Основные сведения о номере", "Информация об операторе", "Публичные упоминания",
                              "Публичные бизнес-контакты", "Репутация номера",
                              "Возможные признаки повторного использования", "Источники и ссылки",
                              "Ограничения проверки", "Рекомендации перед покупкой"], 1):
        assert f"<b>{i}. {name}</b>" in text


def test_every_finding_has_source_date_and_confidence():
    text = render(make_report())
    for i in (1, 2, 3):
        block = text.split(f"[S{i}]</b>", 1)[1].split("\n🟢", 1)[0]
        assert "site.example" in block and "обнаружено" in block
        assert any(c.label in block for c in Confidence)


def test_escaping():
    text = render(make_report(1, title='<script>alert(1)</script> & "x"'))
    assert "<script>" not in text
    assert "&lt;script&gt;" in text
    assert 'href="https://site.example/p/0?a=1&amp;b=2"' in text


def _balanced(part):
    for tag in ("b", "i", "a", "code"):
        assert len(re.findall(rf"<{tag}[ >]", part)) == part.count(f"</{tag}>"), (tag, part[:200])


def test_split_respects_limit_and_tags():
    text = render(make_report(40, title="Очень длинный заголовок " * 5))
    parts = split(text)
    assert len(parts) > 1
    for p in parts:
        assert len(p) <= 3900
        _balanced(p)
    assert "".join(parts).replace("\n", "") == text.replace("\n", "")


def test_plain_and_files():
    rep = make_report()
    plain = to_plain(render(rep))
    assert "<b>" not in plain and "(https://site.example/p/0?a=1&b=2)" in plain
    html = render_html(rep)
    assert html.startswith("<!DOCTYPE html>") and "PHONE INTELLIGENCE REPORT" in html
    assert '"e164": "+79161234567"' in render_json(rep)


async def test_report_from_engine_without_search(web):
    eng = Engine(Settings(), providers=[], fetcher=web.fetcher())
    rep = await eng.check("+79161234567")
    for p in split(render(rep)):
        _balanced(p)
