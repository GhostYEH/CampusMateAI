"""Synthetic benchmarks for the Rust native units.

The corpus is generated locally, so the numbers are comparable across runs but
not representative of production text mix. Query latency includes the public
`RetrievalService.search` path: jieba tokenization, query preparation, scoring,
filtering, ranking and result-object construction.
"""

from __future__ import annotations

import argparse
import ctypes
from ctypes import wintypes
import io
import math
import os
from pathlib import Path
import random
import statistics
import sys
import time
import wave

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
os.environ.setdefault("RUST_ANYTHING_MODE", "new")

from app.models.document import ChunkRow, DocumentRow  # noqa: E402
from app.services.retrieval_service import RetrievalService  # noqa: E402
from app.utils.text_utils import tokenize_zh  # noqa: E402

tokenize_zh("预热")  # load the jieba dictionary before measuring rebuilds


VOCAB = [f"kw{index:04d}" for index in range(5000)]


class _FakeRepository:
    def __init__(self, chunks, documents):
        self._chunks = chunks
        self._documents = documents

    def list_chunks(self):
        return self._chunks

    def list_documents(self):
        return self._documents


def _current_rss_bytes() -> int:
    if sys.platform == "win32":

        class ProcessMemoryCounters(ctypes.Structure):
            _fields_ = [
                ("cb", wintypes.DWORD),
                ("PageFaultCount", wintypes.DWORD),
                ("PeakWorkingSetSize", ctypes.c_size_t),
                ("WorkingSetSize", ctypes.c_size_t),
                ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                ("PagefileUsage", ctypes.c_size_t),
                ("PeakPagefileUsage", ctypes.c_size_t),
            ]

        kernel32 = ctypes.WinDLL("kernel32")
        kernel32.GetCurrentProcess.restype = wintypes.HANDLE
        psapi = ctypes.WinDLL("psapi")
        psapi.GetProcessMemoryInfo.argtypes = [
            wintypes.HANDLE,
            ctypes.POINTER(ProcessMemoryCounters),
            wintypes.DWORD,
        ]
        psapi.GetProcessMemoryInfo.restype = wintypes.BOOL
        counters = ProcessMemoryCounters()
        if not psapi.GetProcessMemoryInfo(
            kernel32.GetCurrentProcess(),
            ctypes.byref(counters),
            ctypes.sizeof(counters),
        ):
            raise OSError("GetProcessMemoryInfo failed")
        return counters.WorkingSetSize
    with open("/proc/self/statm", encoding="ascii") as handle:
        pages = int(handle.read().split()[1])
    return pages * os.sysconf("SC_PAGE_SIZE")


