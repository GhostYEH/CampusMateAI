#!/usr/bin/env python3
"""Deterministic asset retrieval CLI for the 138-asset library.

No LLM is used for filtering or ranking. The tool reads `asset-index.json`,
applies facet filters over the inverted indices, and returns a compact,
token-bounded payload suitable for a World Architect prompt.

Examples
--------
    python asset_query.py facets
    python asset_query.py search --q 实验台 --program laboratory --top 5
    python asset_query.py search --category laboratory --biome industrial \
        --collision valid --max-tris 2000 --format summary
    python asset_query.py compose --program laboratory --room 10x10 \
        --course "大学物理 · 力学实验" --require "力学实验设备" --require "教师讲台"
    python asset_query.py get arch.laboratory-01
"""

from __future__ import annotations

import argparse
import json
import math
import re
import sys
from pathlib import Path

DB_DIR = Path(__file__).resolve().parent.parent
INDEX = DB_DIR / "asset-index.json"
DB = None

# Alias normalisation for query values. These aliases are part of the public
# retrieval contract (see retrieval-api.md).
CATEGORY_ALIASES = {
    "lab": "laboratory",
    "physics-lab": "laboratory",
    "class": "classroom",
    "archive": "library",
    "maker": "workshop",
    "control": "control-room",
    "store": "storage",
    "outdoor": "outdoor-campus",
    "building": "building",
}
COLLISION_ALIASES = {
    "valid": ["embedded", "proxy-valid"],
    "ok": ["embedded", "proxy-valid"],
    "none": ["not-required"],
    "missing": ["missing"],
    "embedded": ["embedded"],
    "proxy": ["proxy-valid"],
    "not-required": ["not-required"],
}
QUALITY_ALIASES = {
    "approved": ["approved"],
    "review": ["needs-style-review"],
    "needs-review": ["needs-style-review"],
    "all": ["approved", "needs-style-review"],
}
SIZE_UNITS = {"cm": 0.01, "m": 1.0}


def load_index():
    with INDEX.open(encoding="utf-8") as f:
        return json.load(f)


def norm(v):
    return str(v).strip().lower().replace("×", "x")


def as_list(v):
    if v is None:
        return []
    if isinstance(v, (list, tuple)):
        return list(v)
    return [v]


def tokenize(text):
    text = norm(text)
    en = re.findall(r"[a-z0-9][a-z0-9._+-]*", text)
    zh_runs = re.findall(r"[\u4e00-\u9fff]+", text)
    tokens = list(en)
    for run in zh_runs:
        tokens.append(run)
        if len(run) > 2:
            tokens.extend(run[i:i + 2] for i in range(len(run) - 1))
    # dedupe, keep order
    return list(dict.fromkeys(t for t in tokens if t))


def text_blob(asset):
    return " ".join([
        asset["assetId"], asset["assetName"], asset.get("semanticRole", ""),
        " ".join(asset.get("semanticTags", [])),
        " ".join(asset.get("categories", [])),
        " ".join(asset.get("worldGrammar", [])),
    ]).lower()


def value_matches(query_value, asset_values, aliases=None):
    q = norm(query_value)
    values = {norm(v) for v in asset_values}
    if aliases and q in aliases:
        return any(a in values for a in aliases[q])
    return q in values


