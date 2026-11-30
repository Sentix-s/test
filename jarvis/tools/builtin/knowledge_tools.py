"""Tools over the user's knowledge base."""

from __future__ import annotations

from typing import Annotated, Any

from jarvis.core.errors import ToolError
from jarvis.tools.base import RiskLevel, ToolContext, tool


@tool(risk=RiskLevel.SAFE, category="knowledge")
def search_knowledge(ctx: ToolContext, query: Annotated[str, "What to look up, in the user's words or as a precise question"]) -> list[dict[str, Any]] | str:
    """Search the user's knowledge base (books, articles, notes, videos they gave you to study) by meaning. Returns the most relevant fragments with their source."""
    kb = ctx.service("knowledge")
    try:
        hits = kb.search(query)
    except Exception as exc:  # noqa: BLE001
        raise ToolError(f"Поиск в базе знаний не удался: {exc}") from exc
    if not hits:
        return "В базе знаний ничего подходящего не найдено."
    return [{"source": h.source, "relevance": h.score, "text": h.text} for h in hits]


@tool(risk=RiskLevel.SAFE, category="knowledge")
def list_knowledge(ctx: ToolContext) -> list[dict[str, Any]] | str:
    """List materials in the user's knowledge base."""
    srcs = ctx.service("knowledge").sources()
    if not srcs:
        return "База знаний пуста. Материалы добавляются во вкладке «Знания»."
    return [{"title": s.title, "type": s.kind, "fragments": s.chunks, "added": s.added_at[:10]} for s in srcs]
