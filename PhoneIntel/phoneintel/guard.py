"""Usage guard: access list, rate limit, one check at a time, consent, result cache, log masking."""
from __future__ import annotations

import re
import time
from collections import defaultdict, deque

from .models import Report

PRIVATE_REQUEST = re.compile(
    r"(домашн\w* адрес|где живет|где живёт|адрес проживания|кто владел\w*|чей номер|фио|паспорт|"
    r"пробей|пробить|home address|who owns|full name)", re.IGNORECASE)


def mask(number: str) -> str:
    """+79161234567 -> +7916***4567 (for logs)."""
    d = number or ""
    if len(d) <= 6:
        return "***"
    return d[:5] + "***" + d[-4:]


class RateLimiter:
    def __init__(self, per_hour: int):
        self.per_hour = per_hour
        self._hits: dict[int, deque[float]] = defaultdict(deque)

    def allow(self, user_id: int, now: float | None = None) -> tuple[bool, int]:
        """(allowed, seconds_until_next_slot)."""
        if self.per_hour <= 0:
            return True, 0
        now = time.monotonic() if now is None else now
        q = self._hits[user_id]
        while q and now - q[0] >= 3600:
            q.popleft()
        if len(q) >= self.per_hour:
            return False, int(3600 - (now - q[0])) + 1
        q.append(now)
        return True, 0


class ReportCache:
    def __init__(self, minutes: int):
        self.ttl = minutes * 60
        self._data: dict[str, tuple[float, Report]] = {}

    def get(self, key: str) -> Report | None:
        item = self._data.get(key)
        if not item:
            return None
        ts, rep = item
        if time.monotonic() - ts > self.ttl:
            self._data.pop(key, None)
            return None
        return rep

    def put(self, key: str, report: Report) -> None:
        if self.ttl > 0:
            self._data[key] = (time.monotonic(), report)


class Guard:
    def __init__(self, allowed_users: set[int], per_hour: int, cache_minutes: int):
        self.allowed_users = allowed_users
        self.limiter = RateLimiter(per_hour)
        self.cache = ReportCache(cache_minutes)
        self.busy: set[int] = set()

    def is_allowed(self, user_id: int) -> bool:
        return not self.allowed_users or user_id in self.allowed_users
