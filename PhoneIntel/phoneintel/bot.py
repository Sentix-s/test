"""Telegram bot (python-telegram-bot ≥ 21)."""
from __future__ import annotations

import io
import logging
import re
from pathlib import Path

from telegram import InlineKeyboardButton, InlineKeyboardMarkup, InputFile, LinkPreviewOptions, Update
from telegram.constants import ChatAction, ParseMode
from telegram.ext import (Application, CallbackQueryHandler, CommandHandler, ContextTypes, MessageHandler,
                          PicklePersistence, filters)

from . import numbering
from .config import Settings
from .engine import Engine
from .guard import PRIVATE_REQUEST, Guard, mask
from .report import render, render_html, split

log = logging.getLogger(__name__)

NO_PREVIEW = LinkPreviewOptions(is_disabled=True)

PRIVACY = (
    "<b>🔐 Правила и приватность</b>\n"
    "• Только публичные источники и официальные API поисковиков; robots.txt сайтов соблюдается.\n"
    "• Не используются: закрытые и слитые базы, «пробив», сервисы на основе чужих записных книжек, "
    "доступ к чужим аккаунтам, обход ограничений сайтов.\n"
    "• Бот не устанавливает личность частного лица и не ищет домашний адрес.\n"
    "• Текущий владелец, прежний пользователь, автор упоминания и организация — разные субъекты; "
    "бот их не объединяет.\n"
    "• Каждый результат — с источником, датой обнаружения, причиной связи и уровнем достоверности.\n"
    "• Номера в логах бота маскируются; отчёты не публикуются."
)

START = (
    "<b>📱 Phone Intelligence</b>\n"
    "Проверка номера телефона по открытым данным — например, перед покупкой номера.\n\n"
    "Отправьте номер в любом формате: <code>+7 916 123-45-67</code>, <code>89161234567</code>, "
    "<code>+44 20 7946 0000</code> — или команду <code>/check номер</code>.\n\n"
    "Отчёт: оператор и регион нумерации, публичные упоминания, бизнес-контакты, репутация, "
    "признаки прежнего использования, источники, ограничения и рекомендации.\n\n" + PRIVACY
)

CONSENT_CB = "consent:accept"
_NUMBER_IN_TEXT = re.compile(r"(?:\+|00)?[\d][\d\s().\-–]{4,22}\d")


def extract_number(text: str) -> str:
    m = _NUMBER_IN_TEXT.search(text or "")
    return m.group(0).strip() if m else ""