def passes_filters(asset, args):
    if args.category:
        cats = set(map(norm, asset["categories"]))
        for c in args.category:
            cq = CATEGORY_ALIASES.get(norm(c), norm(c))
            if cq not in cats:
                return False
    if args.subcategory and norm(asset["subcategory"]) not in {norm(x) for x in args.subcategory}:
        return False
    if args.tag:
        tags = {norm(t) for t in asset["semanticTags"]}
        tag_hit = [norm(t) in tags for t in args.tag]
        if args.tag_mode == "all":
            if not all(tag_hit):
                return False
        elif not any(tag_hit):
            return False
    if args.program:
        progs = set(map(norm, asset["categories"][1:]))
        if not all(norm(p) in progs for p in args.program):
            return False
    if args.biome:
        biomes = {norm(b) for b in asset["biomes"]}
        if not all(norm(b) in biomes for b in args.biome):
            return False
    if args.grammar:
        grams = {norm(g) for g in asset["worldGrammar"]}
        if not all(norm(g) in grams for g in args.grammar):
            return False
    if args.placement:
        pgs = {norm(g) for g in asset["compatibleGrammar"]}
        if not all(norm(g) in pgs for g in args.placement):
            return False
    if args.building:
        if not all(norm(b) in {norm(x) for x in asset["compatibleBuilding"]} for b in args.building):
            return False
    if args.room:
        if not all(norm(r) in {norm(x) for x in asset["compatibleRoom"]} for r in args.room):
            return False
    if args.style and norm(asset["visualStyle"]) != norm(args.style):
        return False
    if args.quality:
        allowed = []
        for q in args.quality:
            allowed.extend(QUALITY_ALIASES.get(norm(q), [norm(q)]))
        if asset["qualityStatus"] not in allowed:
            return False
    if args.collision:
        allowed = []
        for c in args.collision:
            allowed.extend(COLLISION_ALIASES.get(norm(c), [norm(c)]))
        if asset["collisionStatus"] not in allowed:
            return False
    if args.lod and asset["lodStatus"] not in {norm(x) for x in args.lod}:
        return False
    if args.animation and asset["animationStatus"] not in {norm(x) for x in args.animation}:
        return False
    if args.slot:
        slots = [norm(s) for s in asset.get("compositionSlots", [])]
        if not all(any(s.startswith(norm(p)) for s in slots) for p in args.slot):
            return False
    if args.max_tris is not None and asset["triangleCount"] > args.max_tris:
        return False
    if args.min_tris is not None and asset["triangleCount"] < args.min_tris:
        return False
    if args.max_materials is not None and asset["materialCount"] > args.max_materials:
        return False
    if args.tier and asset["performance"]["triangleTier"] not in {norm(t) for t in args.tier}:
        return False
    if args.max_dim is not None and asset["dimensions"]["maxDim"] > args.max_dim:
        return False
    if args.min_dim is not None and asset["dimensions"]["maxDim"] < args.min_dim:
        return False
    if args.exclude:
        ex = {norm(x) for x in args.exclude}
        if norm(asset["assetId"]) in ex or norm(asset["subcategory"]) in ex:
            return False
    if args.id_prefix:
        if not any(asset["assetId"].startswith(p) for p in args.id_prefix):
            return False
    return True


def program_affinity(asset, program):
    """How directly an asset fills a slot of a programme's composition bundle."""
    bundle = (DB or {}).get("compositionBundles", {}).get(program)
    if not bundle:
        return 0
    for slot, ids in bundle["candidates"].items():
        if asset["assetId"] in ids:
            return 18 if slot in bundle["requiredSlots"] else 14
    return 0


def score(asset, query, program=None):
    s = 0.0
    tokens = tokenize(query) if query else []
    tags = [norm(t) for t in asset["semanticTags"]]
    name = norm(asset["assetName"])
    role = norm(asset.get("semanticRole", ""))
    if tokens:
        for t in tokens:
            if t in tags:
                s += 30
            elif any(t in tag for tag in tags):
                s += 12
            if t in name:
                s += 8
            elif t in role:
                s += 4
        # coverage bonus
        hit = sum(1 for t in tokens if t in " ".join(tags) or t in name)
        s += 10 * (hit / max(1, len(tokens)))
        # specificity: content assets outrank generic shell modules for a
        # room-level query, unless the query explicitly names a shell part.
        if asset["category"] in ("furniture", "equipment", "interactive", "decoration"):
            s += 8
        if any(t in norm(asset["subcategory"]) for t in tokens):
            s += 10
        if any(t in norm(asset["category"]) for t in tokens):
            s += 6
    if asset["qualityStatus"] == "approved":
        s += 12
    else:
        s -= 18
    tier_bonus = {"low": 8, "medium": 5, "high": -2, "very-high": -8}
    s += tier_bonus.get(asset["performance"]["triangleTier"], 0)
    if asset["collisionStatus"] in ("embedded", "proxy-valid"):
        s += 4
    if asset["lodStatus"] != "none":
        s += 3
    if program:
        s += program_affinity(asset, program)
    return round(s, 2)


