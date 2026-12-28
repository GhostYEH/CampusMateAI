#!/usr/bin/env python3
"""Final self-check for the 138-asset database and its deliverables.

Exit code 0 = all checks pass; 1 = at least one failure. No network, no writes.
"""
from __future__ import annotations

import json
import hashlib
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
DB = ROOT / "architecture" / "asset-database"
INDEX = DB / "asset-index.json"
SCHEMA = DB / "asset-database-schema.json"
MANIFEST = ROOT / "assets" / "manifest" / "asset-manifest-v2.json"

DOCS = [
    "retrieval-rules.md",
    "asset-compatibility.md",
    "asset-composition-rules.md",
    "missing-asset-policy.md",
    "retrieval-api.md",
    "performance-budget.md",
]
REPORTS = ["00-count-audit.md", "01-index-verification.md", "02-missing-assets.md", "path-audit.md"]
QUERIES = ["physics-lab-mechanics", "matrix-rank-equation-clinic"]
REQUIRED_TOP = [
    "schemaVersion", "generatedAt", "sourceManifest", "conventions", "taxonomies",
    "stats", "indices", "compositionBundles", "verification", "assets",
]
EXPECTED_CATEGORY = {
    "building": 6, "character": 6, "decoration": 9, "equipment": 20,
    "furniture": 23, "interactive": 12, "nature": 45, "structure": 17,
}

failures: list[str] = []
notes: list[str] = []


def check(cond, msg):
    if cond:
        return True
    failures.append(msg)
    return False


