"""Audit classroom labels and simple single-camera indicators using public, local data.

This checks what can be claimed from visual cues. It does not evaluate the
MediaPipe models or estimate an individual student's mental state.
"""
from __future__ import annotations

import argparse
import csv
import json
import re
from collections import defaultdict
from itertools import combinations
from pathlib import Path

import numpy as np
from sklearn.metrics import roc_auc_score

RATINGS = {"Highly Disengage": 0, "Disengage": 1, "Engage": 2, "Highly Engage": 3}
WINDOW_MS = 44_000


def rating_agreement(root: Path) -> dict:
    """Compare all unordered rater pairs for the same CMOSE participant and clip."""
    groups = defaultdict(dict)
    files = sorted(root.glob("video_*-rater*.json"))
    if not files:
        raise ValueError("Expected the CMOSE ratings directory")
    for path in files:
        match = re.fullmatch(r"video_(\d+)-rater(\d+)\.json", path.name)
        if not match:
            raise ValueError("Unexpected CMOSE rating filename")
        session, rater = match.groups()
        for clip in json.loads(path.read_bytes()):
            for person in clip["people"]:
                category = person["category"]
                if category in ("", "NA") or not person["name"]:
                    continue
                key = (session, clip["clipIdx"], clip["startFrame"], clip["endFrame"], person["name"])
                if rater in groups[key]:
                    raise ValueError("A rater submitted duplicate scores for a clip")
                groups[key][rater] = RATINGS[category]
    pairs = exact = binary = covered = 0
    for group in groups.values():
        covered += len(group) >= 2
        for a, b in combinations(group.values(), 2):
            pairs += 1
            exact += a == b
            binary += (a >= 2) == (b >= 2)
    if not pairs:
        raise ValueError("No comparable rater pairs")
    return {"files": len(files), "rated_by_two_or_more": covered, "pairs": pairs, "exact_pairs": exact,
            "agreement_4": round(exact / pairs, 4), "agreement_2": round(binary / pairs, 4)}


def probe_windows(path: Path):
    """Use only uninterrupted playback preceding a probe, never its response time."""
    training, probes = [], []
    paused_at = playing_since = previous = video = None
    with path.open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream):
            # Despite the suffix, this export uses host milliseconds, like Beam sys_time.
            now = int(float(row["system_time_sec"]))
            if row["video_uid"] != video or previous is None or not 0 <= now - previous <= 1000:
                video = row["video_uid"]
                paused_at = playing_since = None
            previous = now
            if row["is_paused"] == "1":
                if paused_at is None:
                    paused_at = now
                    if video == "training" and playing_since is not None:
                        training.append((playing_since, now))
                continue
            if paused_at is not None:
                # v9 logs the answer on the first resumed tick, possibly as "2.0".
                key = row["engagement_report"].strip()
                if (video != "training" and playing_since is not None and paused_at - playing_since >= WINDOW_MS
                        and key not in ("", "X", "N/A")):
                    rating = float(key)
                    if rating not in (1, 2, 3, 4, 5):
                        raise ValueError("Unexpected EduGage rating")
                    probes.append((paused_at, int(rating)))
                paused_at = playing_since = None
            if playing_since is None:
                playing_since = now
    return training, probes