def summary(asset):
    return {
        "assetId": asset["assetId"],
        "name": asset["assetName"],
        "category": asset["category"],
        "subcategory": asset["subcategory"],
        "tris": asset["triangleCount"],
        "size": [asset["dimensions"]["width"], asset["dimensions"]["height"], asset["dimensions"]["depth"]],
        "sizeClass": asset["sizeClass"],
        "tags": asset["semanticTags"][:8],
        "biome": asset["biomes"],
        "worldGrammar": asset["worldGrammar"][:6],
        "style": asset["visualStyle"],
        "quality": asset["qualityStatus"],
        "collision": asset["collisionStatus"],
        "lod": asset["lodStatus"],
        "slot": asset["compositionSlots"],
        "filePath": asset["filePath"],
        "previewPath": asset["previewPath"],
        "riskCount": len(asset["risks"]),
    }


PROGRAM_ALIASES = {
    "laboratory": ["laboratory", "lab", "实验室", "实验楼"],
    "classroom": ["classroom", "教室"],
    "library": ["library", "图书馆"],
    "workshop": ["workshop", "工坊", "车间"],
    "office": ["office", "办公室"],
    "control-room": ["control room", "control-room", "控制室"],
    "storage": ["storage", "储藏", "仓库"],
}


def infer_program(query):
    n = norm(query or "")
    for program, aliases in PROGRAM_ALIASES.items():
        if any(norm(a) in n for a in aliases):
            return program
    return None


def run_search(db, args):
    program = args.program[0] if args.program else infer_program(args.q)
    results = []
    for a in db["assets"]:
        if passes_filters(a, args):
            results.append((score(a, args.q, program=program), a))
    results.sort(key=lambda x: (-x[0], x[1]["triangleCount"], x[1]["assetId"]))
    # A free-text query with only base quality/performance points is not a
    # semantic match. Returning arbitrary low-score assets would create false
    # positives (e.g. "讲台" -> task marker), so report no match instead.
    if args.q:
        results = [r for r in results if r[0] >= 40]
        if not results:
            return [], 0
    top = results[: args.top]
    return top, len(results)


def format_summary(rows, query_label):
    lines = [f"QUERY: {query_label}  |  returned {len(rows)}"]
    for i, (s, a) in enumerate(rows, 1):
        dims = "×".join(f"{x:g}" for x in (a["dimensions"]["width"], a["dimensions"]["height"], a["dimensions"]["depth"]))
        lines.append(
            f"{i:>2}. {a['assetId']:<26} {a['assetName']:<18} "
            f"{a['triangleCount']:>5} tris  {dims:>14} m  "
            f"{a['performance']['triangleTier']:<9} {a['qualityStatus']:<17} score={s}")
        lines.append(f"    tags: {', '.join(a['semanticTags'][:7])}")
        lines.append(f"    file: {a['filePath']}")
    return "\n".join(lines)


def run_get(db, asset_id):
    for a in db["assets"]:
        if a["assetId"] == asset_id:
            return a
    return None


# ---------------------------------------------------------------------------
# Resolve (assetId -> runtime resolution record)
# ---------------------------------------------------------------------------

def _project_root() -> Path:
    return DB_DIR.parent.parent


def slug_from_id(asset_id: str) -> str:
    """Runtime slug: dot-separated assetId -> hyphenated file stem.

    ``env.arch-01`` -> ``env-arch-01``. The source GLB path always comes from
    the index ``filePath``; the slug is only the runtime destination name.
    """
    return asset_id.replace(".", "-")