def load(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:  # noqa: BLE001
        failures.append(f"JSON parse failed: {path}: {exc}")
        return None


def main() -> int:
    index = load(INDEX)
    schema = load(SCHEMA)
    manifest = load(MANIFEST)
    if not index or not schema or not manifest:
        print("FAIL: cannot load core JSON")
        return 1

    for key in REQUIRED_TOP:
        check(key in index, f"index missing top-level key: {key}")
    for key in ("$schema", "$id", "title", "$defs", "required", "properties"):
        check(key in schema, f"schema missing key: {key}")

    assets = index["assets"]
    manifest_assets = manifest["assets"]
    check(len(assets) == 138, f"asset count is {len(assets)}, expected 138")
    check(len(manifest_assets) == 138, f"manifest count is {len(manifest_assets)}, expected 138")
    check(index["sourceManifest"]["assetCount"] == 138, "sourceManifest.assetCount != 138")
    actual_hash = hashlib.sha256(MANIFEST.read_bytes()).hexdigest()
    check(index["sourceManifest"]["sha256"] == actual_hash,
          "sourceManifest.sha256 != actual manifest hash")

    ids = [a["assetId"] for a in assets]
    check(len(ids) == len(set(ids)), "duplicate assetId in index")
    manifest_ids = {a["assetId"] for a in manifest_assets}
    check(set(ids) == manifest_ids, "index assetIds != manifest assetIds")

    # Original 23 fields must be preserved verbatim.
    manifest_by_id = {a["assetId"]: a for a in manifest_assets}
    original_diffs = []
    for a in assets:
        src = manifest_by_id.get(a["assetId"], {})
        for key, value in src.items():
            if a.get(key) != value:
                original_diffs.append(f"{a['assetId']}.{key}")
    check(not original_diffs, f"original manifest fields changed: {original_diffs[:10]}")

    required = schema["$defs"]["assetRecord"]["required"]
    missing_fields = []
    for a in assets:
        for field in required:
            if field not in a:
                missing_fields.append(f"{a['assetId']}.{field}")
    check(not missing_fields, f"assets missing required fields: {missing_fields[:10]}")

    path_errors = []
    for a in assets:
        paths = {field: a[field] for field in ("filePath", "previewPath", "thumbnailPath", "licensePath")}
        src = a["sourceResolution"]
        if src["status"] in {"verified", "renamed-path"}:
            paths["sourceResolution"] = src["resolvedPath"]
        for field, raw in paths.items():
            p = (ROOT / raw).resolve()
            if Path(raw).is_absolute() or not p.is_relative_to(ROOT / "assets") or not p.is_file():
                path_errors.append(f"{a['assetId']}.{field}={raw}")
        check("absolutePath" not in a and "previewAbsolutePath" not in a,
              f"{a['assetId']}: workstation-specific paths in index")
    check(not path_errors, f"missing files: {path_errors[:10]}")

    stats = index["stats"]
    check(stats["totalAssets"] == 138, "stats.totalAssets != 138")
    check(stats["totalTriangles"] == 63701, f"totalTriangles={stats['totalTriangles']}")
    check(stats["totalBytes"] == 6470612, f"totalBytes={stats['totalBytes']}")
    check(stats["totalMaterials"] == 238, f"totalMaterials={stats['totalMaterials']}")
    check(stats["byCategory"] == EXPECTED_CATEGORY, f"byCategory mismatch: {stats['byCategory']}")
    check(sum(stats["byCategory"].values()) == 138, "byCategory sum != 138")
    check(stats["byQuality"] == {"approved": 132, "needs-style-review": 6}, "byQuality mismatch")
    check(stats["byCollisionStatus"] == {
        "missing": 3, "not-required": 25, "proxy-valid": 110,
    }, "byCollisionStatus mismatch")
    check(stats["byAnimationStatus"] == {"animated": 6, "static": 132}, "byAnimationStatus mismatch")

    v = index["verification"]
    for key in ("glbFound", "previewFound", "thumbFound", "triangleMatch", "bboxMatch",
                "materialMatch", "textureMatch", "animationMatch", "licenseResolved"):
        check(v.get(key) == 138, f"verification.{key}={v.get(key)}")
    check(v.get("sourceVerified") == 114, "sourceVerified != 114")
    check(v.get("sourceRenamed") == 12, "sourceRenamed != 12")
    check(v.get("sourceGenerated") == 12, "sourceGenerated != 12")
    check(v.get("sourceMissing") == 0, "sourceMissing != 0")
    check(v.get("issues") == [], f"verification.issues not empty: {v.get('issues')}")
    check(len(v.get("notes", [])) == 6, f"verification.notes len={len(v.get('notes', []))}")

    bundles = index["compositionBundles"]
    check(set(bundles) == {"laboratory", "classroom", "library", "workshop", "office",
                           "control-room", "storage"}, f"bundle keys: {list(bundles)}")
    for name, b in bundles.items():
        check(bool(b["requiredSlots"]), f"{name}: no required slots")
        for slot in b["requiredSlots"]:
            check(bool(b["candidates"].get(slot)), f"{name}: required slot {slot} has no candidates")

    required_record_fields = set(
        "assetId assetName category subcategory semanticTags compatibleBiome "
        "compatibleGrammar compatibleRegion compatibleBuilding compatibleRoom "
        "visualStyle boundingBox scale pivot forwardAxis triangleCount textureSize "
        "materials collisionStatus lodStatus animationStatus license filePath "
        "previewPath qualityStatus".split()
    )
    check(required_record_fields.issubset(set(required)),
          f"schema required lacks: {sorted(required_record_fields - set(required))}")

    for doc in DOCS:
        check((DB / doc).exists(), f"missing doc: {doc}")
    for report in REPORTS:
        check((DB / "reports" / report).exists(), f"missing report: {report}")
    check("x-field-lineage" in schema, "schema missing x-field-lineage")
    check(schema.get("x-field-lineage", {}).get("preservedOriginalFields") is True,
          "schema x-field-lineage.preservedOriginalFields is not true")

    for name in QUERIES:
        spec = load(DB / "queries" / f"{name}.json")
        result = load(DB / "queries" / "results" / f"{name}.result.json")
        check(spec is not None, f"missing/invalid spec: {name}")
        check(result is not None, f"missing/invalid result: {name}")
        if spec and result:
            check(result.get("specName") == name, f"{name}: specName mismatch")
            comp = result.get("composition") or {}
            check(bool(comp.get("slots")), f"{name}: composition slots empty")
            check(bool(comp.get("budget")), f"{name}: composition budget missing")
            check(bool(comp.get("missing")), f"{name}: expected missing requirements")
            for row in comp.get("slots", []):
                check(row["assetId"] in set(ids), f"{name}: unknown slot asset {row['assetId']}")
                src = next(a for a in assets if a["assetId"] == row["assetId"])
                check(row["trisTotal"] == src["triangleCount"] * row["qty"],
                      f"{name}: tris mismatch in slot {row['slot']}")
                check(row["drawCalls"] == src["performance"]["drawCallEstimate"] * row["qty"],
                      f"{name}: draw call mismatch in slot {row['slot']}")
            interior = sum(r["trisTotal"] for r in comp["slots"] if r["stage"] == "interior")
            exterior = sum(r["trisTotal"] for r in comp["slots"] if r["stage"] == "exterior")
            check(interior == comp["budget"]["triangleTotalInterior"],
                  f"{name}: interior budget mismatch {interior}")
            check(exterior == comp["budget"]["triangleTotalExterior"],
                  f"{name}: exterior budget mismatch {exterior}")

    for name in QUERIES:
        mar = load(DB / "missing-asset-requests" / f"{name}.json")
        check(mar is not None, f"missing/invalid MAR: {name}")
        if mar:
            req_ids = [r["requestId"] for r in mar["requests"]]
            check(len(req_ids) == len(set(req_ids)), f"{name}: duplicate requestId")
            for r in mar["requests"]:
                for n in r["nearestExisting"]:
                    check(n["assetId"] in set(ids), f"{name}: MAR unknown asset {n['assetId']}")

    print(f"index: {INDEX} ({INDEX.stat().st_size} bytes)")
    print(f"assets: {len(assets)}; triangles: {stats['totalTriangles']}; bytes: {stats['totalBytes']}")
    print(f"verification: {v['glbFound']}/{v['previewFound']}/{v['thumbFound']} "
          f"glb/preview/thumb; issues={v['issues']}")
    print(f"bundles: {len(bundles)}; docs: {len(DOCS)}; queries: {len(QUERIES)}; MARs: {len(QUERIES)}")
    if failures:
        print("\nFAIL:")
        for f in failures:
            print(" -", f)
        return 1
    print("\nPASS: all checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
