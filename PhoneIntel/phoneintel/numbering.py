"""Facts about the number itself: validity, country, numbering region, operator, type.

Sources:
* Google libphonenumber metadata (the ``phonenumbers`` package) — public numbering plans
  of ITU member states, offline.
* Optional: the official Russian numbering registry (open data of the Ministry of Digital
  Development, files ``ABC-3xx.csv``, ``ABC-4xx.csv``, ``ABC-8xx.csv``, ``DEF-9xx.csv``).
  It says which operator a number range was *allocated* to and for which region.

Number portability (MNP) means the operator a range was allocated to may not be the
operator that serves the number today. That is always stated next to the operator.
"""
from __future__ import annotations

import bisect
import csv
import io
import logging
from dataclasses import dataclass
from pathlib import Path

import phonenumbers
from phonenumbers import PhoneNumberFormat, PhoneNumberType, carrier, geocoder, timezone

from .models import Confidence, Fact, NumberInfo

log = logging.getLogger(__name__)

LIBPHONENUMBER = "Google libphonenumber (планы нумерации ITU)"
LIBPHONENUMBER_URL = "https://github.com/google/libphonenumber"
RU_REGISTRY = "Реестр нумерации Минцифры РФ (открытые данные)"
RU_REGISTRY_URL = "https://opendata.digital.gov.ru/registry/numeric/downloads"

TYPE_LABELS = {
    PhoneNumberType.FIXED_LINE: "стационарный",
    PhoneNumberType.MOBILE: "мобильный",
    PhoneNumberType.FIXED_LINE_OR_MOBILE: "стационарный или мобильный",
    PhoneNumberType.TOLL_FREE: "бесплатный (toll-free)",
    PhoneNumberType.PREMIUM_RATE: "платный (premium rate)",
    PhoneNumberType.SHARED_COST: "с разделённой оплатой",
    PhoneNumberType.VOIP: "VoIP",
    PhoneNumberType.PERSONAL_NUMBER: "персональный номер",
    PhoneNumberType.PAGER: "пейджер",
    PhoneNumberType.UAN: "единый номер организации (UAN)",
    PhoneNumberType.VOICEMAIL: "голосовая почта",
    PhoneNumberType.UNKNOWN: "не определён",
}


class InvalidNumber(ValueError):
    pass


def parse(raw: str, default_region: str = "RU") -> phonenumbers.PhoneNumber:
    text = (raw or "").strip()
    if not text:
        raise InvalidNumber("Пустой ввод")
    digits = sum(ch.isdigit() for ch in text)
    if digits < 5 or digits > 17:
        raise InvalidNumber("Это не похоже на номер телефона")
    # "79161234567" without '+' is common: try it as international first.
    candidates = [text]
    if not text.startswith("+") and not text.startswith("00") and not text.startswith("8"):
        candidates.insert(0, "+" + text)
    last_error: Exception | None = None
    for cand in candidates:
        try:
            num = phonenumbers.parse(cand, default_region)
        except phonenumbers.NumberParseException as e:
            last_error = e
            continue
        if phonenumbers.is_valid_number(num) or cand is candidates[-1]:
            return num
    if last_error:
        raise InvalidNumber(f"Не удалось разобрать номер: {last_error}")
    raise InvalidNumber("Не удалось разобрать номер")


@dataclass(frozen=True)
class RegistryRange:
    start: int        # full national significant number, e.g. 9161000000
    end: int
    operator: str
    region: str
    inn: str = ""


class RuRegistry:
    """Lookup in the official Russian numbering registry (ABC/DEF CSV files)."""

    def __init__(self, ranges: list[RegistryRange]):
        self.ranges = sorted(ranges, key=lambda r: r.start)
        self._starts = [r.start for r in self.ranges]

    @classmethod
    def from_files(cls, paths: list[Path]) -> "RuRegistry":
        ranges: list[RegistryRange] = []
        for p in paths:
            data = Path(p).read_bytes()
            ranges.extend(cls.parse_csv(data))
        log.info("RU registry: %d ranges from %d files", len(ranges), len(paths))
        return cls(ranges)

    @staticmethod
    def parse_csv(data: bytes) -> list[RegistryRange]:
        for enc in ("utf-8-sig", "cp1251"):
            try:
                text = data.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        else:  # pragma: no cover
            raise ValueError("unknown encoding")
        out: list[RegistryRange] = []
        reader = csv.reader(io.StringIO(text), delimiter=";")
        for row in reader:
            if len(row) < 6:
                continue
            code, frm, to = (c.strip() for c in row[:3])
            if not (code.isdigit() and frm.isdigit() and to.isdigit()):
                continue  # header or junk
            operator, region = row[4].strip(), row[5].strip()
            inn = row[6].strip() if len(row) > 6 else ""
            start = int(code + frm.zfill(7))
            end = int(code + to.zfill(7))
            out.append(RegistryRange(start, end, operator, region, inn))
        return out

    def lookup(self, national_number: int) -> RegistryRange | None:
        i = bisect.bisect_right(self._starts, national_number) - 1
        if i >= 0:
            r = self.ranges[i]
            if r.start <= national_number <= r.end:
                return r
        return None


