#!/usr/bin/env python3
r"""Run a declarative query spec and write a reproducible result JSON.

Usage:
    python run_query_spec.py ..\queries\physics-lab-mechanics.json
    python run_query_spec.py ..\queries\physics-lab-mechanics.json --out ..\queries\results\physics-lab-mechanics.result.json

The spec is a small, LLM-friendly request; the result is the compact payload
that a World Architect should receive. No LLM is used for filtering/ranking.
"""
from __future__ import annotations

import argparse
import datetime as _dt
import json
import sys
from argparse import Namespace
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import asset_query as aq  # noqa: E402


SEARCH_DEFAULTS = dict(
    q=None, category=None, subcategory=None, tag=None, tag_mode="any",
    program=None, biome=None, grammar=None, placement=None, building=None,
    room=None, style=None, quality=None, collision=None, lod=None,
    animation=None, slot=None, max_tris=None, min_tris=None,
    max_materials=None, tier=None, max_dim=None, min_dim=None,
    exclude=None, id_prefix=None, top=8, format="json", max_tokens=1200,
)


def search_namespace(spec):
    values = dict(SEARCH_DEFAULTS)
    values.update(spec)
    values.pop("label", None)
    return Namespace(**values)


def compact_composition(c):
    return {
        "query": c["query"],
        "bundle": c["bundle"],
        "slots": [
            {k: row[k] for k in ("slot", "stage", "required", "qty", "assetId", "name", "trisTotal", "drawCalls")}
            for row in c["slots"]
        ],
        "requirements": c["requirements"],
        "missing": c["missing"],
        "warnings": c["warnings"],
        "optimization": c["optimization"],
        "budget": c["budget"],
        "notes": c["notes"],
    }


def compact_search(s):
    return {
        "label": s["label"],
        "query": s["query"],
        "totalMatched": s["totalMatched"],
        "returned": s["returned"],
        "assets": [
            {k: a.get(k) for k in ("assetId", "name", "tris", "size", "quality", "collision", "filePath", "score")}
            for a in s["assets"]
        ],
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("spec")
    parser.add_argument("--out")
    parser.add_argument("--index", default=str(aq.INDEX))
    args = parser.parse_args()

    aq.INDEX = Path(args.index)
    aq.DB = aq.load_index()
    spec = json.loads(Path(args.spec).read_text(encoding="utf-8"))

    index_path = aq.INDEX.resolve()
    project_root = aq.DB_DIR.parent.parent
    result = {
        "specName": spec.get("name"),
        "course": spec.get("course"),
        "generatedAt": _dt.datetime.now(_dt.timezone.utc).isoformat(),
        "index": index_path.relative_to(project_root).as_posix() if index_path.is_relative_to(project_root) else index_path.name,
        "composition": None,
        "searches": [],
    }

    compose_spec = spec.get("compose")
    if compose_spec:
        c = dict(compose_spec)
        ns = Namespace(
            program=c["program"], room=c.get("room", "10x10"),
            course=c.get("course", spec.get("course", "")),
            require=c.get("require", []), max_tris=c.get("maxTris"),
            optional_qty=c.get("optionalQty", 1), format="json",
        )
        result["composition"] = aq.run_compose(aq.DB, ns)

    for s in spec.get("searches", []):
        ns = search_namespace(s)
        rows, total = aq.run_search(aq.DB, ns)
        result["searches"].append({
            "label": s.get("label", s.get("q", "")),
            "query": s,
            "totalMatched": total,
            "returned": len(rows),
            "assets": [dict(aq.summary(a), score=score) for score, a in rows],
        })

    if spec.get("compact", True):
        if result["composition"]:
            result["composition"] = compact_composition(result["composition"])
        result["searches"] = [compact_search(s) for s in result["searches"]]
        result["compact"] = True

    text = json.dumps(result, ensure_ascii=False, indent=1)
    if args.out:
        out = Path(args.out)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(text + "\n", encoding="utf-8")
        print(f"wrote {out} ({len(text.encode('utf-8'))} bytes)")
    else:
        print(text)


if __name__ == "__main__":
    main()
