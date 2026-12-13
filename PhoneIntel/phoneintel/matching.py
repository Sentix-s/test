"""Exact matching of the checked number in third-party text.

A result is linked to the number only if the *same* number (identical E.164) is found.
Numbers that merely look alike (one or two digits differ, a longer number that contains
ours) are reported as rejected look-alikes and never become findings.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

import phonenumbers
from phonenumbers import Leniency, PhoneNumberFormat, PhoneNumberMatcher


def search_variants(e164: str, region: str) -> list[str]:
    """Spellings of the number as people write it, most distinctive first."""
    num = phonenumbers.parse(e164)
    nsn = str(num.national_number)
    cc = str(num.country_code)
    intl = phonenumbers.format_number(num, PhoneNumberFormat.INTERNATIONAL)
    national = phonenumbers.format_number(num, PhoneNumberFormat.NATIONAL)
    out = [e164, intl, national]
    if region == "RU" or cc == "7":
        # 8 916 123-45-67 / 89161234567 / +7 (916) 123-45-67
        if len(nsn) == 10:
            out.append(f"8{nsn}")
            out.append(f"+7 ({nsn[:3]}) {nsn[3:6]}-{nsn[6:8]}-{nsn[8:]}")
    out.append(cc + nsn)
    seen: set[str] = set()
    uniq = []
    for v in out:
        if v and v not in seen:
            seen.add(v)
            uniq.append(v)
    return uniq


@dataclass
class MatchResult:
    exact: list[str] = field(default_factory=list)       # raw strings that are our number
    lookalikes: list[str] = field(default_factory=list)  # raw strings of similar but different numbers

    @property
    def found(self) -> bool:
        return bool(self.exact)


_DIGITS = re.compile(r"\d")
_DIGIT_RUN = re.compile(r"[\d][\d\s().\-–]{5,22}\d")


def _close(a: str, b: str) -> bool:
    if len(a) == len(b):
        return 0 < sum(x != y for x, y in zip(a, b)) <= 2
    short, long_ = sorted((a, b), key=len)
    return len(long_) - len(short) <= 2 and short in long_


def find_number(text: str, e164: str, region: str) -> MatchResult:
    """Find our number in free text. Returns exact hits and look-alike near misses."""
    res = MatchResult()
    if not text:
        return res
    target = phonenumbers.parse(e164)
    target_nsn = str(target.national_number)
    for m in PhoneNumberMatcher(text, region, leniency=Leniency.POSSIBLE):
        found_e164 = phonenumbers.format_number(m.number, PhoneNumberFormat.E164)
        if found_e164 == e164:
            res.exact.append(m.raw_string)
        elif _close(str(m.number.national_number), target_nsn):
            res.lookalikes.append(m.raw_string)
    if not res.exact:
        # Fallback for spellings the matcher skips (e.g. "7-916-123-45-67" inside a word run):
        # a digit run that normalizes to exactly our number with its country/trunk prefix.
        for run in _DIGIT_RUN.findall(text):
            d = "".join(_DIGITS.findall(run))
            cc = str(target.country_code)
            candidates = {cc + target_nsn}
            if cc == "7":
                candidates.add("8" + target_nsn)
            if len(target_nsn) >= 9:
                candidates.add(target_nsn)
            if d in candidates:
                res.exact.append(run.strip())
            elif _close(d[-len(target_nsn):], target_nsn) and len(d) >= len(target_nsn):
                if run.strip() not in res.lookalikes:
                    res.lookalikes.append(run.strip())
    return res


def tel_link_matches(href: str, e164: str, region: str) -> bool:
    value = href.split(":", 1)[-1].split("?", 1)[0].strip()
    value = re.sub(r"%20|%2B", lambda m: " " if m.group() == "%20" else "+", value)
    try:
        num = phonenumbers.parse(value, region)
    except phonenumbers.NumberParseException:
        return False
    return phonenumbers.format_number(num, PhoneNumberFormat.E164) == e164


def same_number(value: str, e164: str, region: str) -> bool:
    try:
        num = phonenumbers.parse(str(value), region)
    except phonenumbers.NumberParseException:
        return False
    return phonenumbers.format_number(num, PhoneNumberFormat.E164) == e164
