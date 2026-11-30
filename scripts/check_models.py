"""CI: every model JARVIS recommends must exist in the Ollama library (registry.ollama.ai)."""

import re
import sys
from pathlib import Path

import httpx

src = Path(__file__).resolve().parents[1].joinpath("jarvis/gui/pages/models_page.py").read_text(encoding="utf-8")
tags = re.findall(r'\("(qwen[\w.:-]+)"', src) + ["bge-m3"]
missing = []
for tag in tags:
    name, _, ver = tag.partition(":")
    r = httpx.head(f"https://registry.ollama.ai/v2/library/{name}/manifests/{ver or 'latest'}", timeout=30,
                   follow_redirects=True, headers={"Accept": "application/vnd.docker.distribution.manifest.v2+json"})
    print(f"{tag:24} HTTP {r.status_code}")
    if r.status_code != 200:
        missing.append(tag)
sys.exit(f"missing in the Ollama library: {missing}" if missing else 0)
