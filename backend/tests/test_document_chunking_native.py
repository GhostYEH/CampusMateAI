"""Batch Markdown chunking: repository rows must match the former per-section loop."""

from __future__ import annotations

from app.database.sqlite_db import Database
from app.repositories.document_repository import DocumentRepository
from app.utils import text_utils

_ORIGINAL_NATIVE = text_utils._native


def _legacy_rows(content: str):
    rows = []
    for section_title, section_content in text_utils.extract_sections(content):
        pieces = text_utils.chunk_text(section_content, chunk_size=400, overlap=80)
        if not pieces:
            pieces = [section_content]
        for piece in pieces:
            if piece.strip():
                rows.append((section_title, piece))
    return rows


def _rebuild(monkeypatch, use_native: bool, content: str):
    monkeypatch.setattr(text_utils, "_native", _ORIGINAL_NATIVE if use_native else None)
    repository = DocumentRepository(Database(None))
    document, _ = repository.add_document(
        title="批量分块测试",
        content_text=content,
        raw_text=content,
        source_type="test",
    )
    chunks = repository.list_chunks_for_document(document.document_id)
    return [(chunk.section, chunk.content, chunk.position) for chunk in chunks]


def test_batch_chunking_matches_the_legacy_loop(monkeypatch):
    documents = [
        "",
        "# 只有标题",
        "正文没有任何标题",
        "## 第一节\n\n" + "甲乙丙丁" * 60 + "\n\n## 第二节\n\n短内容",
        "前言\n# 一\r\n内容\u2028# 二\n\n更多",
    ]
    for content in documents:
        expected = _legacy_rows(content)
        produced = _rebuild(monkeypatch, use_native=True, content=content)
        assert [(section, piece) for section, piece, _ in produced] == expected
        assert [position for _, _, position in produced] == list(range(len(expected)))
        fallback = _rebuild(monkeypatch, use_native=False, content=content)
        assert fallback == produced
