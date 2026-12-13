@echo off
chcp 65001 >nul
cd /d "%~dp0"

rem --- Python ---
set "PY="
where py >nul 2>nul && (py -3 --version >nul 2>nul && set "PY=py -3")
if not defined PY (where python >nul 2>nul && set "PY=python")
if not defined PY (
  echo Python не найден. Установите Python 3.11+ с https://www.python.org/downloads/
  echo При установке отметьте "Add python.exe to PATH".
  pause
  exit /b 1
)

rem --- первый запуск: окружение и зависимости ---
if not exist ".venv\Scripts\python.exe" (
  echo Создаю окружение и ставлю зависимости, это займёт минуту...
  %PY% -m venv .venv || (pause & exit /b 1)
  ".venv\Scripts\python.exe" -m pip install -q --upgrade pip
  ".venv\Scripts\python.exe" -m pip install -q -e . || (pause & exit /b 1)
)

rem --- настройки ---
if not exist ".env" (
  copy /y ".env.example" ".env" >nul
  echo.
  echo Открываю .env: впишите TELEGRAM_BOT_TOKEN и ключ поиска, сохраните и закройте Блокнот.
  notepad ".env"
)
findstr /r /c:"^TELEGRAM_BOT_TOKEN=..*" ".env" >nul || (
  echo В .env не заполнен TELEGRAM_BOT_TOKEN. Откройте .env, впишите токен и запустите снова.
  pause
  exit /b 1
)

echo.
echo Бот запущен. Пока это окно открыто, бот работает. Остановить: Ctrl+C или закрыть окно.
".venv\Scripts\python.exe" -m phoneintel bot
pause
