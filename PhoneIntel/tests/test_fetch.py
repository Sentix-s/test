from phoneintel.fetch import FetchFailure, Page, parse_html

ORG_PAGE = """<html><head><title>ООО «Ромашка» — контакты</title>
<meta property="article:published_time" content="2023-04-05T10:00:00+03:00">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[
 {"@type":"LocalBusiness","name":"ООО «Ромашка»","telephone":"+7 (916) 123-45-67",
  "address":{"@type":"PostalAddress","streetAddress":"ул. Ленина, 1","addressLocality":"Тверь",
  "addressRegion":"Тверская область","addressCountry":"RU"}}]}</script>
<script>var x = "8 916 000 00 00";</script></head>
<body><h1>Контакты</h1><p>Звоните: <a href="tel:+79161234567">+7 916 123-45-67</a></p></body></html>"""


def test_parse_html_extracts_contacts():
    p = parse_html("https://romashka.example/contacts", ORG_PAGE)
    assert p.title == "ООО «Ромашка» — контакты"
    assert p.tel_links == ["tel:+79161234567"]
    assert "8 916 000 00 00" not in p.text  # scripts are not page text
    c = p.contacts[0]
    assert (c.type, c.name, c.locality, c.region, c.country) == (
        "LocalBusiness", "ООО «Ромашка»", "Тверь", "Тверская область", "RU")
    assert not hasattr(c, "street")
    assert p.published.isoformat() == "2023-04-05"


async def test_robots_disallow_is_respected(web):
    web.add("https://shop.example/robots.txt", "User-agent: *\nDisallow: /private", ctype="text/plain")
    web.add("https://shop.example/private/1", "<p>+79161234567</p>")
    f = web.fetcher()
    r = await f.fetch("https://shop.example/private/1")
    assert isinstance(r, FetchFailure) and r.robots
    assert "https://shop.example/private/1" not in web.requested


async def test_robots_for_our_agent(web):
    web.add("https://a.example/robots.txt", "User-agent: PhoneIntelBot\nDisallow: /\n", ctype="text/plain")
    r = await web.fetcher().fetch("https://a.example/page")
    assert isinstance(r, FetchFailure) and r.robots


async def test_robots_server_error_means_disallow(web):
    web.add("https://b.example/robots.txt", "", status=503)
    r = await web.fetcher().fetch("https://b.example/page")
    assert isinstance(r, FetchFailure) and r.robots


async def test_missing_robots_allows_and_reads(web):
    web.add("https://c.example/page", ORG_PAGE)
    r = await web.fetcher().fetch("https://c.example/page")
    assert isinstance(r, Page) and r.tel_links


async def test_refusals_are_not_bypassed(web):
    web.add("https://d.example/page", "captcha", status=403)
    r = await web.fetcher().fetch("https://d.example/page")
    assert isinstance(r, FetchFailure) and "403" in r.reason
    assert web.requested.count("https://d.example/page") == 1


async def test_private_hosts_and_redirects_refused(web):
    f = web.fetcher()
    assert isinstance(await f.fetch("http://127.0.0.1/admin"), FetchFailure)
    assert isinstance(await f.fetch("http://localhost/x"), FetchFailure)
    web.add("https://e.example/go", "", status=302, headers={"location": "http://10.0.0.5/secret"})
    r = await f.fetch("https://e.example/go")
    assert isinstance(r, FetchFailure) and "непубличный" in r.reason
    assert not any("10.0.0.5" in u for u in web.requested)


async def test_redirect_checks_robots_of_target(web):
    web.add("https://f.example/go", "", status=301, headers={"location": "https://g.example/page"})
    web.add("https://g.example/robots.txt", "User-agent: *\nDisallow: /", ctype="text/plain")
    r = await web.fetcher().fetch("https://f.example/go")
    assert isinstance(r, FetchFailure) and r.robots


async def test_binary_content_skipped(web):
    web.add("https://h.example/file.pdf", "%PDF", ctype="application/pdf")
    r = await web.fetcher().fetch("https://h.example/file.pdf")
    assert isinstance(r, FetchFailure)
