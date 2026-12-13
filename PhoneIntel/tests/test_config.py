from phoneintel.config import Settings

KEYS = ["TELEGRAM_BOT_TOKEN", "PHONEINTEL_ALLOWED_USERS", "BRAVE_API_KEY", "PHONEINTEL_FETCH_PAGES"]


def test_dotenv(tmp_path, monkeypatch):
    for k in KEYS:
        monkeypatch.delenv(k, raising=False)
    env = tmp_path / ".env"
    env.write_text("﻿TELEGRAM_BOT_TOKEN=\nBRAVE_API_KEY=\n# comment\n"
                   "TELEGRAM_BOT_TOKEN=123:ABC\nPHONEINTEL_ALLOWED_USERS=1, 2,x\nPHONEINTEL_FETCH_PAGES=0\n",
                   encoding="utf-8")
    s = Settings.from_env(env)
    assert s.telegram_token == "123:ABC"
    assert s.allowed_users == {1, 2}
    assert s.brave_api_key == "" and s.fetch_pages is False


def test_real_env_wins(tmp_path, monkeypatch):
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "from-env")
    env = tmp_path / ".env"
    env.write_text("TELEGRAM_BOT_TOKEN=from-file\n", encoding="utf-8")
    assert Settings.from_env(env).telegram_token == "from-env"
