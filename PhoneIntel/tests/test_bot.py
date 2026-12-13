from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

from phoneintel.bot import PhoneIntelBot, extract_number
from phoneintel.config import Settings
from phoneintel.engine import Engine
from phoneintel.guard import RateLimiter, mask


def update(text, user_id=1):
    status = MagicMock()
    status.edit_text = AsyncMock()
    status.delete = AsyncMock()
    msg = MagicMock()
    msg.text = text
    msg.chat_id = 100
    msg.reply_text = AsyncMock(return_value=status)
    msg.reply_document = AsyncMock()
    return SimpleNamespace(effective_message=msg, effective_user=SimpleNamespace(id=user_id),
                           callback_query=None), msg


def context(consent=True):
    bot = MagicMock()
    bot.send_chat_action = AsyncMock()
    return SimpleNamespace(user_data={"consent": consent} if consent else {}, args=[], bot=bot)


@pytest.fixture
def make_bot(web):
    def _make(**kw):
        s = Settings(**kw)
        return PhoneIntelBot(s, Engine(s, providers=[], fetcher=web.fetcher()))
    return _make


def texts(msg):
    return [c.args[0] for c in msg.reply_text.call_args_list]


def test_extract_number():
    assert extract_number("проверь +7 (916) 123-45-67 пожалуйста") == "+7 (916) 123-45-67"
    assert extract_number("нет номера") == ""


async def test_consent_required_first(make_bot):
    b = make_bot()
    up, msg = update("+79161234567")
    await b.text(up, context(consent=False))
    assert "Phone Intelligence" in texts(msg)[0]
    assert msg.reply_text.call_args.kwargs["reply_markup"] is not None
    msg.reply_document.assert_not_called()


async def test_report_is_sent(make_bot):
    b = make_bot()
    up, msg = update("+7 916 123-45-67")
    await b.text(up, context())
    sent = "\n".join(texts(msg))
    assert "PHONE INTELLIGENCE REPORT" in sent and "9. Рекомендации перед покупкой" in sent
    doc = msg.reply_document.call_args.args[0]
    assert doc.filename == "phone-report-79161234567.html"


async def test_access_list(make_bot):
    b = make_bot(allowed_users={42})
    up, msg = update("+79161234567", user_id=7)
    await b.text(up, context())
    assert "Доступ к боту ограничен" in texts(msg)[0]


async def test_rate_limit_and_cache(make_bot):
    b = make_bot(rate_limit_per_hour=1, cache_minutes=0)
    up, msg = update("+79161234567")
    await b.text(up, context())
    up2, msg2 = update("+79219876543")
    await b.text(up2, context())
    assert "Лимит проверок" in texts(msg2)[0]


async def test_cached_report_does_not_spend_limit(make_bot):
    b = make_bot(rate_limit_per_hour=1, cache_minutes=60)
    for _ in range(2):
        up, msg = update("+79161234567")
        await b.text(up, context())
        assert "PHONE INTELLIGENCE REPORT" in "\n".join(texts(msg))


async def test_private_identity_request_is_declined(make_bot):
    b = make_bot()
    up, msg = update("пробей домашний адрес владельца +79161234567")
    await b.text(up, context())
    assert "не устанавливает личность" in texts(msg)[0]


async def test_invalid_number_message(make_bot):
    b = make_bot()
    up, msg = update("12-34")
    await b.text(up, context())
    assert texts(msg)[0].startswith("Пришлите номер") or texts(msg)[0].startswith("❌")


def test_rate_limiter_window():
    rl = RateLimiter(2)
    assert rl.allow(1, 0)[0] and rl.allow(1, 1)[0]
    ok, wait = rl.allow(1, 2)
    assert not ok and wait > 3000
    assert rl.allow(1, 3601)[0]


def test_mask():
    assert mask("+79161234567") == "+7916***4567"


def test_build_registers_handlers(tmp_path, monkeypatch, web):
    monkeypatch.chdir(tmp_path)
    s = Settings(telegram_token="123456:TEST")
    app = PhoneIntelBot(s, Engine(s, providers=[], fetcher=web.fetcher())).build()
    names = {type(h).__name__ for hs in app.handlers.values() for h in hs}
    assert {"CommandHandler", "MessageHandler", "CallbackQueryHandler"} <= names


def test_build_without_token():
    with pytest.raises(SystemExit):
        PhoneIntelBot(Settings(), Engine(Settings(), providers=[])).build()