def analyze(raw: str, default_region: str = "RU", registry: RuRegistry | None = None) -> NumberInfo:
    info = NumberInfo(raw_input=raw)
    try:
        num = parse(raw, default_region)
    except InvalidNumber as e:
        info.error = str(e)
        return info

    info.e164 = phonenumbers.format_number(num, PhoneNumberFormat.E164)
    info.international = phonenumbers.format_number(num, PhoneNumberFormat.INTERNATIONAL)
    info.national = phonenumbers.format_number(num, PhoneNumberFormat.NATIONAL)
    info.is_possible = phonenumbers.is_possible_number(num)
    info.is_valid = phonenumbers.is_valid_number(num)
    info.region_code = phonenumbers.region_code_for_number(num) or ""
    ntype = phonenumbers.number_type(num)
    info.number_type = TYPE_LABELS.get(ntype, "не определён")
    info.country = geocoder.country_name_for_number(num, "ru") or info.region_code

    lib = lambda name, value, conf, reason: info.facts.append(  # noqa: E731
        Fact(name, value, LIBPHONENUMBER, conf, reason, LIBPHONENUMBER_URL))

    if info.is_valid:
        lib("Корректность", "номер корректен по плану нумерации страны", Confidence.CONFIRMED,
            "номер попадает в действующий диапазон плана нумерации")
    elif info.is_possible:
        lib("Корректность", "длина допустима, но диапазон не найден в плане нумерации",
            Confidence.UNVERIFIED, "номер не входит в известные выделенные диапазоны")
    else:
        lib("Корректность", "номер некорректен", Confidence.CONFIRMED,
            "длина или код не соответствуют плану нумерации")

    if info.country:
        lib("Страна", f"{info.country} ({info.region_code}, код +{num.country_code})",
            Confidence.CONFIRMED, "определено по коду страны")
    if info.is_valid:
        lib("Тип номера", info.number_type, Confidence.CONFIRMED if ntype != PhoneNumberType.UNKNOWN
            else Confidence.UNVERIFIED, "определено по диапазону плана нумерации")
        area = geocoder.description_for_number(num, "ru")
        if area and area != info.country:
            lib("Регион нумерации", area, Confidence.CONFIRMED,
                "географическая привязка диапазона в плане нумерации (не местоположение абонента)")
        zones = timezone.time_zones_for_number(num)
        if zones and zones[0] != "Etc/Unknown":
            value = ", ".join(zones) if len(zones) <= 3 else f"{len(zones)} часовых поясов (номер не привязан к одному)"
            lib("Часовой пояс", value, Confidence.CONFIRMED, "часовые пояса диапазона нумерации")
        op = carrier.name_for_number(num, "ru")
        if op:
            lib("Оператор (выделение диапазона)", op, Confidence.POSSIBLE,
                "диапазон выделен этому оператору; из-за переноса номера (MNP) текущий оператор может отличаться")

    if registry and info.region_code == "RU" and info.is_valid:
        rng = registry.lookup(num.national_number)
        if rng:
            info.facts.append(Fact(
                "Оператор (реестр Минцифры)", rng.operator, RU_REGISTRY, Confidence.CONFIRMED,
                "официальный реестр: диапазон выделен этому оператору; текущий оператор при MNP может отличаться",
                RU_REGISTRY_URL))
            if rng.region:
                info.facts.append(Fact(
                    "Регион нумерации (реестр Минцифры)", rng.region, RU_REGISTRY, Confidence.CONFIRMED,
                    "регион, для которого выделен диапазон (не местоположение абонента)", RU_REGISTRY_URL))
    return info
