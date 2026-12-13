from phoneintel.models import Confidence
from phoneintel.numbering import RuRegistry, analyze

import pytest


@pytest.mark.parametrize("raw", ["+79219876543", "89219876543", "79219876543", "+7 (921) 987-65-43",
                                 "8 921 987 65 43"])
def test_formats_parse_to_same_number(raw):
    info = analyze(raw)
    assert info.e164 == "+79219876543"
    assert info.is_valid and info.region_code == "RU"
    assert info.number_type == "мобильный"


def test_facts_have_source_and_confidence():
    info = analyze("+79219876543")
    names = {f.name for f in info.facts}
    assert {"Корректность", "Страна", "Тип номера"} <= names
    op = info.fact("Оператор (выделение диапазона)")
    assert op and op.value == "МегаФон"
    # operator by range is never "confirmed" for the current operator: MNP
    assert op.confidence == Confidence.POSSIBLE and "MNP" in op.reason
    assert all(f.source_name and f.reason for f in info.facts)


def test_foreign_and_landline():
    info = analyze("+44 20 7946 0000")
    assert info.region_code == "GB"
    assert info.fact("Регион нумерации").value == "London"
    assert "не местоположение абонента" in info.fact("Регион нумерации").reason


@pytest.mark.parametrize("raw", ["", "123", "hello", "+0000000000000000000000"])
def test_invalid_inputs(raw):
    info = analyze(raw)
    assert info.error or not info.is_valid


def test_invalid_number_is_reported():
    info = analyze("+7 000 000-00-00")
    assert not info.is_valid
    assert info.fact("Корректность").value != "номер корректен по плану нумерации страны"


CSV = """АВС/ DEF;От;До;Емкость;Оператор;Регион;ИНН
916;0000000;9999999;10000000;ПАО "Мобильные ТелеСистемы";г. Москва и Московская область;7740000076
921;9000000;9999999;1000000;ПАО "МегаФон";г. Санкт-Петербург и Ленинградская область;7812014560
""".encode("cp1251")


def test_ru_registry(tmp_path):
    p = tmp_path / "DEF-9xx.csv"
    p.write_bytes(CSV)
    reg = RuRegistry.from_files([p])
    assert reg.lookup(9161234567).operator.endswith("ТелеСистемы\"")
    assert reg.lookup(9211234567) is None
    info = analyze("+79219876543", registry=reg)
    f = info.fact("Оператор (реестр Минцифры)")
    assert f.confidence == Confidence.CONFIRMED and "МегаФон" in f.value
    assert "Санкт-Петербург" in info.fact("Регион нумерации (реестр Минцифры)").value
