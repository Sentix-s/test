import os

import httpx
import pytest

from fake_ollama import text_turn, tool_turn
from jarvis.browser import search
from jarvis.core.errors import ToolError
from jarvis.tools.builtin import pc_tools

DDG = """<div class="results">
<div class="result results_links results_links_deep web-result ">
 <a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.gismeteo.ru%2Fweather-limassol%2F&amp;rut=abc">Погода в &lt;b&gt;Лимасоле&lt;/b&gt;</a>
 <a class="result__snippet" href="x">Сегодня <b>+21</b>, ясно</a>
</div>
<div class="result results_links results_links_deep result--ad ">
 <a class="result__a" href="https://duckduckgo.com/y.js?ad=1">Реклама</a>
</div>
<div class="result results_links web-result ">
 <a class="result__a" href="https://example.com/b">Второй</a>
 <div class="result__snippet">Описание два</div>
</div></div>"""

BING = """<ol><li class="b_algo"><h2><a href="https://ru.wikipedia.org/wiki/Кипр" h="x">Кипр — <strong>Википедия</strong></a></h2>
<div class="b_caption"><p>Остров в Средиземном море.</p></div></li>
<li class="b_algo"><h2><a href="/relative">skip</a></h2></li></ol>"""


def test_parse_duckduckgo():
    r = search.parse_duckduckgo(DDG)
    assert [x.url for x in r] == ["https://www.gismeteo.ru/weather-limassol/", "https://example.com/b"]
    assert r[0].title == "Погода в Лимасоле" and r[0].snippet == "Сегодня +21, ясно" and r[1].snippet == "Описание два"


def test_parse_bing():
    r = search.parse_bing(BING)
    assert len(r) == 1 and r[0].title == "Кипр — Википедия" and r[0].snippet == "Остров в Средиземном море."


def test_unwrap_bing_redirect():
    url = ("https://www.bing.com/ck/a?!&&p=1f29&ptn=3&ver=2&hsh=4&fclid=39be&u=a1aHR0cHM6Ly9vbGxhbWEuY29tL2Rvd25sb2FkL3dpbmRvd3M&ntb=1")
    assert search.unwrap_bing(url) == "https://ollama.com/download/windows"  # real link seen in CI
    assert search.unwrap_bing("https://example.com/x") == "https://example.com/x"


def test_weather_falls_back_to_wttr(monkeypatch):
    monkeypatch.setattr("time.sleep", lambda s: None)

    def fake_get(url, params=None, **kw):
        req = httpx.Request("GET", url)
        if "geocoding" in url:
            return httpx.Response(200, request=req, json={"results": [
                {"name": "Лимасол", "country": "Кипр", "latitude": 34.68, "longitude": 33.04}]})
        if "open-meteo" in url:
            return httpx.Response(503, request=req, text="busy")  # what CI actually got
        return httpx.Response(200, request=req, json={
            "current_condition": [{"temp_C": "20", "FeelsLikeC": "19", "humidity": "55", "windspeedKmph": "18",
                                   "lang_ru": [{"value": "Солнечно"}]}],
            "weather": [{"date": "2026-12-01", "maxtempC": "22", "mintempC": "14",
                         "hourly": [{"chanceofrain": "10", "lang_ru": [{"value": "Ясно"}]}]}]})
    monkeypatch.setattr(httpx, "get", fake_get)
    w = search.weather("Лимасол")
    assert w["source"] == "wttr.in" and w["now"]["temperature_c"] == 20.0 and w["now"]["wind_m_s"] == 5.0
    assert w["place"] == "Лимасол, Кипр" and w["forecast"][0]["conditions"] == "Ясно"


def test_search_falls_back_to_bing(monkeypatch):
    monkeypatch.setattr(httpx, "post", lambda *a, **k: httpx.Response(202, text="anomaly", request=httpx.Request("POST", "https://x")))
    monkeypatch.setattr(httpx, "get", lambda *a, **k: httpx.Response(200, text=BING, request=httpx.Request("GET", "https://x")))
    assert search.search("кипр")[0].url.startswith("https://ru.wikipedia.org")


