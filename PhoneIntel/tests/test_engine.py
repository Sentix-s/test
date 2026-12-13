from datetime import date

from phoneintel.config import Settings
from phoneintel.engine import Engine, canonical_url
from phoneintel.models import Category, Confidence, SubjectRole
from phoneintel.search.base import SearchError, SearchResult

E = "+79161234567"


class FakeSearch:
    name = "Fake Search"

    def __init__(self, results):
        self.results = results
        self.queries = []

    async def search(self, query, count=10):
        self.queries.append(query)
        return [SearchResult(r.title, r.url, r.snippet, self.name, query, r.published) for r in self.results]


class BrokenSearch:
    name = "Broken"

    async def search(self, query, count=10):
        raise SearchError("Broken: исчерпан лимит запросов")


def R(url, title="", snippet="", published=None):
    return SearchResult(title, url, snippet, "", "", published)


ORG = """<html><head><title>ООО «Ромашка» — контакты</title>
<script type="application/ld+json">{"@type":"Organization","name":"ООО «Ромашка»","telephone":"+7 916 123-45-67",
"address":{"addressLocality":"Тверь","streetAddress":"ул. Секретная, 5"}}</script></head>
<body><a href="tel:+79161234567">+7 916 123-45-67</a></body></html>"""
ORG2 = """<html><head><title>ИП Сидоров — доставка</title></head>
<body><p>Контакты: ИП Сидоров, тел. 8 (916) 123-45-67</p></body></html>"""
FORUM = "<html><head><title>Кто звонил</title></head><body>Звонят с 89161234567 — мошенники, развод!</body></html>"
LOOK = "<html><body>Наш телефон +7 916 123-45-68</body></html>"


def build(web, results, **kw):
    web.add("https://romashka.example/contacts", ORG)
    web.add("https://sidorov.example/", ORG2)
    web.add("https://talk.example/forum/t/1", FORUM)
    web.add("https://other.example/x", LOOK)
    web.add("https://www.avito.ru/robots.txt", "User-agent: *\nDisallow: /", ctype="text/plain")
    settings = Settings(max_queries=3, **kw)
    return Engine(settings, providers=[FakeSearch(results)], fetcher=web.fetcher())


RESULTS = [
    R("https://romashka.example/contacts?utm_source=x", "Ромашка", "контакты"),
    R("https://romashka.example/contacts", "Ромашка", "контакты +7 916 123-45-67"),  # duplicate
    R("https://sidorov.example/", "ИП Сидоров", "", published=date(2018, 6, 1)),
    R("https://talk.example/forum/t/1", "Кто звонил", "мошенники"),
    R("https://www.avito.ru/moskva/123", "Продам шкаф", "Тел. 8 916 123-45-67", published=date(2020, 1, 1)),
    R("https://other.example/x", "похожий", "+7 916 123-45-68"),
    R("https://www.truecaller.com/search/ru/79161234567", "Имя Фамилия", "+79161234567"),
]


async def test_full_pipeline(web):
    eng = build(web, RESULTS)
    rep = await eng.check("8 916 123-45-67")
    await eng.aclose()
    by_url = {canonical_url(f.url): f for f in rep.findings}
    assert len(rep.findings) == 4, [f.url for f in rep.findings]
    org = by_url[canonical_url("https://romashka.example/contacts")]
    assert org.confidence == Confidence.CONFIRMED and org.role == SubjectRole.ORGANIZATION
    assert org.business_region == "Тверь"  # no street address anywhere
    assert "Секретная" not in repr(rep.to_dict())
    sid = by_url[canonical_url("https://sidorov.example/")]
    assert sid.role == SubjectRole.ORGANIZATION and sid.confidence == Confidence.POSSIBLE and sid.historical
    forum = by_url[canonical_url("https://talk.example/forum/t/1")]
    assert forum.role == SubjectRole.MENTIONER and forum.scam_signal
    ad = by_url[canonical_url("https://www.avito.ru/moskva/123")]
    assert ad.role == SubjectRole.PREVIOUS_USER and ad.category == Category.CLASSIFIED
    # truecaller was never requested
    assert not any("truecaller" in u for u in web.requested)
    assert not any("avito.ru/moskva" in u for u in web.requested)  # robots.txt respected
    st = rep.stats
    assert st["blocked"] == 1 and st["lookalike"] == 1 and st["robots_skipped"] == 1
    assert [f.id for f in rep.findings] == ["S1", "S2", "S3", "S4"]
    assert rep.findings[0].confidence == Confidence.CONFIRMED  # sorted by confidence
    assert rep.reputation.level == "medium"
    texts = " ".join(s.text for s in rep.reuse_signals)
    assert "ранее публично использовался" in texts and "предыдущий пользователь" in texts
    assert "разных организаций" in texts  # two orgs, listed separately, not merged
    assert any("robots.txt" in x for x in rep.limitations)
    assert any("похожими" in x for x in rep.limitations)
    assert any("приватности" in x for x in rep.limitations)
    geo = [g for g in rep.geo if g.name.startswith("Регион бизнеса")]
    assert len(geo) == 1 and "Тверь" in geo[0].value
    assert rep.recommendations


async def test_no_providers_is_honest(web):
    eng = Engine(Settings(), providers=[], fetcher=web.fetcher())
    rep = await eng.check("+79161234567")
    assert rep.findings == []
    assert rep.reputation.level == "unknown"
    assert "не выполнялся" in rep.reuse_signals[0].text
    assert any("не настроены" in x for x in rep.limitations)


async def test_provider_errors_reported(web):
    eng = Engine(Settings(max_queries=2), providers=[BrokenSearch()], fetcher=web.fetcher())
    rep = await eng.check("+79161234567")
    assert any("исчерпан лимит" in x for x in rep.limitations)
    assert rep.reputation.level == "unknown"


async def test_invalid_number(web):
    eng = Engine(Settings(), providers=[FakeSearch(RESULTS)], fetcher=web.fetcher())
    rep = await eng.check("12")
    assert rep.number.error and rep.findings == []


def test_canonical_url():
    assert canonical_url("http://www.Example.com/a/?utm_source=x&id=5#top") == "https://example.com/a?id=5"
