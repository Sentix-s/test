"""Command line:

    phoneintel bot                     run the Telegram bot
    phoneintel check +79161234567      print the report in the console
    phoneintel check NUMBER --json     machine-readable report
    phoneintel check NUMBER --html out.html
"""
from __future__ import annotations

import argparse
import asyncio
import logging
import sys
from pathlib import Path

from .config import Settings
from .engine import Engine
from .report import render, render_html, render_json, to_plain


async def _check(args, settings: Settings) -> int:
    if args.no_fetch:
        settings.fetch_pages = False
    engine = Engine(settings)

    async def progress(msg: str):
        if not args.json:
            print(msg, file=sys.stderr)
    try:
        report = await engine.check(args.number, progress)
    finally:
        await engine.aclose()
    if args.json:
        print(render_json(report))
    else:
        print(to_plain(render(report)))
    if args.html:
        Path(args.html).write_text(render_html(report), encoding="utf-8")
        print(f"\nHTML: {args.html}", file=sys.stderr)
    return 0 if report.number.e164 else 2


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="phoneintel", description="Phone OSINT from public sources")
    p.add_argument("--env", default=".env", help="path to .env file")
    p.add_argument("-v", "--verbose", action="store_true")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("bot", help="run the Telegram bot")
    c = sub.add_parser("check", help="check one number and print the report")
    c.add_argument("number")
    c.add_argument("--json", action="store_true")
    c.add_argument("--html", metavar="FILE")
    c.add_argument("--no-fetch", action="store_true", help="do not read found pages")
    args = p.parse_args(argv)

    logging.basicConfig(level=logging.DEBUG if args.verbose else logging.INFO,
                        format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    settings = Settings.from_env(args.env)
    if sys.platform == "win32":
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    if args.cmd == "bot":
        from .bot import run
        run(settings)
        return 0
    return asyncio.run(_check(args, settings))


if __name__ == "__main__":
    raise SystemExit(main())
