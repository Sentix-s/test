import httpx
import pytest

from phoneintel.search import BraveSearch, GoogleCSE, SearchError


def client(handler):
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


async def test_brave_parsing():
    seen = {}

    def h(req):
        seen["token"] = req.headers.get("X-Subscription-Token")
        seen["q"] = req.url.params["q"]
        return httpx.Response(200, json={"web": {"results": [
            {"title": "<strong>8916</strong> отзывы", "url": "https://a.example/1",
             "description": "Звонили с <strong>+7 916 123-45-67</strong> &amp; молчат",
             "page_age": "2022-01-02T00:00:00"},
            {"title": "no url"}]}})
    res = await BraveSearch("KEY", client(h)).search('"+79161234567"')
    assert seen == {"token": "KEY", "q": '"+79161234567"'}
    assert len(res) == 1
    r = res[0]
    assert r.title == "8916 отзывы" and "& молчат" in r.snippet and "<strong>" not in r.snippet
    assert r.published.isoformat() == "2022-01-02" and r.provider == "Brave Search API"


async def test_google_parsing():
    def h(req):
        assert req.url.params["cx"] == "CX" and req.url.params["key"] == "K"
        return httpx.Response(200, json={"items": [{
            "title": "Контакты", "link": "https://b.example/c", "snippet": "тел. 8 916 123-45-67",
            "pagemap": {"metatags": [{"article:published_time": "2020-05-06T10:00:00Z"}]}}]})
    res = await GoogleCSE("K", "CX", client(h)).search("q")
    assert res[0].url == "https://b.example/c" and res[0].published.isoformat() == "2020-05-06"


@pytest.mark.parametrize("status", [401, 403, 429, 500])
async def test_errors(status):
    with pytest.raises(SearchError):
        await BraveSearch("K", client(lambda r: httpx.Response(status))).search("q")
