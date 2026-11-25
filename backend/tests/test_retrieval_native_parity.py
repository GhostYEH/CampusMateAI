"""Differential tests: Rust BM25 index versus rank_bm25 and RetrievalService.

These tests pin the behavior of the resident index against the original
implementation over the repository's evaluation corpus, edge queries and
metadata combinations. They are skipped only when the native extension has not
been built for this checkout.
"""

from __future__ import annotations

import json
import math
import threading
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

import pytest
from rank_bm25 import BM25Okapi

from app.models.document import ChunkRow, DocumentRow
from app.services import retrieval_service as retrieval_module
from app.services.retrieval_service import RetrievalService
from app.utils.native_units import load_native_module
from app.utils.text_utils import chunk_text, tokenize_zh

_NATIVE = load_native_module(
    "app.utils._retrieval_native", "RUST_ANYTHING_UNIT_RETRIEVAL"
)
_NATIVE_MISSING = _NATIVE is None

FIXTURE_DIR = Path(__file__).resolve().parent / "fixtures"


def _corpus():
    data = json.loads(
        (FIXTURE_DIR / "retrieval_evaluation_corpus.json").read_text(encoding="utf-8")
    )
    documents = []
    chunks = []
    for index, entry in enumerate(data["documents"]):
        document_id = f"doc-{index}"
        documents.append(
            DocumentRow(
                document_id=document_id,
                title=entry["title"],
                content_text=entry["content"],
                raw_text=entry["content"],
                is_official=index % 2 == 0,
                is_expired=index == 4,
                updated_at="2026-11-01T00:00:00+00:00"
                if index % 2 == 0
                else "2025-06-01T00:00:00+00:00",
            )
        )
        for position, piece in enumerate(chunk_text(entry["content"], 120, 30)):
            chunks.append(
                ChunkRow(
                    chunk_id=f"{document_id}-c{position}",
                    document_id=document_id,
                    section="正文",
                    position=position,
                    content=piece,
                )
            )
    return documents, chunks


def _repository(documents, chunks):
    return SimpleNamespace(
        list_documents=lambda: list(documents),
        list_chunks=lambda: list(chunks),
    )


@pytest.fixture(scope="module")
def frozen_now():
    return datetime(2026, 11, 25, 12, 0, tzinfo=timezone.utc)


@pytest.fixture
def corpus():
    documents, chunks = _corpus()
    return documents, chunks, _repository(documents, chunks)


@pytest.fixture(autouse=True)
def _freeze_clock(monkeypatch, frozen_now):
    monkeypatch.setattr(retrieval_module, "_now", lambda: frozen_now)


@pytest.mark.skipif(_NATIVE_MISSING, reason="retrieval native extension is not built")
def test_raw_scores_match_rank_bm25():
    documents, chunks = _corpus()
    tokenized = [
        tokenize_zh(
            " ".join([documents[int(c.chunk_id.split("-")[1])].title] * 2 + [c.content])
        )
        for c in chunks
    ]
    index = _NATIVE.Bm25Index(
        tokenized, [int(c.chunk_id.split("-")[1]) for c in chunks]
    )
    bm25 = BM25Okapi(tokenized)
    queries = [
        "校级奖学金有哪些类型",
        "社会实践学时",
        "课程补退选",
        "活动报名渠道",
        "奖学金 申请 材料",
        "未知词 奖学金",
    ]
    for query in queries:
        tokens = tokenize_zh(query)
        expected = [float(value) for value in bm25.get_scores(tokens)]
        chunks_out = index.search_batch(
            [tokens],
            [list(set(tokens))],
            [0],
            [0.0],
            0.0,
            len(chunks),
            [False] * len(documents),
            [False] * len(documents),
            [0.0] * len(documents),
        )[0]
        produced = dict(chunks_out)
        maximum = max(expected) if expected else 0.0
        for chunk_index, score in produced.items():
            assert math.isclose(
                score, expected[chunk_index] / maximum, rel_tol=1e-12, abs_tol=1e-12
            )


@pytest.mark.skipif(_NATIVE_MISSING, reason="retrieval native extension is not built")
@pytest.mark.parametrize(
    "query",
    [
        "社会实践学分怎么申请",
        "校级奖学金有哪些类型",
        "综合测评材料需要准备什么",
        "课程补退选流程是什么",
        "活动报名有哪些渠道",
        "奖学金 助学金",
        "奖助学金政策",
        "一等",
        "的 了 在",
        "考研宿舍",
        "校级奖学金有哪些类型？一等奖学金多少钱？",
        "社会实践学时不够怎么办；材料丢了能补办吗",
        "",
        "   ",
        "纸质材料提交截止日期",
        "办公室办理地点",
    ],
)
@pytest.mark.parametrize("k", [1, 3, 5, 8])
def test_public_search_matches_python_implementation(corpus, query, k):
    documents, chunks, repository = corpus
    python_service = RetrievalService(repository, use_native=False)
    native_service = RetrievalService(repository, use_native=True)
    expected = python_service.search(query, k=k)
    produced = native_service.search(query, k=k)

    assert [item.chunk.chunk_id for item in produced] == [
        item.chunk.chunk_id for item in expected
    ], query
    assert [item.document.document_id for item in produced] == [
        item.document.document_id for item in expected
    ], query
    for rust_chunk, python_chunk in zip(produced, expected):
        assert math.isclose(
            rust_chunk.score, python_chunk.score, rel_tol=1e-9, abs_tol=1e-12
        )


@pytest.mark.skipif(_NATIVE_MISSING, reason="retrieval native extension is not built")
def test_mark_stale_and_concurrent_queries_use_snapshots(corpus):
    documents, chunks, repository = corpus
    service = RetrievalService(repository, use_native=True)
    assert service.search("校级奖学金有哪些类型", k=3)
    baseline = [
        item.chunk.chunk_id for item in service.search("校级奖学金有哪些类型", k=5)
    ]

    errors: list[BaseException] = []
    started = threading.Event()

    def worker():
        try:
            started.set()
            for _ in range(20):
                result = service.search("校级奖学金有哪些类型", k=5)
                assert [item.chunk.chunk_id for item in result] == baseline
        except BaseException as exc:  # pragma: no cover - failure detail
            errors.append(exc)

    threads = [threading.Thread(target=worker) for _ in range(4)]
    for thread in threads:
        thread.start()
    started.wait(1)
    service.mark_stale()
    service.rebuild()
    for thread in threads:
        thread.join(5)
    assert not errors
    assert [
        item.chunk.chunk_id for item in service.search("校级奖学金有哪些类型", k=5)
    ] == baseline