def _corpus(chunk_count: int, chunks_per_doc: int = 5):
    rng = random.Random(20261125)
    chunks = []
    for index in range(chunk_count):
        content = " ".join(rng.choice(VOCAB) for _ in range(20))
        chunks.append(
            ChunkRow(
                chunk_id=f"c{index}",
                document_id=f"d{index // chunks_per_doc}",
                section=None,
                position=index % chunks_per_doc,
                content=content,
            )
        )
    documents = [
        DocumentRow(
            document_id=f"d{index}",
            title=f"文档{index}",
            is_official=index % 7 == 0,
            updated_at="2026-11-20T00:00:00+08:00",
        )
        for index in range((chunk_count + chunks_per_doc - 1) // chunks_per_doc)
    ]
    return chunks, documents


def _percentile(values, fraction):
    ordered = sorted(values)
    if not ordered:
        return float("nan")
    position = (len(ordered) - 1) * fraction
    lower = math.floor(position)
    upper = math.ceil(position)
    if lower == upper:
        return ordered[lower]
    return ordered[lower] * (upper - position) + ordered[upper] * (position - lower)


def bench_retrieval(sizes, queries=40):
    for size in sizes:
        chunks, documents = _corpus(size)
        repo = _FakeRepository(chunks, documents)
        for name, use_native in (("native", True), ("python", False)):
            service = RetrievalService(repo, use_native=use_native)
            rss_before = _current_rss_bytes()
            started = time.perf_counter()
            service.rebuild()
            rebuild_ms = (time.perf_counter() - started) * 1000
            rss_after = _current_rss_bytes()
            hot = [
                " ".join([VOCAB[(index * 17) % len(VOCAB)]]) for index in range(queries)
            ]
            for query in hot:
                service.search(query, k=5, min_absolute_score=0.0, min_score_ratio=0.0)
            started = time.perf_counter()
            for query in hot:
                service.search(query, k=5, min_absolute_score=0.0, min_score_ratio=0.0)
            elapsed = [(time.perf_counter() - started) * 1000 / len(hot)]
            # Repeat one-at-a-time to get a distribution rather than one batch mean.
            samples = []
            for query in hot:
                started = time.perf_counter()
                service.search(query, k=5, min_absolute_score=0.0, min_score_ratio=0.0)
                samples.append((time.perf_counter() - started) * 1000)
            print(
                f"retrieval chunks={size} mode={name} rebuild_ms={rebuild_ms:.1f} "
                f"median_ms={statistics.median(samples):.2f} "
                f"p95_ms={_percentile(samples, 0.95):.2f} "
                f"rss_delta_mb={(rss_after - rss_before) / (1024 * 1024):.1f} "
                f"batch_mean_ms={elapsed[0]:.2f}"
            )


def _wav_bytes(samples, sample_rate=16000):
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as writer:
        writer.setnchannels(1)
        writer.setsampwidth(2)
        writer.setframerate(sample_rate)
        writer.writeframes(
            b"".join(
                int(value * 32767).to_bytes(2, "little", signed=True)
                for value in samples
            )
        )
    return buffer.getvalue()


def bench_asr(seconds=(15, 30, 60), repeats=20):
    import numpy as np

    from app.services.asr import sense_voice
    from app.services.asr.sense_voice import _resample_python

    if sense_voice._native is None:
        raise SystemExit("ASR native extension missing; run scripts/build_native.py")

    def decode_numpy(payload):
        return (np.frombuffer(payload[44:], dtype="<i2") / 32768.0).tolist()

    def gain_numpy(samples):
        audio = np.asarray(samples, dtype=np.float64)
        rms = float(np.sqrt(np.mean(audio * audio)))
        peak = float(np.max(np.abs(audio)))
        if rms <= 0.0:
            return samples, 1.0
        gain = min(100.0, 0.02 / rms)
        gain = min(gain, 0.95 / peak) if peak > 0.0 else gain
        if gain <= 1.0:
            return samples, 1.0
        return (audio * gain).tolist(), gain

    for duration in seconds:
        samples = [
            0.02 * math.sin(2 * math.pi * 440 * index / 16000)
            for index in range(duration * 16000)
        ]
        data = _wav_bytes(samples)
        rows = {}
        for name, decode, gain in (
            (
                "native",
                sense_voice.decode_wav_pcm16_mono,
                sense_voice.bounded_analysis_gain,
            ),
            ("numpy", decode_numpy, gain_numpy),
        ):
            started = time.perf_counter()
            for _ in range(repeats):
                decode(data)
            decode_ms = (time.perf_counter() - started) * 1000 / repeats
            started = time.perf_counter()
            for _ in range(repeats):
                gain(samples)
            gain_ms = (time.perf_counter() - started) * 1000 / repeats
            rows[name] = (decode_ms, gain_ms)
        upsample = samples[: duration * 4800]
        started = time.perf_counter()
        for _ in range(repeats):
            sense_voice._resample(upsample, 48000, 16000)
        resample_ms = (time.perf_counter() - started) * 1000 / repeats
        started = time.perf_counter()
        for _ in range(repeats):
            _resample_python(upsample, 48000, 16000)
        resample_numpy_ms = (time.perf_counter() - started) * 1000 / repeats
        print(
            f"asr seconds={duration} samples={len(samples)} "
            f"decode_ms={rows['native'][0]:.2f} gain_ms={rows['native'][1]:.2f} "
            f"resample_48k_ms={resample_ms:.2f} | numpy decode_ms={rows['numpy'][0]:.2f} "
            f"gain_ms={rows['numpy'][1]:.2f} resample_ms={resample_numpy_ms:.2f}"
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sizes", default="1000,10000,50000")
    parser.add_argument("--skip-asr", action="store_true")
    args = parser.parse_args()
    bench_retrieval([int(value) for value in args.sizes.split(",")])
    if not args.skip_asr:
        bench_asr()
