"""Verify the Rust behavior tensors against the real MindSpore-exported ONNX models.

The host Python environment has ONNX Runtime (the Harmony runtime is MindSpore
Lite, so this checks model behavior, not the device runtime). It feeds tensors
produced by the Rust oracle and reports logits plus the distance of each sample
to the V3.4 confidence/margin thresholds.

Usage:
    python harmony/tools/verify-behavior-model.py --oracle <behavior-oracle.exe>
"""
from __future__ import annotations

import argparse
import math
from pathlib import Path
import struct
import subprocess
from tempfile import TemporaryDirectory

import numpy as np
import onnxruntime as ort

ROOT = Path(__file__).resolve().parents[2]
V34_MODEL = ROOT / "android/app/src/main/assets/models/behavior/campusmate_behavior_v34.onnx"
TSM_MODEL = ROOT / "android/app/src/main/assets/models/behavior/campusmate_tsm_mobilenetv2_v4.onnx"
SIZE = 224
MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float64)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float64)
TEMPERATURE = 4.841172366232762
MIN_CONFIDENCE = 0.30
MIN_MARGIN = 0.05
LABELS = ["READ", "WRITE", "PHONE_INTERACTION", "NO_VISIBLE_STUDY"]


def solid(width, height, rgb):
    pixels = np.empty((height, width, 4), dtype=np.uint8)
    pixels[..., :3] = rgb
    pixels[..., 3] = 255
    return pixels.tobytes()


def gradient(width, height):
    x = np.arange(width, dtype=np.uint16)[None, :]
    y = np.arange(height, dtype=np.uint16)[:, None]
    rgba = np.empty((height, width, 4), dtype=np.uint8)
    rgba[..., 0] = (x * 4) % 256
    rgba[..., 1] = (y * 6) % 256
    rgba[..., 2] = (x + y) % 256
    rgba[..., 3] = 255
    return rgba.tobytes()


def run_oracle(oracle, work, mode, raw, width, height, box, output):
    args = [oracle, mode, str(raw), str(width), str(height)]
    if mode == "nchw":
        args.extend(str(value) for value in box)
    args.append(str(output))
    subprocess.run(args, check=True)
    data = np.fromfile(output, dtype="<f4")
    assert data.size == 3 * SIZE * SIZE
    return data.reshape(3, SIZE, SIZE)


def decode(logits):
    scaled = logits / TEMPERATURE
    probabilities = np.exp(scaled - scaled.max())
    probabilities /= probabilities.sum()
    order = np.argsort(probabilities)[::-1]
    best, second = int(order[0]), int(order[1])
    confidence = float(probabilities[best])
    margin = confidence - float(probabilities[second])
    accepted = confidence >= MIN_CONFIDENCE and margin >= MIN_MARGIN
    return {
        "label": LABELS[best] if accepted else "CONTINUE_OBSERVING",
        "confidence": confidence,
        "margin": margin,
        "distance_to_threshold": min(abs(confidence - MIN_CONFIDENCE), abs(margin - MIN_MARGIN)),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--oracle", required=True)
    args = parser.parse_args()
    v34 = ort.InferenceSession(str(V34_MODEL), providers=["CPUExecutionProvider"])
    tsm = ort.InferenceSession(str(TSM_MODEL), providers=["CPUExecutionProvider"])

    samples = [
        ("solid-red", solid(37, 29, (255, 0, 0)), 37, 29, (5, 4, 30, 24)),
        ("gradient", gradient(61, 41), 61, 41, (3.5, 2.25, 55.5, 36.75)),
        ("edge-roi", gradient(100, 40), 100, 40, (-4, 2, 96, 44)),
        ("dark", solid(40, 30, (3, 6, 9)), 40, 30, (4, 3, 36, 27)),
    ]
    results = []
    with TemporaryDirectory() as directory:
        work = Path(directory)
        for name, raw_bytes, width, height, box in samples:
            raw = work / f"{name}.raw"
            raw.write_bytes(raw_bytes)
            tensor = run_oracle(args.oracle, work, "nchw", raw, width, height, box, work / f"{name}.nchw")
            logits = v34.run(None, {"input": tensor[None, ...].astype(np.float32)})[0][0]
            decoded = decode(logits)
            results.append(decoded)
            print(f"v34 {name}: logits={logits.round(4).tolist()} {decoded}")

        # TSM consumes eight NCHW frames without ImageNet normalization and
        # returns raw 0..255 CHW values.
        frames = []
        for index, (name, raw_bytes, width, height, box) in enumerate(samples[:2] * 4):
            raw = work / f"tsm-{index}.raw"
            raw.write_bytes(raw_bytes)
            frames.append(run_oracle(args.oracle, work, "chw", raw, width, height, None, work / f"tsm-{index}.chw"))
        batch = np.stack(frames, axis=0)[None, ...].astype(np.float32)
        logits = tsm.run(None, {"frames": batch})[0]
        print(f"tsm logits shape={logits.shape} values={np.round(logits, 4).tolist()}")

    closest = min(results, key=lambda item: item["distance_to_threshold"])
    print(f"closest threshold distance: {closest['distance_to_threshold']:.4f} ({closest})")
    if not all(math.isfinite(item["confidence"]) for item in results):
        raise SystemExit("non-finite model confidence")


if __name__ == "__main__":
    main()