def beam_scores(path: Path, training, probes):
    """90th percentile head angle and gaze distance relative to practice medians."""
    names = ("sys_time", "head_conf_int", "rot_m13", "rot_m23", "rot_m33",
             "gaze_conf_int", "gaze_por_x", "gaze_por_y")
    with path.open(encoding="utf-8-sig") as stream:
        header = next(csv.reader(stream))
        data = np.loadtxt(stream, delimiter=",", usecols=[header.index(s) for s in names], ndmin=2)
    clock = data[:, 0]
    if not np.isfinite(clock).all():
        raise ValueError("Missing Beam timestamps")
    # Two released streams contain a backward clock jump. Omit windows
    # overlapping ambiguous time rather than stitching both sides together.
    jumps = [(clock[i + 1], clock[i]) for i in np.flatnonzero(np.diff(clock) < 0)]
    if jumps:
        probes = [(end, rating) for end, rating in probes
                  if not any(end > a and end - WINDOW_MS <= b for a, b in jumps)]
        data = data[np.argsort(clock, kind="stable")]
        clock = data[:, 0]
    practice = np.zeros(len(clock), dtype=bool)
    for start, stop in training:
        practice |= (clock >= start) & (clock < stop)
    for a, b in jumps:
        practice &= (clock < a) | (clock > b)
    scores = {}
    for name, confidence, points in (("head", data[:, 1], data[:, 2:5]), ("gaze", data[:, 5], data[:, 6:8])):
        good = (confidence > 0) & np.isfinite(points).all(axis=1)
        if name == "head":
            lengths = np.linalg.norm(points, axis=1)
            good &= np.abs(lengths - 1) < 0.02
        if not np.any(good & practice):
            continue
        origin = np.median(points[good & practice], axis=0)
        if name == "head":
            # The third rotation-matrix column is the head's forward axis.
            if np.linalg.norm(origin) < 0.5:
                continue
            origin /= np.linalg.norm(origin)
            points = points / np.where(good, lengths, 1)[:, None]
            values = np.degrees(np.arccos(np.clip(points @ origin, -1, 1)))
        else:
            values = np.linalg.norm(points - origin, axis=1)
        scores[name] = []
        for end, rating in probes:
            start = end - WINDOW_MS
            i, j = np.searchsorted(clock, [start, end])
            valid = good[i:j]
            seconds = np.unique((clock[i:j][valid] - start) // 1000)
            if len(seconds) < 0.8 * WINDOW_MS / 1000:
                continue
            scores[name].append((rating >= 3, float(np.percentile(values[i:j][valid], 90))))
    return scores


def difficulty_audit(root: Path) -> dict:
    """Rank high vs low reported difficulty within each participant. No model fitting."""
    participants = defaultdict(lambda: defaultdict(list))
    probe_count = 0
    sessions = sorted(root.rglob("*_engagement_log.csv"))
    if not sessions:
        raise ValueError("Expected EduGage engagement logs")
    seen = set()
    for log in sessions:
        prefix = log.name.removesuffix("_engagement_log.csv")
        if prefix in seen:
            raise ValueError("Duplicate EduGage session")
        seen.add(prefix)
        training, probes = probe_windows(log)
        probe_count += len(probes)
        beam = log.with_name(prefix + "_BeamEyeTracker.csv")
        scores = beam_scores(beam, training, probes)
        for name, rows in scores.items():
            participants[name][prefix.rsplit("_", 1)[0]].extend(rows)
    output = {}
    for name, groups in participants.items():
        aucs = []
        total = positives = 0
        for rows in groups.values():
            if len({high for high, _ in rows}) < 2:
                continue
            labels, scores = zip(*rows)
            aucs.append(roc_auc_score(labels, scores))
            total += len(labels)
            positives += sum(labels)
        if aucs:
            samples = np.random.default_rng(2026).choice(aucs, size=(10_000, len(aucs))).mean(axis=1)
            output[name] = {"participants": len(aucs), "windows": total, "higher_difficulty": positives,
                            "mean_auc": round(float(np.mean(aucs)), 4),
                            "participant_bootstrap_95": np.percentile(samples, [2.5, 97.5]).round(4).tolist()}
    if not output:
        raise ValueError("No participants with practice data and both difficulty levels")
    return {"sessions": len(sessions), "continuous_probes": probe_count, **output}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cmose", type=Path, help="CMOSE ratings directory")
    parser.add_argument("--edugage", type=Path, help="EduGage raw participant folders")
    args = parser.parse_args()
    if not args.cmose and not args.edugage:
        parser.error("Pass --cmose or --edugage")
    if args.cmose:
        print("CMOSE rater agreement", json.dumps(rating_agreement(args.cmose)))
    if args.edugage:
        print("EduGage within-person ranking", json.dumps(difficulty_audit(args.edugage)))