def resolve_asset(db, asset_id):
    """Resolve one assetId to its runtime resolution record.

    Returns ``(payload, None)`` on success or ``(None, error_message)`` when
    the id is absent from the index or its GLB is missing on disk.
    """
    rec = next((a for a in db["assets"] if a["assetId"] == asset_id), None)
    if rec is None:
        return None, f"asset not found in index: {asset_id}"
    glb_rel = rec["filePath"]
    glb_abs = _project_root() / glb_rel
    if not glb_abs.exists():
        return None, f"GLB file missing on disk: {glb_rel}"

    sidecar = None
    sidecar_path = glb_abs.with_suffix(".json")
    if sidecar_path.exists():
        try:
            sidecar = json.loads(sidecar_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            sidecar = None

    dim = rec["dimensions"]
    lic = rec.get("license", {})
    payload = {
        "assetId": rec["assetId"],
        "slug": slug_from_id(rec["assetId"]),
        "glbFile": glb_rel,
        "glbAbsPath": str(glb_abs),
        "dimensions": {
            "size": [dim["width"], dim["height"], dim["depth"]],
            "unit": dim.get("unit", "m"),
        },
        "yawDeg": (sidecar or {}).get("runtime", {}).get("yawDeg", 0.0) if sidecar else 0.0,
        "collision": {
            "type": rec.get("collisionType"),
            "status": rec.get("collisionStatus"),
        },
        "license": {
            "spdx": lic.get("spdx"),
            "name": lic.get("name"),
            "url": lic.get("url"),
            "attributionRequired": lic.get("attributionRequired"),
            "file": rec["licensePath"].removeprefix("assets/"),
        },
        "semanticTags": list(rec.get("semanticTags", [])),
        "compositionSlots": list(rec.get("compositionSlots", [])),
    }
    return payload, None


# ---------------------------------------------------------------------------
# Composition
# ---------------------------------------------------------------------------

def parse_room(text):
    m = re.match(r"^\s*([0-9.]+)\s*[x×]\s*([0-9.]+)\s*$", text)
    if not m:
        raise SystemExit(f"bad --room {text!r}; expected WxD, e.g. 10x10 or 24x18")
    return float(m.group(1)), float(m.group(2))


def pick_best(candidates, program, room_types, slot=""):
    scored = []
    for a in candidates:
        s = score(a, "")
        if program in a["categories"]:
            s += 25
        if any(r in a["compatibleRoom"] for r in room_types):
            s += 15
        if slot.startswith("site.building") and a["subcategory"] == program:
            s += 80
        if slot.startswith("site.landmark") and a["subcategory"] == "tower":
            s += 40
        if a["qualityStatus"] != "approved":
            s -= 20
        scored.append((s, a))
    scored.sort(key=lambda x: (-x[0], x[1]["triangleCount"], x[1]["assetId"]))
    return [a for _, a in scored]


def shell_quantities(w, d, room_types, has_ceiling=False):
    area = w * d
    perimeter = 2 * (w + d)
    q = {
        "shell.floor": math.ceil(area / 4),
        "shell.wall": max(4, math.ceil(perimeter / 2) - 2),
        "shell.corner": 4,
        "shell.doorway": 1,
        "shell.door": 1,
        "shell.window": max(1, math.floor(perimeter / 8)),
        "lighting.ceiling": max(2, math.ceil(area / 16)),
        "lab.workbench": max(2, math.ceil(area / 35)),
        "lab.analysis-bench": max(1, math.ceil(area / 50)),
        "control.terminal": max(1, math.ceil(area / 50)),
        "storage.cabinet": max(2, math.ceil(area / 40)),
        "seating.lab": max(2, math.ceil(area / 25)),
        "decor.plant": max(1, math.ceil(area / 60)),
    }
    return q


def requirement_score(req, asset):
    r = norm(req)
    blob = norm(" ".join([
        asset["assetName"], asset.get("semanticRole", ""),
        " ".join(asset["semanticTags"]),
    ]))
    if r in blob:
        return 40
    tokens = [t for t in tokenize(req) if len(t) >= 2]
    if not tokens:
        return 0
    hits = sum(1 for t in tokens if t in blob)
    if hits == len(tokens):
        return 20 + 5 * hits
    return 0


def run_compose(db, args):
    program = args.program
    bundle = db["compositionBundles"].get(program)
    if not bundle:
        raise SystemExit(f"unknown program {program!r}; available: {list(db['compositionBundles'])}")
    w, d = parse_room(args.room)
    room_types = {
        "laboratory": ["laboratory", "lab-annex"],
        "classroom": ["classroom"],
        "library": ["library-hall", "reading-room"],
        "workshop": ["workshop-floor"],
        "office": ["office"],
        "control-room": ["control-room"],
        "storage": ["storage-room"],
    }.get(program, [])

    qty = shell_quantities(w, d, room_types)
    lines = []
    missing = []
    total_tris = 0
    total_draw = 0
    exterior_tris = 0
    exterior_draw = 0
    used = {}

    for slot in bundle["requiredSlots"] + bundle["optionalSlots"]:
        cand_ids = bundle["candidates"].get(slot)
        required = slot in bundle["requiredSlots"]
        stage = "exterior" if slot.startswith("site.") else "interior"
        if not cand_ids:
            if required:
                missing.append({"slot": slot, "reason": "no candidate in index", "required": True})
            continue
        cands = [a for a in db["assets"] if a["assetId"] in cand_ids]
        ranked = pick_best(cands, program, room_types, slot=slot)
        if not ranked:
            if required:
                missing.append({"slot": slot, "reason": "candidate filtered out", "required": True})
            continue
        chosen = ranked[0]
        q = qty.get(slot, 1)
        # keep optional slots small by default
        if not required:
            q = min(q, args.optional_qty)
        # skip optional if over budget
        add_tris = chosen["triangleCount"] * q
        if args.max_tris and total_tris + add_tris > args.max_tris and not required:
            continue
        if stage == "exterior":
            exterior_tris += add_tris
            exterior_draw += chosen["performance"]["drawCallEstimate"] * q
        else:
            total_tris += add_tris
            total_draw += chosen["performance"]["drawCallEstimate"] * q
        used[chosen["assetId"]] = chosen
        lines.append({
            "slot": slot,
            "stage": stage,
            "required": required,
            "qty": q,
            "assetId": chosen["assetId"],
            "name": chosen["assetName"],
            "trisEach": chosen["triangleCount"],
            "trisTotal": add_tris,
            "drawCalls": chosen["performance"]["drawCallEstimate"] * q,
            "alternatives": [a["assetId"] for a in ranked[1:4]],
            "reason": f"program={program}, room={room_types[:1]}, score-first",
        })

    # explicit semantic requirements
    requirement_results = []
    for req in args.require or []:
        best = None
        best_score = 0
        for a in db["assets"]:
            s = requirement_score(req, a)
            if s > best_score:
                best, best_score = a, s
        if best and best_score >= 20:
            requirement_results.append({
                "requirement": req,
                "status": "matched",
                "assetId": best["assetId"],
                "name": best["assetName"],
                "confidence": round(min(1.0, best_score / 40), 2),
            })
        else:
            nearest = sorted(db["assets"], key=lambda x: -requirement_score(req, x))[:3]
            requirement_results.append({
                "requirement": req,
                "status": "missing",
                "nearest": [
                    {"assetId": a["assetId"], "name": a["assetName"],
                     "score": requirement_score(req, a)}
                    for a in nearest
                ],
                "nextStep": "semantic-neighbor → modular-composition → procedural → Missing Asset Request",
            })
            missing.append({"slot": f"requirement:{req}", "reason": "no semantic match", "required": True})

    total_texture_kb = sum(a["performance"]["textureMemoryKB"] for a in used.values())
    draw_after_merge = sum(a["performance"]["drawCallEstimate"] for a in used.values())
    warnings = []
    optimization = []
    building_row = next((x for x in lines if x["slot"] == "site.building"), None)
    if building_row:
        b = next(a for a in db["assets"] if a["assetId"] == building_row["assetId"])
        if b["dimensions"]["footprintArea"] < w * d * 0.8:
            warnings.append(
                f"exterior prefab {b['assetId']} footprint {b['dimensions']['footprintArea']:.0f} m² "
                f"is smaller than the requested room {w*d:.0f} m²; use the modular shell for the interior "
                f"and keep the prefab as an exterior landmark.")
            optimization.append("Do not scale the prefab; it is a 1:1 shell asset. Build the interior from env.* modules.")
    if total_draw > 120:
        warnings.append(
            f"raw draw calls {total_draw} exceed the indoor budget 120; merge repeated shell modules and use MultiMeshInstance3D.")
        optimization.append(
            f"Merge floor/wall/light instances: raw {total_draw} draw calls -> about {draw_after_merge} after merging by unique asset.")
    if any(a["qualityStatus"] != "approved" for a in used.values()):
        warnings.append("recipe includes needs-style-review characters; confirm art direction before production.")
    if any(req["status"] == "missing" for req in requirement_results):
        warnings.append("one or more required semantic kinds are missing; open a Missing Asset Request before building.")

    payload = {
        "query": {
            "kind": "compose",
            "course": args.course,
            "program": program,
            "room": [w, d],
            "areaM2": round(w * d, 2),
        },
        "bundle": bundle["label"],
        "slots": lines,
        "requirements": requirement_results,
        "missing": missing,
        "warnings": warnings,
        "optimization": optimization,
        "budget": {
            "triangleTotalInterior": total_tris,
            "drawCallEstimateInterior": total_draw,
            "drawCallEstimateInteriorAfterMerge": draw_after_merge,
            "triangleTotalExterior": exterior_tris,
            "drawCallEstimateExterior": exterior_draw,
            "triangleTotalAllIncludingExterior": total_tris + exterior_tris,
            "textureMemoryKB": round(total_texture_kb, 1),
            "maxTris": args.max_tris,
            "status": "within-budget" if (not args.max_tris or total_tris <= args.max_tris) else "over-budget",
        },
        "notes": [
            "Interior and exterior are separate Godot scenes in this project; the building prefab is exterior-only.",
            "Triangle/draw-call totals are estimates for one instance of the recipe.",
            "Shell quantities assume 2 m floor grid and 2.4 m wall height.",
            "Ceiling/roof is not covered by the library; use a procedural plane or add a missing request.",
        ],
    }
    return payload


# ---------------------------------------------------------------------------
# Token budget
# ---------------------------------------------------------------------------

def compact_payload(rows, query_label, max_tokens):
    fields = ["assetId", "assetName", "category", "subcategory", "triangleCount",
              "dimensions", "sizeClass", "semanticTags", "biome", "worldGrammar",
              "qualityStatus", "collisionStatus", "lodStatus", "filePath", "previewPath"]
    items = []
    for s, a in rows:
        item = {k: a[k] for k in fields if k in a}
        item["score"] = s
        items.append(item)
    # shrink tags/grammar to keep the budget
    def estimate(obj):
        text = json.dumps(obj, ensure_ascii=False)
        # CJK ~1 token per char, ascii ~0.25 token per char; rough but stable
        cjk = sum(1 for ch in text if "\u4e00" <= ch <= "\u9fff")
        return int(cjk + (len(text) - cjk) / 4)

    while items and estimate({"query": query_label, "assets": items}) > max_tokens:
        # drop the lowest-scored item first
        items.pop()
    return {
        "query": query_label,
        "returned": len(items),
        "tokenEstimate": estimate({"query": query_label, "assets": items}),
        "assets": items,
    }


def main():
    parser = argparse.ArgumentParser(description="Deterministic asset query CLI")
    parser.add_argument("--index", default=str(INDEX), help="path to asset-index.json")
    sub = parser.add_subparsers(dest="cmd", required=True)

    def add_search_args(p):
        p.add_argument("--q", default="", help="free-text keywords (Chinese or English)")
        p.add_argument("--category", nargs="+")
        p.add_argument("--subcategory", nargs="+")
        p.add_argument("--tag", nargs="+")
        p.add_argument("--tag-mode", choices=["any", "all"], default="any")
        p.add_argument("--program", nargs="+")
        p.add_argument("--biome", nargs="+")
        p.add_argument("--grammar", nargs="+", help="world grammar (15 values)")
        p.add_argument("--placement", nargs="+", help="manifest placement grammar")
        p.add_argument("--building", nargs="+")
        p.add_argument("--room", nargs="+")
        p.add_argument("--style", default=None)
        p.add_argument("--quality", nargs="+")
        p.add_argument("--collision", nargs="+")
        p.add_argument("--lod", nargs="+")
        p.add_argument("--animation", nargs="+")
        p.add_argument("--slot", nargs="+")
        p.add_argument("--max-tris", type=int)
        p.add_argument("--min-tris", type=int)
        p.add_argument("--max-materials", type=int)
        p.add_argument("--tier", nargs="+")
        p.add_argument("--max-dim", type=float)
        p.add_argument("--min-dim", type=float)
        p.add_argument("--exclude", nargs="+")
        p.add_argument("--id-prefix", nargs="+")
        p.add_argument("--top", type=int, default=8)
        p.add_argument("--format", choices=["summary", "json", "ids", "compact"], default="summary")
        p.add_argument("--max-tokens", type=int, default=1200)

    p_search = sub.add_parser("search", help="filter + rank assets")
    add_search_args(p_search)

    p_get = sub.add_parser("get", help="print one full asset record")
    p_get.add_argument("asset_id")
    p_get.add_argument("--format", choices=["json", "summary"], default="json")

    p_resolve = sub.add_parser("resolve", help="resolve assetId to runtime path/metadata")
    p_resolve.add_argument("asset_id")
    p_resolve.add_argument("--json", action="store_true", help="emit JSON (default)")

    p_facets = sub.add_parser("facets", help="list facet values and counts")
    p_facets.add_argument("--facet", default="byCategory")

    p_compose = sub.add_parser("compose", help="compose a room recipe")
    p_compose.add_argument("--program", required=True)
    p_compose.add_argument("--room", default="10x10")
    p_compose.add_argument("--course", default="")
    p_compose.add_argument("--require", action="append", default=[])
    p_compose.add_argument("--max-tris", type=int)
    p_compose.add_argument("--optional-qty", type=int, default=1)
    p_compose.add_argument("--format", choices=["json", "summary"], default="summary")

    args = parser.parse_args()
    global DB
    DB = load_index()
    db = DB

    if args.cmd == "facets":
        facet = db["indices"].get(args.facet)
        if facet is None:
            raise SystemExit(f"unknown facet {args.facet!r}; available: {list(db['indices'])}")
        print(json.dumps({k: len(v) for k, v in facet.items()}, ensure_ascii=False, indent=1))
        return

    if args.cmd == "get":
        a = run_get(db, args.asset_id)
        if not a:
            raise SystemExit(f"asset not found: {args.asset_id}")
        print(json.dumps(a if args.format == "json" else summary(a), ensure_ascii=False, indent=1))
        return

    if args.cmd == "resolve":
        payload, err = resolve_asset(db, args.asset_id)
        if err:
            raise SystemExit(f"resolve failed: {err}")
        print(json.dumps(payload, ensure_ascii=False, indent=1))
        return

    if args.cmd == "search":
        rows, total = run_search(db, args)
        label = " ".join(filter(None, [args.q, " ".join(args.category or []),
                                       " ".join(args.program or []), " ".join(args.biome or [])]))
        if args.format == "json":
            print(json.dumps({"query": label, "totalMatched": total,
                              "returned": len(rows),
                              "assets": [dict(summary(a), score=s) for s, a in rows]},
                             ensure_ascii=False, indent=1))
        elif args.format == "ids":
            print("\n".join(a["assetId"] for _, a in rows))
        elif args.format == "compact":
            print(json.dumps(compact_payload(rows, label, args.max_tokens), ensure_ascii=False, indent=1))
        else:
            print(format_summary(rows, label))
            print(f"TOTAL MATCHED: {total}")
        return

    if args.cmd == "compose":
        payload = run_compose(db, args)
        if args.format == "json":
            print(json.dumps(payload, ensure_ascii=False, indent=1))
        else:
            print(f"COMPOSE: {payload['bundle']}  {payload['query']['room'][0]:g}×{payload['query']['room'][1]:g} m")
            print(f"{'slot':<26} {'qty':>4}  {'asset':<28} {'tris':>6}  name")
            for row in payload["slots"]:
                print(f"{row['slot']:<26} {row['qty']:>4}  {row['assetId']:<28} {row['trisTotal']:>6}  {row['name']}")
            for req in payload["requirements"]:
                print(f"REQUIRE {req['requirement']}: {req['status']}"
                      + (f" -> {req.get('assetId')}" if req["status"] == "matched" else ""))
            print("MISSING:", ", ".join(m["slot"] for m in payload["missing"]) or "none")
            b = payload["budget"]
            print(f"BUDGET interior: {b['triangleTotalInterior']} tris / {b['drawCallEstimateInterior']} draw calls "
                  f"(~{b['drawCallEstimateInteriorAfterMerge']} after merge) / "
                  f"{b['textureMemoryKB']} KB texture  [{b['status']}]")
            print(f"BUDGET exterior shell: {b['triangleTotalExterior']} tris / "
                  f"{b['drawCallEstimateExterior']} draw calls")
            for w in payload["warnings"]:
                print("WARN:", w)
        return


if __name__ == "__main__":
    main()
