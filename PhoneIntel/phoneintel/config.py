"""Settings from environment variables (and an optional .env file)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path


def _load_dotenv(path: Path) -> None:
    """Read KEY=VALUE lines. A later line wins over an earlier one; empty values are ignored;
    variables already set in the real environment are kept."""
    if not path.is_file():
        return
    values: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        value = value.strip().strip('"').strip("'")
        if value:
            values[key.strip()] = value
    for key, value in values.items():
        if not os.environ.get(key):
            os.environ[key] = value


def _int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, "") or default)
    except ValueError:
        return default


@dataclass
class Settings:
    telegram_token: str = ""
    allowed_users: set[int] = field(default_factory=set)
    rate_limit_per_hour: int = 10
    brave_api_key: str = ""
    google_cse_key: str = ""
    google_cse_cx: str = ""
    max_queries: int = 8
    results_per_query: int = 10
    max_pages: int = 25
    fetch_pages: bool = True
    historical_months: int = 12
    default_region: str = "RU"
    ru_registry: list[Path] = field(default_factory=list)
    sources_file: str = ""
    cache_minutes: int = 60

    @classmethod
    def from_env(cls, dotenv: str | Path | None = ".env") -> "Settings":
        if dotenv:
            _load_dotenv(Path(dotenv))
        env = os.environ.get
        users = {int(x) for x in (env("PHONEINTEL_ALLOWED_USERS") or "").replace(" ", "").split(",")
                 if x.lstrip("-").isdigit()}
        registry = [Path(p.strip()) for p in (env("PHONEINTEL_RU_REGISTRY") or "").split(",") if p.strip()]
        return cls(
            telegram_token=env("TELEGRAM_BOT_TOKEN", ""),
            allowed_users=users,
            rate_limit_per_hour=_int("PHONEINTEL_RATE_LIMIT", 10),
            brave_api_key=env("BRAVE_API_KEY", ""),
            google_cse_key=env("GOOGLE_CSE_KEY", ""),
            google_cse_cx=env("GOOGLE_CSE_CX", ""),
            max_queries=_int("PHONEINTEL_MAX_QUERIES", 8),
            max_pages=_int("PHONEINTEL_MAX_PAGES", 25),
            fetch_pages=(env("PHONEINTEL_FETCH_PAGES", "1") or "1").lower() not in ("0", "false", "no"),
            historical_months=_int("PHONEINTEL_HISTORICAL_MONTHS", 12),
            default_region=(env("PHONEINTEL_DEFAULT_REGION") or "RU").upper(),
            ru_registry=registry,
            sources_file=env("PHONEINTEL_SOURCES", ""),
            cache_minutes=_int("PHONEINTEL_CACHE_MINUTES", 60),
        )