def test_weather_tool(monkeypatch):
    def fake_get(url, params=None, **kw):
        req = httpx.Request("GET", url)
        if "geocoding" in url:
            return httpx.Response(200, request=req, json={"results": [
                {"name": "Лимасол", "country": "Кипр", "latitude": 34.68, "longitude": 33.04}]})
        assert params["latitude"] == 34.68 and params["forecast_days"] == 2
        return httpx.Response(200, request=req, json={
            "current": {"time": "2026-12-01T14:00", "temperature_2m": 21.4, "apparent_temperature": 20.1,
                        "relative_humidity_2m": 60, "weather_code": 1, "wind_speed_10m": 3.2},
            "daily": {"time": ["2026-12-01", "2026-12-02"], "weather_code": [1, 63], "temperature_2m_max": [22, 19],
                      "temperature_2m_min": [14, 13], "precipitation_probability_max": [5, 80]}})
    monkeypatch.setattr(httpx, "get", fake_get)
    w = pc_tools.get_weather("Кипр, Лимасол", days=2)
    assert w["place"] == "Лимасол, Кипр" and w["now"]["temperature_c"] == 21.4
    assert w["now"]["conditions"] == "преимущественно ясно" and w["forecast"][1]["conditions"] == "дождь"

    monkeypatch.setattr(httpx, "get", lambda url, params=None, **kw: httpx.Response(
        200, request=httpx.Request("GET", url), json={}))
    with pytest.raises(ToolError, match="Не нашёл место"):
        pc_tools.get_weather("Атлантида")


def test_look_up_online_reads_pages(monkeypatch):
    monkeypatch.setattr(search, "search", lambda q, limit=6: [search.SearchResult("A", "https://a.example", "a"),
                                                              search.SearchResult("B", "https://b.example", "b"),
                                                              search.SearchResult("C", "https://c.example", "c")])

    def fake_read(url, max_chars=6000):
        if "a.example" in url:
            raise ValueError("сайт не пускает")
        return url, f"текст {url}"
    monkeypatch.setattr(search, "read_page", fake_read)
    out = pc_tools.look_up_online("вопрос")
    assert [p["url"] for p in out["read_pages"]] == ["https://b.example", "https://c.example"]  # skipped the blocked one


def test_agent_reads_weather_aloud(app, fake_ollama, monkeypatch):
    monkeypatch.setattr(search, "weather", lambda place, days=1: {"place": "Лимасол, Кипр",
                        "now": {"temperature_c": 21, "conditions": "ясно"}, "forecast": []})
    fake_ollama.turns = [tool_turn("get_weather", {"place": "Лимасол"}),
                         text_turn("В Лимасоле сейчас плюс двадцать один и ясно, сэр.")]
    events = list(app.ask(app.conversations.create(), "Зачитай погоду на Кипре"))
    assert events[-1].text.startswith("В Лимасоле")
    assert "get_weather" in fake_ollama.chat_requests()[0]["messages"][0]["content"]  # prompt points to the tool


# ------------------------------------------------------------------ live (CI on Windows)

live = pytest.mark.skipif(os.environ.get("JARVIS_TEST_NET") != "1", reason="set JARVIS_TEST_NET=1")


@live
def test_real_weather_cyprus():
    w = search.weather("Лимасол", days=3)
    print(w)
    assert "Кипр" in w["place"] or "Cyprus" in w["place"]
    assert isinstance(w["now"]["temperature_c"], (int, float)) and len(w["forecast"]) == 3


@live
def test_real_search_and_read():
    results = search.search("Ollama local LLM")
    print([(r.title, r.url) for r in results])
    assert results and all(r.url.startswith("http") and "bing.com/ck/" not in r.url for r in results)
    out = pc_tools.look_up_online("python list comprehension tutorial")
    print([p["url"] for p in out["read_pages"]])
    assert out["read_pages"] and len(out["read_pages"][0]["text"]) > 300
