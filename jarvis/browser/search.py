"""Searching the web and reading results *inside* JARVIS (not in the browser), plus weather.

* Web search: DuckDuckGo's HTML endpoint, Bing as a fallback (no API keys).
* Weather: Open-Meteo (free, no key) - exact numbers instead of scraping weather sites,
  which mostly render their data with JavaScript and are unreadable without a browser.
"""

from __future__ import annotations

import html as _html
import logging
import re
from dataclasses import dataclass
from typing import Any
from urllib.parse import parse_qs, unquote, urlparse

import httpx

from jarvis.browser.web import UA

log = logging.getLogger(__name__)


@dataclass
class SearchResult:
    title: str
    url: str
    snippet: str


def _clean(fragment: str) -> str:
    text = re.sub(r"<[^>]+>", "", _html.unescape(re.sub(r"<[^>]+>", "", fragment)))  # tags raw or escaped
    return re.sub(r"\s+", " ", text).strip()


def parse_duckduckgo(page: str, limit: int = 8) -> list[SearchResult]:
    out: list[SearchResult] = []
    blocks = re.split(r'<div[^>]+class="[^"]*\bresult\b[^"]*"', page)[1:]
    for b in blocks:
        a = re.search(r'<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>(.*?)</a>', b, re.S)
        if not a:
            continue
        href = _html.unescape(a.group(1))
        if "uddg=" in href:  # DuckDuckGo redirect link
            href = unquote(parse_qs(urlparse(href if href.startswith("http") else "https:" + href).query)["uddg"][0])
        if "duckduckgo.com/y.js" in href or not href.startswith("http"):
            continue  # ads
        snip = re.search(r'class="[^"]*result__snippet[^"]*"[^>]*>(.*?)</(?:a|div)>', b, re.S)
        out.append(SearchResult(_clean(a.group(2)), href, _clean(snip.group(1)) if snip else ""))
        if len(out) >= limit:
            break
    return out


def parse_bing(page: str, limit: int = 8) -> list[SearchResult]:
    out: list[SearchResult] = []
    for b in re.findall(r'<li class="b_algo"(.*?)</li>', page, re.S):
        a = re.search(r'<h2[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', b, re.S)
        if not a or not a.group(1).startswith("http"):
            continue
        p = re.search(r"<p[^>]*>(.*?)</p>", b, re.S)
        out.append(SearchResult(_clean(a.group(2)), _html.unescape(a.group(1)), _clean(p.group(1)) if p else ""))
        if len(out) >= limit:
            break
    return out


def search(query: str, limit: int = 6, timeout: float = 15.0) -> list[SearchResult]:
    headers = {"User-Agent": UA, "Accept-Language": "ru-RU,ru;q=0.9,en;q=0.8"}
    errors = []
    try:
        r = httpx.post("https://html.duckduckgo.com/html/", data={"q": query, "kl": "ru-ru"}, headers=headers,
                       timeout=timeout, follow_redirects=True)
        if r.status_code == 200:
            results = parse_duckduckgo(r.text, limit)
            if results:
                return results
        errors.append(f"duckduckgo HTTP {r.status_code}")
    except httpx.HTTPError as exc:
        errors.append(f"duckduckgo {exc}")
    try:
        r = httpx.get("https://www.bing.com/search", params={"q": query, "setlang": "ru"}, headers=headers,
                      timeout=timeout, follow_redirects=True, cookies={"SRCHHPGUSR": "ADLT=OFF"})
        r.raise_for_status()
        results = parse_bing(r.text, limit)
        if results:
            return results
        errors.append("bing: no results parsed")
    except httpx.HTTPError as exc:
        errors.append(f"bing {exc}")
    log.warning("Web search failed: %s", errors)
    raise OSError("Поиск в интернете недоступен: " + "; ".join(errors))


def read_page(url: str, max_chars: int = 6000) -> tuple[str, str]:
    """(title, text) of a web page, PDF, Wikipedia article or YouTube video subtitles."""
    from jarvis.knowledge.extract import read_url

    doc = read_url(url)
    text = re.sub(r"\n{3,}", "\n\n", doc.text).strip()
    if len(text) > max_chars:
        text = text[:max_chars].rsplit(" ", 1)[0] + " …[дальше обрезано]"
    return doc.title, text


# ------------------------------------------------------------------ weather

WMO_RU = {
    0: "ясно", 1: "преимущественно ясно", 2: "переменная облачность", 3: "пасмурно", 45: "туман",
    48: "изморозь и туман", 51: "слабая морось", 53: "морось", 55: "сильная морось", 56: "ледяная морось",
    57: "сильная ледяная морось", 61: "небольшой дождь", 63: "дождь", 65: "сильный дождь", 66: "ледяной дождь",
    67: "сильный ледяной дождь", 71: "небольшой снег", 73: "снег", 75: "сильный снег", 77: "снежная крупа",
    80: "кратковременный дождь", 81: "ливень", 82: "сильный ливень", 85: "снегопад", 86: "сильный снегопад",
    95: "гроза", 96: "гроза с градом", 99: "сильная гроза с градом",
}


def geocode(place: str, timeout: float = 15.0) -> dict[str, Any]:
    for lang in ("ru", "en"):
        r = httpx.get("https://geocoding-api.open-meteo.com/v1/search", timeout=timeout,
                      params={"name": place, "count": 1, "language": lang, "format": "json"})
        r.raise_for_status()
        results = r.json().get("results") or []
        if results:
            return results[0]
    raise ValueError(f"Не нашёл место «{place}». Попробуй указать город (например, для Кипра — Лимасол).")


def weather(place: str, days: int = 1, timeout: float = 15.0) -> dict[str, Any]:
    loc = geocode(place, timeout)
    days = min(max(days, 1), 7)
    r = httpx.get("https://api.open-meteo.com/v1/forecast", timeout=timeout, params={
        "latitude": loc["latitude"], "longitude": loc["longitude"], "timezone": "auto", "forecast_days": days,
        "wind_speed_unit": "ms",
        "current": "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m",
        "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    })
    r.raise_for_status()
    data = r.json()
    cur = data.get("current", {})
    daily = data.get("daily", {})
    forecast = [
        {"date": d, "conditions": WMO_RU.get(int(code), f"код {code}"), "max_c": tmax, "min_c": tmin,
         "precipitation_chance_percent": rain}
        for d, code, tmax, tmin, rain in zip(daily.get("time", []), daily.get("weather_code", []),
                                             daily.get("temperature_2m_max", []), daily.get("temperature_2m_min", []),
                                             daily.get("precipitation_probability_max", []))
    ]
    return {
        "place": ", ".join(x for x in (loc.get("name"), loc.get("admin1"), loc.get("country")) if x),
        "now": {"temperature_c": cur.get("temperature_2m"), "feels_like_c": cur.get("apparent_temperature"),
                "conditions": WMO_RU.get(int(cur.get("weather_code", -1)), "") if cur else "",
                "humidity_percent": cur.get("relative_humidity_2m"), "wind_m_s": cur.get("wind_speed_10m"),
                "local_time": cur.get("time")},
        "forecast": forecast,
        "source": "Open-Meteo",
    }