class PhoneIntelBot:
    def __init__(self, settings: Settings, engine: Engine | None = None):
        self.settings = settings
        self.engine = engine or Engine(settings)
        self.guard = Guard(settings.allowed_users, settings.rate_limit_per_hour, settings.cache_minutes)

    # ---- handlers -------------------------------------------------------------------------
    async def start(self, update: Update, context: ContextTypes.DEFAULT_TYPE):
        if not await self._access(update):
            return
        consented = context.user_data.get("consent")
        markup = None if consented else InlineKeyboardMarkup(
            [[InlineKeyboardButton("✅ Принимаю правила", callback_data=CONSENT_CB)]])
        await update.effective_message.reply_text(START, parse_mode=ParseMode.HTML,
                                                  link_preview_options=NO_PREVIEW, reply_markup=markup)

    async def privacy(self, update: Update, context: ContextTypes.DEFAULT_TYPE):
        await update.effective_message.reply_text(PRIVACY, parse_mode=ParseMode.HTML)

    async def consent(self, update: Update, context: ContextTypes.DEFAULT_TYPE):
        q = update.callback_query
        context.user_data["consent"] = True
        await q.answer("Готово")
        await q.edit_message_reply_markup(None)
        await q.message.reply_text("Отправьте номер для проверки.")

    async def check_cmd(self, update: Update, context: ContextTypes.DEFAULT_TYPE):
        await self._check(update, context, " ".join(context.args or []))

    async def text(self, update: Update, context: ContextTypes.DEFAULT_TYPE):
        await self._check(update, context, update.effective_message.text or "")

    # ---- core -----------------------------------------------------------------------------
    async def _access(self, update: Update) -> bool:
        user = update.effective_user
        if user and self.guard.is_allowed(user.id):
            return True
        await update.effective_message.reply_text(
            "⛔ Доступ к боту ограничен. Попросите администратора добавить ваш Telegram ID: "
            f"<code>{user.id if user else '?'}</code>", parse_mode=ParseMode.HTML)
        return False

    async def _check(self, update: Update, context: ContextTypes.DEFAULT_TYPE, text: str):
        msg = update.effective_message
        if not await self._access(update):
            return
        user_id = update.effective_user.id
        if not context.user_data.get("consent"):
            await self.start(update, context)
            return
        raw = extract_number(text)
        if PRIVATE_REQUEST.search(text or ""):
            await msg.reply_text("ℹ️ Бот не устанавливает личность владельца и не ищет адрес частного лица. "
                                 "Проверю только публичные сведения о самом номере.")
        if not raw:
            await msg.reply_text("Пришлите номер телефона, например <code>+7 916 123-45-67</code>.",
                                 parse_mode=ParseMode.HTML)
            return
        info = numbering.analyze(raw, self.settings.default_region)
        if info.error:
            await msg.reply_text(f"❌ {info.error}")
            return
        if user_id in self.guard.busy:
            await msg.reply_text("⏳ Предыдущая проверка ещё идёт — дождитесь отчёта.")
            return
        report = self.guard.cache.get(info.e164)
        if report is None:
            ok, wait = self.guard.limiter.allow(user_id)
            if not ok:
                await msg.reply_text(f"⏱ Лимит проверок исчерпан. Попробуйте через {wait // 60 + 1} мин.")
                return
            self.guard.busy.add(user_id)
            status = await msg.reply_text(f"⏳ Проверяю {info.international}…")
            log.info("check user=%s number=%s", user_id, mask(info.e164))

            async def progress(text: str):
                await status.edit_text(text)
            try:
                await context.bot.send_chat_action(msg.chat_id, ChatAction.TYPING)
                report = await self.engine.check(raw, progress)
            except Exception:
                log.exception("check failed for %s", mask(info.e164))
                await status.edit_text("⚠️ Проверка не удалась из-за внутренней ошибки. Попробуйте позже.")
                return
            finally:
                self.guard.busy.discard(user_id)
            self.guard.cache.put(info.e164, report)
            try:
                await status.delete()
            except Exception:
                pass
        await self.send_report(update, report)

    async def send_report(self, update: Update, report):
        msg = update.effective_message
        for part in split(render(report)):
            await msg.reply_text(part, parse_mode=ParseMode.HTML, link_preview_options=NO_PREVIEW)
        if report.number.e164:
            data = render_html(report).encode("utf-8")
            name = f"phone-report-{report.number.e164.lstrip('+')}.html"
            await msg.reply_document(InputFile(io.BytesIO(data), filename=name),
                                     caption="Полный отчёт со всеми источниками")

    # ---- app ------------------------------------------------------------------------------
    def build(self) -> Application:
        if not self.settings.telegram_token:
            raise SystemExit("TELEGRAM_BOT_TOKEN не задан (см. .env.example)")

        async def on_shutdown(app: Application):
            await self.engine.aclose()

        data_dir = Path("data")
        data_dir.mkdir(exist_ok=True)
        persistence = PicklePersistence(filepath=data_dir / "bot-state.pickle")  # only consent flags
        app = (Application.builder().token(self.settings.telegram_token).persistence(persistence)
               .post_shutdown(on_shutdown).build())
        app.add_handler(CommandHandler(["start", "help"], self.start))
        app.add_handler(CommandHandler("privacy", self.privacy))
        app.add_handler(CommandHandler("check", self.check_cmd))
        app.add_handler(CallbackQueryHandler(self.consent, pattern=f"^{CONSENT_CB}$"))
        app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, self.text))
        return app


def run(settings: Settings) -> None:
    from telegram.error import InvalidToken, NetworkError

    try:
        PhoneIntelBot(settings).build().run_polling(allowed_updates=Update.ALL_TYPES)
    except InvalidToken:
        raise SystemExit("Telegram не принял токен. Скопируйте его заново из @BotFather в TELEGRAM_BOT_TOKEN (.env).")
    except NetworkError as e:
        raise SystemExit(f"Нет связи с Telegram ({e}). Проверьте интернет, VPN/прокси и что api.telegram.org доступен.")
