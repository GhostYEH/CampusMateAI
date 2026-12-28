#!/usr/bin/env python3
"""Export a RuntimeAssetManifest for one world from the asset-index.

Reads a WorldSpec snapshot or a compiled RuntimeWorldBundle, collects every
assetId referenced by the world, resolves them against ``asset-index.json``,
and writes a manifest conforming to
``runtime-world-bundle-schema.json#/$defs/RuntimeAssetManifest``.

Stdlib only. Referenced assetIds absent from the index are fatal: the exporter
exits non-zero and lists them; it never fabricates records.

Examples
--------
    python export_runtime_manifest.py \
        --bundle architecture/world-generation/build/world.rank-basin/bundle.json \
        --out godot-client/data/asset-manifest-world.rank-basin.json --copy

    python export_runtime_manifest.py \
        --world-spec world-spec.snapshot.json --out manifest.json
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

DB_DIR = Path(__file__).resolve().parent.parent
INDEX = DB_DIR / "asset-index.json"
PROJECT_ROOT = DB_DIR.parent.parent
DEFAULT_MODELS_DIR = PROJECT_ROOT / "godot-client" / "assets" / "models"
GLOBAL_MANIFEST = PROJECT_ROOT / "godot-client" / "data" / "asset-manifest.json"
DATA_DIR = PROJECT_ROOT / "godot-client" / "data"


def guard_out_path(out_raw: str) -> Path:
    """Reject writes to the global manifest; enforce single-world naming.

    The global 138-asset manifest is owned solely by the template-batch
    exporter ``architecture/world-templates/tools/export-runtime-manifest.mjs``.
    This per-world cutter must never overwrite it (11:05:14 clobber incident).
    Single-world manifests live at
    ``godot-client/data/asset-manifest-world.<worldId>.json`` or under a
    ``build/`` directory.
    """
    out_path = Path(out_raw).resolve()
    if str(out_path).lower() == str(GLOBAL_MANIFEST.resolve()).lower():
        print(
            "ERROR: 全局清单只允许由 "
            "architecture/world-templates/tools/export-runtime-manifest.mjs 生成；"
            "单世界导出器不得写 godot-client/data/asset-manifest.json。",
            file=sys.stderr,
        )
        raise SystemExit(2)
    try:
        out_path.relative_to(DATA_DIR.resolve())
        in_data_dir = True
    except ValueError:
        in_data_dir = False
    if in_data_dir and not out_path.name.startswith("asset-manifest-world."):
        print(
            "ERROR: 单世界清单只允许写 "
            "godot-client/data/asset-manifest-world.<worldId>.json 或 build 目录。",
            file=sys.stderr,
        )
        raise SystemExit(2)
    return out_path


def slug_from_id(asset_id: str) -> str:
    """Runtime slug: dot-separated assetId -> hyphenated file stem.

    ``env.arch-01`` -> ``env-arch-01``. The source GLB path always comes from
    the index ``filePath``; the slug is only the runtime destination name.
    """
    return asset_id.replace(".", "-")


def load_json(path: Path) -> dict:
    with path.open(encoding="utf-8") as f:
        return json.load(f)


def collect_referenced_asset_ids(node, acc: set) -> None:
    """Recursively gather every referenced assetId from a spec/bundle.

    ``missingAssets[].requestId`` uses a different key and is intentionally
    excluded: documented gaps are not references to resolve.
    """
    if isinstance(node, dict):
        for key, value in node.items():
            if key == "assetId" and isinstance(value, str):
                acc.add(value)
            elif key == "assetRefs" and isinstance(value, list):
                for item in value:
                    if isinstance(item, str):
                        acc.add(item)
            else:
                collect_referenced_asset_ids(value, acc)
    elif isinstance(node, list):
        for item in node:
            collect_referenced_asset_ids(item, acc)


def read_sidecar(rec: dict) -> dict | None:
    """Read the per-asset sidecar JSON next to the GLB, if present."""
    glb = PROJECT_ROOT / rec["filePath"]
    sidecar = glb.with_suffix(".json")
    if sidecar.exists():
        try:
            return load_json(sidecar)
        except (OSError, json.JSONDecodeError):
            return None
    return None


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()


def build_record(rec: dict, sidecar: dict | None) -> dict:
    dim = rec["dimensions"]
    size = [dim["width"], dim["height"], dim["depth"]]
    runtime = (sidecar or {}).get("runtime", {}) or {}
    yaw = runtime.get("yawDeg", 0.0)
    perf = rec.get("performance", {})
    lic = rec.get("license", {})
    license_out = {
        "spdx": lic.get("spdx"),
        "name": lic.get("name"),
        "url": lic.get("url"),
        "attributionRequired": lic.get("attributionRequired"),
        "file": lic.get("file"),
    }
    return {
        "id": rec["assetId"],
        "slug": slug_from_id(rec["assetId"]),
        "name": rec["assetName"],
        "category": rec["category"],
        "group": (sidecar or {}).get("group", ""),
        "slot": (sidecar or {}).get("slot", ""),
        "purpose": rec.get("semanticRole", ""),
        "tags": list(rec.get("semanticTags", [])),
        "license": license_out,
        "files": {
            "glb": rec["filePath"],
            "preview": rec.get("previewPath"),
            "thumbnail": rec.get("thumbnailPath"),
        },
        "dimensions": {"unit": dim.get("unit", "m"), "size": size},
        "runtime": {
            "scale": rec.get("runtimeScale", 1.0),
            "yawDeg": yaw,
            "collision": rec.get("collisionStatus"),
            "upAxis": "Y",
            "forwardAxis": rec.get("forwardAxis", "+Z"),
        },
        "semanticTags": list(rec.get("semanticTags", [])),
        "compositionSlots": list(rec.get("compositionSlots", [])),
        "performance": {
            "triangleTier": perf.get("triangleTier"),
            "triangleCount": perf.get("triangleCount"),
            "drawCallEstimate": perf.get("drawCallEstimate"),
            "materialCount": perf.get("materialCount"),
            "textureMemoryKB": perf.get("textureMemoryKB"),
            "webCostClass": perf.get("webCostClass"),
            "recommendedLod": perf.get("recommendedLod"),
        },
    }


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        description="Export RuntimeAssetManifest from asset-index for one world."
    )
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--world-spec", help="WorldSpec snapshot JSON file")
    source.add_argument("--bundle", help="RuntimeWorldBundle JSON file")
    parser.add_argument("--out", required=True, help="output manifest JSON file")
    parser.add_argument("--models-dir", default=str(DEFAULT_MODELS_DIR),
                        help="destination models directory for GLB copy")
    parser.add_argument("--copy", action="store_true",
                        help="copy GLBs into --models-dir (idempotent: identical sha256 skipped)")
    parser.add_argument("--index", default=str(INDEX), help="override asset-index.json path")
    args = parser.parse_args(argv)

    out_path = guard_out_path(args.out)

    t0 = time.perf_counter()
    index = load_json(Path(args.index))
    by_id = {a["assetId"]: a for a in index["assets"]}

    if args.bundle:
        bundle = load_json(Path(args.bundle))
        spec = bundle.get("worldSpec", bundle)
        world_id = bundle.get("worldId") or spec.get("worldId") or "unknown"
        source_kind = "bundle"
    else:
        spec = load_json(Path(args.world_spec))
        world_id = spec.get("worldId") or "unknown"
        source_kind = "world-spec"

    referenced: set = set()
    collect_referenced_asset_ids(spec, referenced)

    # Policy: referenced assetIds must exist in the index. Never fabricate.
    missing = sorted(a for a in referenced if a not in by_id)
    if missing:
        print(f"ERROR: {len(missing)} referenced assetId(s) absent from asset-index:",
              file=sys.stderr)
        for asset_id in missing:
            print(f"  - {asset_id}", file=sys.stderr)
        print("Refusing to fabricate manifest records.", file=sys.stderr)
        return 2

    records = []
    source_missing = []
    for asset_id in sorted(referenced):
        rec = by_id[asset_id]
        src_glb = PROJECT_ROOT / rec["filePath"]
        if not src_glb.exists():
            source_missing.append(asset_id)
            continue
        sidecar = read_sidecar(rec)
        records.append(build_record(rec, sidecar))

    if source_missing:
        print(f"ERROR: {len(source_missing)} indexed GLB file(s) missing on disk:",
              file=sys.stderr)
        for asset_id in source_missing:
            print(f"  - {asset_id}", file=sys.stderr)
        return 3

    models_dir = Path(args.models_dir)
    copied = skipped = overwritten = 0
    bytes_copied = 0
    if args.copy:
        models_dir.mkdir(parents=True, exist_ok=True)
        for record in records:
            rec = by_id[record["id"]]
            src_glb = PROJECT_ROOT / rec["filePath"]
            dest = models_dir / f"{record['slug']}.glb"
            if dest.exists():
                if sha256_file(dest) == sha256_file(src_glb):
                    skipped += 1
                    continue
                overwritten += 1
            else:
                copied += 1
            data = src_glb.read_bytes()
            dest.write_bytes(data)
            bytes_copied += len(data)

    index_path = Path(args.index)
    try:
        source_index = index_path.relative_to(PROJECT_ROOT).as_posix()
    except ValueError:
        source_index = str(index_path)

    manifest = {
        "manifestVersion": "runtime-asset-manifest/1.0",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "sourceIndex": source_index,
        "counts": {
            "worldId": world_id,
            "referenced": len(referenced),
            "exported": len(records),
            "missing": 0,
            "copied": copied,
            "skippedIdentical": skipped,
            "overwritten": overwritten,
            "bytesCopied": bytes_copied,
        },
        "assets": records,
    }

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    elapsed_ms = (time.perf_counter() - t0) * 1000
    summary = {
        "worldId": world_id,
        "source": source_kind,
        "referenced": len(referenced),
        "exported": len(records),
        "copy": args.copy,
        "copied": copied,
        "skippedIdentical": skipped,
        "overwritten": overwritten,
        "bytesCopied": bytes_copied,
        "elapsedMs": round(elapsed_ms, 2),
        "out": str(out_path),
    }
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
