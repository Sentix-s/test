from phoneintel.matching import find_number, search_variants, tel_link_matches

E = "+79161234567"


def test_variants():
    v = search_variants(E, "RU")
    assert v[0] == E
    assert "89161234567" in v and "+7 916 123-45-67" in v and "79161234567" in v


def test_exact_in_various_spellings():
    for text in ["Звоните: 8 (916) 123-45-67", "тел. +7 916 123 45 67!", "89161234567",
                 "WhatsApp +7-916-123-45-67", "контакт 7 916 1234567"]:
        assert find_number(text, E, "RU").found, text


def test_lookalikes_are_not_matches():
    for text in ["+7 916 123-45-68", "8 (916) 123-45-76", "+7 916 123-45-69 и 8 916 123 45 60"]:
        r = find_number(text, E, "RU")
        assert not r.found, text
        assert r.lookalikes, text


def test_longer_number_containing_ours_is_not_a_match():
    r = find_number("ИНН 891612345671", E, "RU")
    assert not r.found


def test_tel_links():
    assert tel_link_matches("tel:+79161234567", E, "RU")
    assert tel_link_matches("tel:8-916-123-45-67", E, "RU")
    assert tel_link_matches("tel:%2B79161234567", E, "RU")
    assert not tel_link_matches("tel:+79161234568", E, "RU")
