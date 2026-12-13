from phoneintel.models import Category


def test_classify(catalog):
    c = catalog.classify
    assert c("https://www.avito.ru/moskva/telefony/123") == Category.CLASSIFIED
    assert c("https://m.olx.ua/d/obyavlenie/x") == Category.CLASSIFIED
    assert c("https://neberitrubku.ru/nomer-telefona/89161234567") == Category.SCAM_REPORT
    assert c("https://2gis.ru/moscow/firm/1") == Category.BUSINESS
    assert c("https://yandex.ru/maps/org/firma/123") == Category.BUSINESS
    assert c("https://yandex.ru/search/?text=x") == Category.MENTION
    assert c("https://hh.ru/resume/abc") == Category.PROFILE
    assert c("https://example.com/forum/topic/5") == Category.FORUM
    assert c("https://shop.example.com/contacts") == Category.MENTION


def test_blocklist(catalog):
    assert catalog.is_blocked("https://www.truecaller.com/search/ru/79161234567")
    assert catalog.is_blocked("https://radaris.ru/x")
    assert catalog.is_blocked("https://example.com/x", "Пробив по номеру телефона бесплатно")
    assert catalog.is_blocked("https://example.com/x", "", "слитая база клиентов")
    assert not catalog.is_blocked("https://2gis.ru/moscow/firm/1", "Кафе Ромашка")


def test_scam_levels(catalog):
    assert catalog.scam_level("Это мошенники, звонят от банка") == "high"
    assert catalog.scam_level("постоянный спам") == "medium"
    assert catalog.scam_level("рекламный опрос") == "low"
    assert catalog.scam_level("доставка пиццы") == ""


def test_org_markers_whole_word(catalog):
    assert catalog.looks_like_organization('ООО "Ромашка" — контакты')
    assert catalog.looks_like_organization("Acme Ltd")
    assert not catalog.looks_like_organization("КАОС и ПАОЛО")  # no whole-word АО/ПАО
