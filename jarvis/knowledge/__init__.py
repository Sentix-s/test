"""Knowledge base: the user's books, articles, notes and videos, searchable by meaning.

The model itself is not retrained (that is impractical on a 12 GB GPU and tends
to make it worse). Instead documents are split into fragments, each fragment
gets an embedding (a "meaning fingerprint", computed by an embedding model in
Ollama), and at question time the most relevant fragments are found and given
to the model with their source - the standard retrieval-augmented approach.
"""

from jarvis.knowledge.base import KnowledgeBase, SearchHit, Source

__all__ = ["KnowledgeBase", "SearchHit", "Source"]
