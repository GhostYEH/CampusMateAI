"""Differential tests for the ASR pre-processing kernel."""

from __future__ import annotations

import io
import math
import wave

import pytest

from app.services.asr import sense_voice
from app.services.asr.sense_voice import (
    _bounded_analysis_gain_python,
    _resample_python,
    bounded_analysis_gain,
    compute_crest_factor,
    compute_rms,
    decode_wav_pcm16_mono,
    has_speech_content,
)

pytestmark = pytest.mark.skipif(
    sense_voice._native is None, reason="ASR native extension is not built"
)


def _wav_bytes(samples, sample_rate=16000):
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as writer:
        writer.setnchannels(1)
        writer.setsampwidth(2)
        writer.setframerate(sample_rate)
        writer.writeframes(
            b"".join(
                int(sample).to_bytes(2, "little", signed=True) for sample in samples
            )
        )
    return buffer.getvalue()


@pytest.mark.parametrize(
    "samples",
    [
        [],
        [0],
        [-32768, 32767, 0, 1, -1],
        [12345] * 1600,
    ],
)
def test_decoding_matches_the_python_path(samples):
    data = _wav_bytes(samples)
    native = decode_wav_pcm16_mono(data)
    original = sense_voice._native
    sense_voice._native = None
    try:
        python = decode_wav_pcm16_mono(data)
    finally:
        sense_voice._native = original
    assert native[1] == python[1]
    assert native[0] == python[0]


@pytest.mark.parametrize(
    "samples, source_rate",
    [
        ([], 48000),
        ([0.5], 48000),
        ([0.5, 0.5], 48000),
        ([0.5] * 480, 48000),
        ([0.5] * 800, 8000),
        ([0.1 * math.sin(2 * math.pi * 1000 * i / 48000) for i in range(4800)], 48000),
        ([0.1 * math.sin(2 * math.pi * 12000 * i / 48000) for i in range(4800)], 48000),
    ],
)
def test_resampling_matches_numpy_within_tolerance(samples, source_rate):
    native = sense_voice._resample(samples, source_rate, 16000)
    python = _resample_python(samples, source_rate, 16000)
    assert len(native) == len(python)
    if samples:
        assert max(abs(a - b) for a, b in zip(native, python)) < 1e-9
        assert compute_rms(native) == pytest.approx(
            compute_rms(python), rel=1e-9, abs=1e-12
        )


@pytest.mark.parametrize(
    "samples",
    [
        [],
        [0.0] * 100,
        [0.001, -0.001] * 800,
        [0.5, -0.5] * 800,
        [0.0001] * 2048,
        [0.95, -0.95, 0.1],
    ],
)
def test_bounded_gain_matches_the_python_path(samples):
    native_list, native_gain = bounded_analysis_gain(
        samples, target_rms=0.02, max_gain=100.0, peak_limit=0.95
    )
    python_list, python_gain = _bounded_analysis_gain_python(
        samples, target_rms=0.02, max_gain=100.0, peak_limit=0.95
    )
    assert native_gain == python_gain
    assert (
        max((abs(a - b) for a, b in zip(native_list, python_list)), default=0.0) == 0.0
    )


def test_bounded_gain_uses_python_if_native_float_conversion_overflows():
    samples = [0.0005, -0.0005]
    assert bounded_analysis_gain(samples, max_gain=10**400) == ([0.02, -0.02], 40.0)


@pytest.mark.parametrize(
    "samples",
    [
        [],
        [0.0] * 1600,
        [0.001] * 1600,
        [0.01] * 1600,
        [0.1, 0.0, 0.1, 0.0] * 400,
        [0.5, -0.5] * 800,
        [0.01] * 100,
    ],
)
def test_energy_gate_matches_the_python_thresholds(samples):
    native = sense_voice._native.has_speech_content(samples, 16000, 0.008, 1.5, 0.35)
    original = sense_voice._native
    sense_voice._native = None
    try:
        python = has_speech_content(
            samples, 16000, min_rms=0.008, min_crest=1.5, min_dynamic_seconds=0.35
        )
    finally:
        sense_voice._native = original
    assert native == python


def test_native_boundaries_for_truncated_and_long_inputs():
    from app.services.asr.sense_voice import AsrAudioTooLongError, AsrInvalidAudioError

    with pytest.raises(AsrInvalidAudioError):
        decode_wav_pcm16_mono(b"")
    with pytest.raises(AsrInvalidAudioError):
        decode_wav_pcm16_mono(b"not a wav")
    with pytest.raises(AsrAudioTooLongError):
        decode_wav_pcm16_mono(_wav_bytes([0] * 16000), max_seconds=0.5)
    assert compute_crest_factor([], 16000) is None
