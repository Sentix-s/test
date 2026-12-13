#!/usr/bin/env bash
# Запуск Telegram-бота на Linux/macOS. Первый запуск сам ставит зависимости.
set -e
cd "$(dirname "$0")"
if [ ! -x .venv/bin/python ]; then
  echo "Создаю окружение и ставлю зависимости..."
  python3 -m venv .venv
  .venv/bin/python -m pip install -q --upgrade pip
  .venv/bin/python -m pip install -q -e .
fi
if [ ! -f .env ]; then
  cp .env.example .env
  echo "Создан .env: впишите TELEGRAM_BOT_TOKEN и ключ поиска (например: nano .env), затем запустите снова."
  exit 1
fi
if ! grep -qE '^TELEGRAM_BOT_TOKEN=.+' .env; then
  echo "В .env не заполнен TELEGRAM_BOT_TOKEN."
  exit 1
fi
echo "Бот запущен. Остановить: Ctrl+C."
exec .venv/bin/python -m phoneintel bot
