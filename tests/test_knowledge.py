import os
from pathlib import Path

import pytest

from fake_ollama import text_turn, tool_turn
from jarvis.ai.ollama_client import OllamaClient
from jarvis.knowledge import KnowledgeBase
from jarvis.knowledge.extract import chunk_text, html_to_text, read_file, youtube_id
from jarvis.memory import Database
from jarvis.settings.schema import KnowledgeSettings

PHYSICS = """Закон Ома. Сила тока на участке цепи прямо пропорциональна напряжению и обратно пропорциональна
сопротивлению: I = U / R. Сила тока измеряется в амперах, напряжение — в вольтах, сопротивление — в омах.

Последовательное соединение проводников: сопротивления складываются, сила тока одинакова."""

BIOLOGY = """Фотосинтез — процесс, при котором растения на свету образуют органические вещества из углекислого газа
и воды, выделяя кислород. Фотосинтез идёт в хлоропластах, содержащих хлорофилл."""


@pytest.fixture
def kb(fake_ollama, tmp_path):
    fake_ollama.models = ["qwen3:8b"]  # embedding model not installed yet: must be pulled automatically
    client = OllamaClient(fake_ollama.url)
    base = KnowledgeBase(Database(tmp_path / "kb.db"), client, KnowledgeSettings(min_score=0.2))
    yield base
    client.close()


def test_chunking():
    text = "\n\n".join(f"Абзац номер {i}. " + "Слово " * 60 for i in range(10))
    chunks = chunk_text(text, size=500, overlap=80)
    assert len(chunks) > 5 and all(len(c) <= 600 for c in chunks)
    assert "Абзац номер 9" in chunks[-1]
    assert chunk_text("коротко") == []


def test_file_formats(tmp_path):
    import docx

    d = docx.Document()
    d.add_paragraph("Закон Ома для участка цепи.")
    d.add_table(rows=1, cols=2).rows[0].cells[0].text = "Ампер"
    d.save(tmp_path / "a.docx")
    assert "Закон Ома" in read_file(tmp_path / "a.docx").text and "Ампер" in read_file(tmp_path / "a.docx").text
    (tmp_path / "b.txt").write_bytes("Привет из cp1251".encode("cp1251"))
    assert read_file(tmp_path / "b.txt").text == "Привет из cp1251"
    (tmp_path / "c.html").write_text("<html><title>T</title><script>x()</script><p>Текст страницы</p></html>",
                                     encoding="utf-8")
    assert read_file(tmp_path / "c.html").text == "Текст страницы"
    pdf = tmp_path / "d.pdf"
    pdf.write_bytes(_minimal_pdf("Ohm law: I = U / R"))
    assert "Ohm law" in read_file(pdf).text
    (tmp_path / "e.exe").write_bytes(b"MZ")
    with pytest.raises(ValueError, match="не поддерживается"):
        read_file(tmp_path / "e.exe")


def _minimal_pdf(text: str) -> bytes:
    stream = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode()
    objs = [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R "
            b"/Resources << /Font << /F1 5 0 R >> >> >>",
            b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream",
            b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    out, offsets = b"%PDF-1.4\n", []
    for i, o in enumerate(objs, 1):
        offsets.append(len(out))
        out += f"{i} 0 obj\n".encode() + o + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode()
    out += b"".join(f"{o:010d} 00000 n \n".encode() for o in offsets)
    out += f"trailer << /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF".encode()
    return out


def test_html_and_youtube_helpers():
    title, text = html_to_text("<title>Физика</title><nav>меню</nav><h1>Ом</h1><p>I&nbsp;=&nbsp;U/R</p>")
    assert title == "Физика" and "меню" not in text and "I = U/R" in text
    assert youtube_id("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1") == "dQw4w9WgXcQ"
    assert youtube_id("https://youtu.be/dQw4w9WgXcQ") == "dQw4w9WgXcQ"
    assert youtube_id("https://youtube.com/shorts/abcdefghijk") == "abcdefghijk"
    assert youtube_id("https://vk.com/video") is None


def test_add_search_delete(kb, fake_ollama, tmp_path):
    (tmp_path / "Физика 8 класс.txt").write_text(PHYSICS, encoding="utf-8")
    (tmp_path / "Биология.md").write_text(BIOLOGY, encoding="utf-8")
    stages = []
    src = kb.add_file(tmp_path / "Физика 8 класс.txt", progress=lambda t, d, n: stages.append(t))
    assert "bge-m3" in fake_ollama.models  # pulled on first use
    assert src.title == "Физика 8 класс" and src.chunks >= 1 and any("Изучаю" in s for s in stages)
    kb.add_file(tmp_path / "Биология.md")
    hits = kb.search("как связаны сила тока и напряжение по закону Ома")
    assert hits and hits[0].source == "Физика 8 класс" and "I = U / R" in hits[0].text
    hits = kb.search("что выделяют растения при фотосинтезе")
    assert hits[0].source == "Биология"
    assert "Физика 8 класс" in kb.prompt_hint() and "search_knowledge" in kb.prompt_hint()
    assert kb.delete(src.id) and [s.title for s in kb.sources()] == ["Биология"]
    assert all(h.source != "Физика 8 класс" for h in kb.search("закон Ома сила тока"))


def test_agent_answers_from_knowledge(app, fake_ollama, tmp_path):
    fake_ollama.models.append("bge-m3")
    (tmp_path / "ohm.txt").write_text(PHYSICS, encoding="utf-8")
    app.knowledge.settings.min_score = 0.2
    app.knowledge.add_file(tmp_path / "ohm.txt")
    fake_ollama.turns = [tool_turn("search_knowledge", {"query": "закон Ома сила тока"}),
                         text_turn("По вашему учебнику: I = U / R.")]
    events = list(app.ask(app.conversations.create(), "Что такое закон Ома?"))
    reqs = fake_ollama.chat_requests()
    assert "«ohm»" in reqs[0]["messages"][0]["content"]  # the model is told the base exists
    tool_result = reqs[1]["messages"][-1]
    assert tool_result["tool_name"] == "search_knowledge" and "I = U / R" in tool_result["content"]
    assert events[-1].text == "По вашему учебнику: I = U / R."


@pytest.mark.skipif(os.environ.get("JARVIS_TEST_NET") != "1", reason="set JARVIS_TEST_NET=1")
def test_real_web_page():
    from jarvis.knowledge.extract import read_url

    # Wikipedia refuses GitHub's data-centre IPs (403 even for its API), so CI reads another real site.
    doc = read_url("https://docs.python.org/3/tutorial/introduction.html")
    assert "python" in doc.text.lower() and len(doc.text) > 2000, doc.title
    assert "Introduction" in doc.title
