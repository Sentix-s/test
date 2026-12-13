from datetime import date

from phoneintel.accuracy import Rejection, assess
from phoneintel.fetch import FetchFailure, Page, StructuredContact
from phoneintel.models import Category, Confidence, SubjectRole, Verification
from phoneintel.search.base import SearchResult

E = "+79161234567"


def run(result, page, catalog, cutoff):
    return assess(result, page, e164=E, region="RU", catalog=catalog, historical_before=cutoff)


def sr(url, title="", snippet="", published=None):
    return SearchResult(title=title, url=url, snippet=snippet, provider="Fake", query='"x"', published=published)


def test_organization_structured_is_confirmed(catalog, cutoff):
    page = Page(url="https://romashka.example/contacts", title="ООО Ромашка — контакты",
                text="Звоните +7 916 123-45-67", tel_links=["tel:+79161234567"],
                contacts=[StructuredContact("Organization", "ООО Ромашка", "+79161234567",
                                            "Тверь", "Тверская область", "RU")])
    f = run(sr(page.url, "Ромашка", "контакты"), page, catalog, cutoff)
    assert f.confidence == Confidence.CONFIRMED
    assert f.role == SubjectRole.ORGANIZATION
    assert f.verification == Verification.STRUCTURED
    assert f.organization == "ООО Ромашка"
    assert f.business_region == "Тверь, Тверская область, RU"
    assert f.reason and f.source_name == "romashka.example" and f.discovered_at


def test_person_schema_never_gives_location(catalog, cutoff):
    page = Page(url="https://blog.example/about", title="Обо мне", text="тел. 89161234567",
                contacts=[StructuredContact("Person", "Иван", "+79161234567", "Тверь", "", "RU")])
    f = run(sr(page.url), page, catalog, cutoff)
    assert f.role == SubjectRole.SELF_DECLARED
    assert f.business_region == "" and f.organization == ""


def test_forum_mention_is_possible_and_a_mentioner(catalog, cutoff):
    page = Page(url="https://forum.example/topic/1", title="Кто звонил?",
                text="Мне звонили с 8 916 123-45-67, мошенники!")
    f = run(sr(page.url), page, catalog, cutoff)
    assert f.category == Category.FORUM
    assert f.role == SubjectRole.MENTIONER
    assert f.confidence == Confidence.POSSIBLE
    assert f.scam_signal and f.scam_level == "high"


def test_scam_site_with_tel_link_is_still_possible(catalog, cutoff):
    page = Page(url="https://neberitrubku.ru/nomer-telefona/89161234567", title="89161234567 — отзывы",
                text="спам, звонят каждый день", tel_links=["tel:89161234567"])
    f = run(sr(page.url), page, catalog, cutoff)
    assert f.confidence == Confidence.POSSIBLE and f.role == SubjectRole.MENTIONER
    assert "не проверено" in f.reason


def test_snippet_only_when_robots_forbid(catalog, cutoff):
    fail = FetchFailure("https://www.avito.ru/x", "сайт запрещает автоматическое чтение (robots.txt)", robots=True)
    f = run(sr(fail.url, "Продам диван", "Тел. 8 916 123-45-67"), fail, catalog, cutoff)
    assert f.verification == Verification.SNIPPET
    assert f.confidence == Confidence.POSSIBLE
    assert f.role == SubjectRole.ADVERTISER
    assert "robots.txt" in f.reason


def test_engine_only_is_unverified(catalog, cutoff):
    fail = FetchFailure("https://x.example/a", "сайт отказал в доступе (403)")
    f = run(sr(fail.url, "Какая-то страница", "без номера"), fail, catalog, cutoff)
    assert f.confidence == Confidence.UNVERIFIED and f.verification == Verification.ENGINE_ONLY


def test_removed_from_page_is_unverified_previous_user(catalog, cutoff):
    page = Page(url="https://board.example/ad/1", title="Объявление снято", text="Объявление снято с публикации")
    f = run(sr(page.url, "Продам велосипед", "звоните 89161234567"), page, catalog, cutoff)
    assert f.confidence == Confidence.UNVERIFIED
    assert f.role == SubjectRole.PREVIOUS_USER
    assert "удалён" in f.reason


def test_old_classified_is_possible_previous_user(catalog, cutoff):
    fail = FetchFailure("https://www.avito.ru/x", "robots", robots=True)
    f = run(sr(fail.url, "Продам", "+7 916 123-45-67", published=date(2019, 3, 1)), fail, catalog, cutoff)
    assert f.historical and f.role == SubjectRole.PREVIOUS_USER
    assert "2019-03-01" in f.reason


def test_lookalike_rejected(catalog, cutoff):
    page = Page(url="https://x.example/a", title="t", text="Тел. +7 916 123-45-68")
    r = run(sr(page.url), page, catalog, cutoff)
    assert isinstance(r, Rejection) and r.kind == "lookalike"
    fail = FetchFailure("https://y.example/a", "403")
    r = run(sr(fail.url, "t", "8 916 123 45 69"), fail, catalog, cutoff)
    assert isinstance(r, Rejection) and r.kind == "lookalike"


def test_page_without_number_rejected(catalog, cutoff):
    page = Page(url="https://x.example/a", title="t", text="ничего")
    r = run(sr(page.url, "t", "ничего"), page, catalog, cutoff)
    assert isinstance(r, Rejection) and r.kind == "absent"


def test_blocked_sources_rejected(catalog, cutoff):
    r = run(sr("https://www.truecaller.com/search/ru/79161234567", "Иван", "+79161234567"), None, catalog, cutoff)
    assert isinstance(r, Rejection) and r.kind == "blocked"
    r = run(sr("https://probiv.example/x", "Пробив номера", "+79161234567"), None, catalog, cutoff)
    assert isinstance(r, Rejection) and r.kind == "blocked"
