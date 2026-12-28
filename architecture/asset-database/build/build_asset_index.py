#!/usr/bin/env python3
"""Build `asset-index.json` from the delivered GLB files + manifest v2.

Rules
-----
* Never writes to `assets/manifest/asset-manifest-v2.json`.
* Every path written to the index is checked against the filesystem.
* All 23 fields from each manifest record are copied verbatim to the top level
  of the index record; derived fields are added alongside them.
* GLB facts are parsed directly (no Godot import required) so the build is
  deterministic and can run in CI.

Usage:
    python architecture/asset-database/build/build_asset_index.py
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import re
import struct
import sys
from collections import Counter, OrderedDict
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
DB_DIR = HERE.parent
ROOT = DB_DIR.parent.parent
MANIFEST = ROOT / "assets" / "manifest" / "asset-manifest-v2.json"
LICENSES_JSON = ROOT / "assets" / "licenses" / "licenses.json"
PREVIEW_DIR = ROOT / "assets" / "previews"
THUMB_DIR = ROOT / "assets" / "thumbnails"

sys.path.insert(0, str(HERE))
import asset_meta as M  # noqa: E402

SCHEMA_VERSION = "1.0.0"

PACK_LICENSE = {
    "Building Kit": "licenses/kenney/building-kit-LICENSE.txt",
    "Building Kit (模块拼装)": "licenses/kenney/building-kit-LICENSE.txt",
    "Furniture Kit": "licenses/kenney/furniture-kit-LICENSE.txt",
    "Factory Kit": "licenses/kenney/factory-kit-LICENSE.txt",
    "Space Station Kit": "licenses/kenney/space-station-kit-LICENSE.txt",
    "Nature Kit": "licenses/kenney/nature-kit-LICENSE.txt",
    "Mini Shop": "licenses/kenney/mini-shop-LICENSE.txt",
    "Animated Characters Protagonists": "licenses/kenney/animated-characters-protagonists-LICENSE.txt",
    "Kenney Low Poly Furniture & Decor": "licenses/polypizza/workbench-kenney/LICENSE.txt",
}

LANDSCAPE_TO_BIOME = {
    "campus": "urban",
    "meadow": "nature",
    "forest": "nature",
    "highland": "nature",
    "beach": "nature",
    "desert": "nature",
    "wetland": "nature",
    "lake": "nature",
    "indoor": "interior",
    "library": "interior",
}


# ---------------------------------------------------------------------------
# GLB parsing
# ---------------------------------------------------------------------------

def _read_glb(path: Path):
    data = path.read_bytes()
    magic, version, declared = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF":
        raise ValueError("not a GLB")
    offset = 12
    doc = None
    bin_chunk = b""
    while offset + 8 <= len(data):
        clen, ctype = struct.unpack_from("<II", data, offset)
        offset += 8
        chunk = data[offset:offset + clen]
        offset += clen
        if ctype == 0x4E4F534A:  # JSON
            doc = json.loads(chunk.decode("utf-8"))
        elif ctype == 0x004E4942:  # BIN
            bin_chunk = chunk
    if doc is None:
        raise ValueError("missing JSON chunk")
    return data, doc, bin_chunk, version, declared


def _quat_matrix(q):
    x, y, z, w = q
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 0],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 0],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), 0],
        [0, 0, 0, 1],
    ], dtype=float)


def _node_local(node):
    if "matrix" in node:
        return np.array(node["matrix"], dtype=float).reshape(4, 4).T
    t = np.eye(4)
    t[:3, 3] = node.get("translation", [0, 0, 0])
    s = np.diag(list(node.get("scale", [1, 1, 1])) + [1.0])
    r = _quat_matrix(node.get("rotation", [0, 0, 0, 1]))
    return t @ r @ s


def _png_size(blob: bytes):
    if len(blob) >= 24 and blob[:8] == b"\x89PNG\r\n\x1a\n":
        w, h = struct.unpack(">II", blob[16:24])
        return int(w), int(h)
    if len(blob) >= 2 and blob[:2] == b"\xff\xd8":
        i = 2
        while i + 9 < len(blob):
            if blob[i] != 0xFF:
                i += 1
                continue
            marker = blob[i + 1]
            if marker in (0xC0, 0xC1, 0xC2, 0xC3):
                h, w = struct.unpack(">HH", blob[i + 5:i + 9])
                return int(w), int(h)
            if marker in (0xD8, 0xD9):
                i += 2
                continue
            seg_len = struct.unpack(">H", blob[i + 2:i + 4])[0]
            i += 2 + seg_len
    return None


def parse_glb(path: Path):
    data, doc, bin_chunk, version, declared = _read_glb(path)
    accessors = doc.get("accessors", [])
    meshes = doc.get("meshes", [])
    nodes = doc.get("nodes", [])

    tri_count = 0
    vert_count = 0
    prim_count = 0
    material_names = []
    bounds_min = np.array([math.inf] * 3)
    bounds_max = np.array([-math.inf] * 3)
    has_geometry = False

    def add_mesh(mesh_idx, world):
        nonlocal tri_count, vert_count, prim_count, bounds_min, bounds_max, has_geometry
        mesh = meshes[mesh_idx]
        for prim in mesh.get("primitives", []):
            prim_count += 1
            attrs = prim.get("attributes", {})
            pos_idx = attrs.get("POSITION")
            if pos_idx is None:
                continue
            pos_acc = accessors[pos_idx]
            count = int(pos_acc.get("count", 0))
            vert_count += count
            if "indices" in prim:
                idx_acc = accessors[prim["indices"]]
                tri_count += int(idx_acc.get("count", 0)) // 3
            else:
                tri_count += count // 3
            if "min" in pos_acc and "max" in pos_acc:
                mn = np.array(pos_acc["min"], dtype=float)
                mx = np.array(pos_acc["max"], dtype=float)
                corners = np.array([
                    [x, y, z, 1.0]
                    for x in (mn[0], mx[0])
                    for y in (mn[1], mx[1])
                    for z in (mn[2], mx[2])
                ])
                wc = (world @ corners.T).T[:, :3]
                bounds_min = np.minimum(bounds_min, wc.min(axis=0))
                bounds_max = np.maximum(bounds_max, wc.max(axis=0))
                has_geometry = True
            mat_idx = prim.get("material")
            if mat_idx is not None and mat_idx < len(doc.get("materials", [])):
                material_names.append(doc["materials"][mat_idx].get("name", f"material_{mat_idx}"))

    def walk(idx, parent):
        node = nodes[idx]
        world = parent @ _node_local(node)
        if "mesh" in node:
            add_mesh(node["mesh"], world)
        for child in node.get("children", []):
            walk(child, world)

    scenes = doc.get("scenes", [])
    scene_idx = doc.get("scene", 0)
    if scenes:
        for root in scenes[scene_idx].get("nodes", []):
            walk(root, np.eye(4))
    else:
        for i in range(len(nodes)):
            if "mesh" in nodes[i]:
                walk(i, np.eye(4))

    # images / textures
    raw_images = []
    for img in doc.get("images", []):
        blob = b""
        if "bufferView" in img:
            bv = doc["bufferViews"][img["bufferView"]]
            start = int(bv.get("byteOffset", 0))
            blob = bin_chunk[start:start + int(bv.get("byteLength", 0))]
        size = _png_size(blob)
        raw_images.append({
            "mimeType": img.get("mimeType"),
            "size": list(size) if size else None,
            "embedded": "bufferView" in img,
            "uri": img.get("uri"),
        })
    texture_sizes = []
    for im in raw_images:
        if im["size"] and im["size"] not in texture_sizes:
            texture_sizes.append(im["size"])

    animations = doc.get("animations", [])
    skins = doc.get("skins", [])
    joints = 0
    for sk in skins:
        joints += len(sk.get("joints", []))

    size = (bounds_max - bounds_min) if has_geometry else np.array([0.0, 0.0, 0.0])
    return {
        "glbVersion": version,
        "declaredLength": declared,
        "actualLength": len(data),
        "generator": doc.get("asset", {}).get("generator", ""),
        "nodeCount": len(nodes),
        "meshCount": len(meshes),
        "primitiveCount": prim_count,
        "vertexCount": vert_count,
        "triangleCount": tri_count,
        "uniqueMaterials": list(OrderedDict.fromkeys(material_names)),
        "imageCount": len(raw_images),
        "textureSizes": texture_sizes,
        "imagesEmbedded": all(im["embedded"] for im in raw_images) if raw_images else True,
        "externalImageRefs": sum(1 for im in raw_images if im.get("uri")),
        "animationCount": len(animations),
        "animationNames": [a.get("name", f"anim_{i}") for i, a in enumerate(animations)],
        "skinCount": len(skins),
        "jointCount": joints,
        "bboxMin": [round(float(x), 4) for x in bounds_min] if has_geometry else [0, 0, 0],
        "bboxMax": [round(float(x), 4) for x in bounds_max] if has_geometry else [0, 0, 0],
        "bboxSize": [round(float(x), 4) for x in size],
    }


# ---------------------------------------------------------------------------
# Scans / path resolution
# ---------------------------------------------------------------------------

def scan_media(root: Path):
    out = {}
    if not root.exists():
        return out
    for folder in root.iterdir():
        if not folder.is_dir():
            continue
        for f in folder.iterdir():
            if f.is_file():
                out[f.stem] = f.relative_to(ROOT).as_posix()
    return out


def resolve_source(record):
    original = (record.get("source") or {}).get("originalFile", "")
    if not original:
        return None, "absent"
    if not original.startswith("assets/"):
        return None, "generated-or-described"
    p = ROOT / original
    if p.exists():
        return original, "verified"
    # Try to find the same basename inside the same pack folder.
    parts = original.split("/")
    if len(parts) >= 4 and parts[0] == "assets":
        pack_dir = ROOT.joinpath(*parts[:3])
        if pack_dir.exists():
            target = os.path.basename(original)
            for found in pack_dir.rglob(target):
                return found.relative_to(ROOT).as_posix(), "renamed-path"
    return None, "missing"


def resolve_license(record, license_map):
    candidates = []
    mf = (record.get("license") or {}).get("file")
    if mf:
        candidates.append((f"assets/{mf}", "manifest"))
    lid = license_map.get(record["assetId"])
    if lid and lid != mf:
        candidates.append((f"assets/{lid}", "licenses-json"))
    pack = (record.get("source") or {}).get("pack", "")
    fallback = PACK_LICENSE.get(pack)
    if fallback:
        candidates.append((f"assets/{fallback}", "pack-fallback"))
    for rel, how in candidates:
        if (ROOT / rel).exists():
            return rel, how
    return None, "missing"


def sha256(path: Path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


# ---------------------------------------------------------------------------
# Derived fields
# ---------------------------------------------------------------------------

def size_class(max_dim):
    if max_dim < 0.5:
        return "tiny"
    if max_dim < 1.0:
        return "small"
    if max_dim < 2.0:
        return "medium"
    if max_dim < 4.0:
        return "large"
    return "huge"


def perf_tier(tris):
    if tris <= 300:
        return "low"
    if tris <= 1500:
        return "medium"
    if tris <= 5000:
        return "high"
    return "very-high"


def lod_recommendation(tris, subcategory):
    if subcategory == "tree":
        return "recommended"
    if tris > 5000:
        return "required"
    if tris > 1500:
        return "recommended"
    if tris > 500:
        return "optional"
    return "not-needed"


def collision_status(record, meta):
    ctype = record.get("collisionType", "none")
    if ctype and ctype != "none":
        return "proxy-valid"
    if meta["subcategory"] in {"door"}:
        return "missing"
    return "not-required"


def normalize_tag(t):
    t = str(t).strip()
    t = t.replace("×", "x")
    return t


def build_tags(record, meta):
    tags = []
    for t in meta["tags"]:
        tags.append(normalize_tag(t))
    tags.append(normalize_tag(record["assetName"]))
    # split bilingual names on whitespace / brackets / slashes
    for part in re.split(r"[\s/()（）\[\]【】]+", record["assetName"]):
        if part:
            tags.append(normalize_tag(part))
    tags.append(meta["subcategory"])
    # Do not add programme names as tags: they live in `categories` and would
    # make every lab asset look equally relevant to a tag search.
    # dedupe preserving order, case-insensitive
    out = []
    seen = set()
    for t in tags:
        k = t.lower()
        if k and k not in seen:
            seen.add(k)
            out.append(t)
    return out


def style_for(category, record):
    if category == "character":
        return ("polished-stylized", "chunky-character",
                ["isometric-2.5d", "low-poly", "chunky-proportions",
                 "flat-shaded", "1024-skin", "warm-palette"])
    if category == "building":
        return ("polished-stylized", "modular-prefab",
                ["isometric-2.5d", "low-poly", "rounded-bevels",
                 "modular-2m", "warm-palette", "bilingual-signage"])
    if category == "nature":
        return ("polished-stylized", "stylized-nature",
                ["isometric-2.5d", "low-poly", "flat-shaded",
                 "warm-palette", "vertex-color-material"])
    if category == "equipment":
        return ("polished-stylized", "industrial-clean",
                ["isometric-2.5d", "low-poly", "rounded-bevels",
                 "industrial-accents", "warm-palette"])
    if category == "interactive":
        return ("polished-stylized", "sci-fi-accent",
                ["isometric-2.5d", "low-poly", "rounded-bevels",
                 "teal-accent", "warm-palette"])
    return ("polished-stylized", "warm-institutional",
            ["isometric-2.5d", "low-poly", "rounded-bevels",
             "warm-palette", "modular-2m"])


def auto_risks(record, meta, facts, status, existing=None):
    risks = []
    pool = list(existing or [])

    def add_once(text, keys):
        if any(any(k in r for k in keys) for r in pool + risks):
            return
        risks.append(text)

    if record["triangleCount"] > 5000:
        add_once(f"高面数 {record['triangleCount']} tris：Web 端需 LOD1 或限制同屏数量。",
                 ["tris", "面数"])
    if status["collisionStatus"] == "missing":
        add_once("碰撞缺失：collisionType=none，但该资产承担门/阻挡职责，必须补碰撞代理。",
                 ["碰撞缺失", "碰撞"])
    if 1500 < record["triangleCount"] <= 5000:
        add_once(f"{record['triangleCount']} tris：建议 LOD1，远景可用简模。",
                 ["tris", "LOD"])
    if any("glass" in str(m).lower() for m in record.get("materials", [])):
        add_once("含玻璃/透明材质：Compatibility 下无折射，透明排序与 overdraw 需控制。",
                 ["玻璃", "透明", "overdraw"])
    if facts["textureSizes"] and max(max(s) for s in facts["textureSizes"]) >= 1024:
        add_once("含 1024² 纹理：单件体积偏大，多件同屏需压缩/图集。",
                 ["1024", "纹理"])
    if facts["animationCount"] == 0 and meta["interaction"] in ("openable-static", "toggle"):
        add_once("静态网格：交互动作需运行时 AnimationPlayer/Tween 实现。",
                 ["静态", "运行时"])
    return risks


# ---------------------------------------------------------------------------
# Main build
# ---------------------------------------------------------------------------

def main():
    with MANIFEST.open(encoding="utf-8") as f:
        manifest = json.load(f)
    with LICENSES_JSON.open(encoding="utf-8") as f:
        license_map = {a["id"]: a.get("licenseFile") for a in json.load(f).get("assets", [])}

    preview_map = scan_media(PREVIEW_DIR)
    thumb_map = scan_media(THUMB_DIR)
    records = manifest["assets"]
    ids = [r["assetId"] for r in records]
    missing = M.missing_meta(ids)
    if missing:
        raise SystemExit(f"curated metadata missing for: {missing}")

    assets = []
    audit = {
        "manifestCount": len(records),
        "uniqueAssetIds": len(set(ids)),
        "uniqueFilePaths": len({r["filePath"] for r in records}),
        "glbFound": 0,
        "previewFound": 0,
        "thumbFound": 0,
        "triangleMatch": 0,
        "bboxMatch": 0,
        "materialMatch": 0,
        "textureMatch": 0,
        "animationMatch": 0,
        "licenseResolved": 0,
        "sourceVerified": 0,
        "sourceRenamed": 0,
        "sourceMissing": 0,
        "sourceGenerated": 0,
        "issues": [],
        "notes": [],
    }

    for r in records:
        meta = M.META[r["assetId"]]
        rel = r["filePath"]
        p = ROOT / rel
        if not p.exists():
            raise SystemExit(f"missing GLB: {rel}")
        facts = parse_glb(p)
        audit["glbFound"] += 1

        preview = preview_map.get(r["assetId"])
        thumb = thumb_map.get(r["assetId"])
        if preview:
            audit["previewFound"] += 1
        if thumb:
            audit["thumbFound"] += 1

        # verified bbox vs manifest
        msize = [float(x) for x in r["boundingBox"]["size"]]
        delta = [round(facts["bboxSize"][i] - msize[i], 4) for i in range(3)]
        bbox_ok = max(abs(x) for x in delta) <= 0.02
        if bbox_ok:
            audit["bboxMatch"] += 1
        if facts["triangleCount"] == r["triangleCount"]:
            audit["triangleMatch"] += 1
        else:
            audit["issues"].append(
                f"{r['assetId']}: triangleCount manifest={r['triangleCount']} glb={facts['triangleCount']}")
        if sorted(set(facts["uniqueMaterials"])) == sorted(set(r["materials"])):
            audit["materialMatch"] += 1
        else:
            audit["issues"].append(
                f"{r['assetId']}: materials manifest={sorted(set(r['materials']))} glb={sorted(set(facts['uniqueMaterials']))}")
        mtex = [list(x) for x in r.get("textureResolution", [])]
        mtex_unique = sorted({tuple(x) for x in mtex})
        glb_tex_unique = sorted({tuple(x) for x in facts["textureSizes"]})
        texture_ok = mtex_unique == glb_tex_unique
        texture_duplicate_in_manifest = texture_ok and len(mtex) != len(mtex_unique)
        if texture_ok:
            audit["textureMatch"] += 1
            if texture_duplicate_in_manifest:
                audit["notes"].append(
                    f"{r['assetId']}: manifest textureResolution repeats a size {mtex}; "
                    f"GLB unique textures are {facts['textureSizes']} (content matches, duplicate entry only)")
        else:
            audit["issues"].append(
                f"{r['assetId']}: textureResolution manifest={mtex} glb={facts['textureSizes']}")
        man_anim = r.get("animationCapabilities", {}).get("clips", [])
        if sorted(man_anim) == sorted(facts["animationNames"]):
            audit["animationMatch"] += 1
        elif man_anim or facts["animationNames"]:
            audit["issues"].append(
                f"{r['assetId']}: animations manifest={man_anim} glb={facts['animationNames']}")

        lic_path, lic_how = resolve_license(r, license_map)
        if lic_path:
            audit["licenseResolved"] += 1
        else:
            audit["issues"].append(f"{r['assetId']}: license file unresolved")

        src_resolved, src_status = resolve_source(r)
        if src_status == "verified":
            audit["sourceVerified"] += 1
        elif src_status == "renamed-path":
            audit["sourceRenamed"] += 1
        elif src_status == "missing":
            audit["sourceMissing"] += 1
        else:
            audit["sourceGenerated"] += 1

        status = {
            "collisionStatus": collision_status(r, meta),
            "lodStatus": "none",
            "animationStatus": "animated" if facts["animationCount"] else "static",
        }

        dims = {
            "width": round(float(facts["bboxSize"][0]), 3),
            "height": round(float(facts["bboxSize"][1]), 3),
            "depth": round(float(facts["bboxSize"][2]), 3),
            "maxDim": round(float(max(facts["bboxSize"])), 3),
            "footprintArea": round(float(facts["bboxSize"][0] * facts["bboxSize"][2]), 3),
            "unit": "m",
        }
        perf = {
            "triangleTier": perf_tier(r["triangleCount"]),
            "triangleCount": r["triangleCount"],
            "drawCallEstimate": facts["primitiveCount"],
            "materialCount": len(facts["uniqueMaterials"]),
            "primitiveCount": facts["primitiveCount"],
            "meshCount": facts["meshCount"],
            "textureMax": max((max(s) for s in facts["textureSizes"]), default=0),
            "textureMemoryKB": round(sum(w * h * 4 for w, h in facts["textureSizes"]) / 1024, 1),
            "skeleton": facts["skinCount"] > 0,
            "jointCount": facts["jointCount"],
            "animationClips": facts["animationCount"],
            "recommendedLod": lod_recommendation(r["triangleCount"], meta["subcategory"]),
            "webCostClass": ("very-heavy" if r["triangleCount"] > 5000 else
                             "heavy" if r["triangleCount"] > 1500 else
                             "medium" if r["triangleCount"] > 300 else "light"),
        }

        # biome normalization
        if meta["category"] == "nature":
            biome = "nature"
        elif meta["category"] in ("building", "character", "structure"):
            biome = "urban"
        elif "indoor" in r.get("compatibleRegion", []) or any(
                b in ("indoor", "library") for b in r.get("compatibleBiome", [])):
            biome = "interior"
        else:
            biome = "urban"
        biomes = [biome]
        for b in r.get("compatibleBiome", []):
            nb = LANDSCAPE_TO_BIOME.get(b)
            if nb:
                biomes.append(nb)
        biomes.extend(meta["extraBiomes"])
        if meta["category"] in ("building", "character") or biome == "urban":
            biomes.append("urban")
        biomes = list(OrderedDict.fromkeys(biomes))

        programs = list(OrderedDict.fromkeys(meta["programs"]))
        categories = list(OrderedDict.fromkeys([meta["category"]] + programs))
        buildings = []
        rooms = []
        grammars = []
        for prog in programs:
            buildings.extend(M.PROGRAM_BUILDINGS.get(prog, []))
            rooms.extend(M.PROGRAM_ROOMS.get(prog, []))
            grammars.extend(M.PROGRAM_GRAMMAR.get(prog, []))
        grammars.extend(meta.get("extraGrammar", []))
        buildings = list(OrderedDict.fromkeys(buildings)) or list(M.BUILDINGS)
        if meta["category"] == "building":
            # A prefab is tied to its own building type; do not claim it can
            # substitute for a tower just because it hosts a classroom.
            buildings = [meta["subcategory"]]
        rooms = list(OrderedDict.fromkeys(rooms))
        grammars = list(OrderedDict.fromkeys(grammars))

        visual_style, style_variant, style_traits = style_for(meta["category"], r)

        risks = list(OrderedDict.fromkeys(
            meta["risks"] + auto_risks(r, meta, facts, status, existing=meta["risks"])))

        record = OrderedDict()
        # ---- 1. original manifest fields, verbatim ----
        for k, v in r.items():
            record[k] = v
        # ---- 2. normalized / derived fields ----
        record["category"] = meta["category"]
        record["subcategory"] = meta["subcategory"]
        record["categories"] = categories
        record["semanticTags"] = build_tags(r, meta)
        record["compatibleBuilding"] = buildings
        record["compatibleRoom"] = rooms
        record["biome"] = biome
        record["biomes"] = biomes
        record["landscape"] = list(r.get("compatibleBiome", []))
        record["worldGrammar"] = grammars
        record["visualStyle"] = visual_style
        record["styleVariant"] = style_variant
        record["styleTraits"] = style_traits
        record["textureSize"] = max((max(s) for s in facts["textureSizes"]), default=None)
        record["materialCount"] = len(facts["uniqueMaterials"])
        record["collisionStatus"] = status["collisionStatus"]
        record["lodStatus"] = status["lodStatus"]
        record["animationStatus"] = status["animationStatus"]
        record["previewPath"] = preview
        record["thumbnailPath"] = thumb
        record["licensePath"] = lic_path
        record["licenseFileStatus"] = lic_how
        record["licenseStatus"] = "cc0-clear" if (r.get("license") or {}).get("spdx") == "CC0-1.0" else "review"
        record["dimensions"] = dims
        record["sizeClass"] = size_class(dims["maxDim"])
        record["runtimeScale"] = 1.0
        record["scaleFactorApplied"] = (r.get("scale") or {}).get("factor")
        record["performance"] = perf
        record["mount"] = meta["mount"]
        record["clearanceM"] = meta["clearanceM"]
        record["interaction"] = meta["interaction"]
        record["compositionSlots"] = [meta["slot"]] if meta["slot"] else []
        record["stackable"] = meta["stackable"]
        record["risks"] = risks
        record["curatedNotes"] = meta["note"] or ""
        record["fileFacts"] = facts
        record["verifiedBoundingBox"] = {
            "min": facts["bboxMin"],
            "max": facts["bboxMax"],
            "size": facts["bboxSize"],
            "manifestDelta": delta,
            "matchesManifest": bbox_ok,
        }
        record["sourceResolution"] = {
            "originalFile": (r.get("source") or {}).get("originalFile"),
            "resolvedPath": src_resolved,
            "status": src_status,
        }
        record["verification"] = {
            "fileExists": True,
            "previewExists": bool(preview),
            "thumbnailExists": bool(thumb),
            "glbParsed": True,
            "triangleMatchesManifest": facts["triangleCount"] == r["triangleCount"],
            "bboxMatchesManifest": bbox_ok,
            "materialsMatchManifest": sorted(set(facts["uniqueMaterials"])) == sorted(set(r["materials"])),
            "texturesMatchManifest": texture_ok,
            "textureResolutionDuplicatesInManifest": texture_duplicate_in_manifest,
            "animationMatchesManifest": sorted(man_anim) == sorted(facts["animationNames"]),
            "licenseFileExists": bool(lic_path),
            "pathCheckedAt": datetime.now(timezone.utc).isoformat(),
        }
        assets.append(record)

    # ------------------------------------------------------------------
    # Indices
    # ------------------------------------------------------------------
    def index_by(key_fn):
        idx = {}
        for a in assets:
            keys = key_fn(a)
            if keys is None:
                continue
            if isinstance(keys, str):
                keys = [keys]
            for k in keys:
                if k is None:
                    continue
                idx.setdefault(str(k), []).append(a["assetId"])
        return dict(sorted(idx.items()))

    by_tag = {}
    for a in assets:
        for t in a["semanticTags"]:
            by_tag.setdefault(t.lower(), []).append(a["assetId"])

    indices = OrderedDict([
        ("byCategory", index_by(lambda a: a["category"])),
        ("bySubcategory", index_by(lambda a: a["subcategory"])),
        ("byCategories", index_by(lambda a: a["categories"])),
        ("byTag", dict(sorted(by_tag.items()))),
        ("byProgram", index_by(lambda a: a["categories"][1:])),
        ("byBiome", index_by(lambda a: a["biomes"])),
        ("byWorldGrammar", index_by(lambda a: a["worldGrammar"])),
        ("byPlacementGrammar", index_by(lambda a: a["compatibleGrammar"])),
        ("byBuilding", index_by(lambda a: a["compatibleBuilding"])),
        ("byRoom", index_by(lambda a: a["compatibleRoom"])),
        ("byQuality", index_by(lambda a: a["qualityStatus"])),
        ("byCollisionStatus", index_by(lambda a: a["collisionStatus"])),
        ("byPerformanceTier", index_by(lambda a: a["performance"]["triangleTier"])),
        ("bySizeClass", index_by(lambda a: a["sizeClass"])),
        ("byAnimationStatus", index_by(lambda a: a["animationStatus"])),
        ("byLicense", index_by(lambda a: a["license"]["spdx"])),
        ("bySlot", index_by(lambda a: a["compositionSlots"])),
        ("byMount", index_by(lambda a: a["mount"])),
        ("byInteraction", index_by(lambda a: a["interaction"])),
    ])

    # ------------------------------------------------------------------
    # Composition bundles (slot -> candidate ids)
    # ------------------------------------------------------------------
    def slot_assets(prefix):
        # Exact slot wins; only fall back to sub-slots (e.g. shell.window ->
        # shell.window.wide) when there is no exact match.
        exact = [a["assetId"] for a in assets if prefix in a["compositionSlots"]]
        if exact:
            return exact
        return [a["assetId"] for a in assets
                if any(s.startswith(prefix + ".") for s in a["compositionSlots"])]

    bundle_specs = {
        "laboratory": {
            "label": "实验室 / Laboratory",
            "required": ["site.building", "shell.floor", "shell.wall", "shell.corner",
                         "shell.doorway", "shell.door", "lab.workbench", "control.terminal",
                         "storage.cabinet", "lighting.ceiling"],
            "optional": ["shell.window", "shell.wall.low", "lab.analysis-bench", "lab.scanner",
                         "lab.machine", "lab.utility", "lab.hopper", "control.console",
                         "display.wall", "storage.canister", "storage.crate", "seating.lab",
                         "decor.plant", "npc.scientist", "npc.teacher"],
        },
        "classroom": {
            "label": "教室 / Classroom",
            "required": ["shell.floor", "shell.wall", "shell.corner", "shell.doorway",
                         "shell.door", "desk.work", "seating.student", "display.wall.large",
                         "lighting.ceiling"],
            "optional": ["shell.window", "control.terminal", "decor.plant", "decor.books",
                         "npc.teacher", "npc.student"],
        },
        "library": {
            "label": "图书馆 / Library",
            "required": ["shell.floor", "shell.wall", "shell.corner", "shell.doorway",
                         "shell.door", "library.shelf", "seating.bench", "lighting.ceiling"],
            "optional": ["shell.window", "library.shelf.large", "library.shelf.wide",
                         "desk.corner", "seating.student", "decor.books", "lighting.desk",
                         "decor.plant", "npc.researcher", "npc.student"],
        },
        "workshop": {
            "label": "工坊 / Workshop",
            "required": ["shell.floor", "shell.wall", "shell.corner", "shell.doorway",
                         "shell.door", "lab.workbench", "lab.machine", "storage.cabinet",
                         "lighting.ceiling"],
            "optional": ["shell.window", "lab.hoist", "lab.conveyor", "lab.utility",
                         "storage.cart", "storage.crate", "seating.lab", "npc.generic"],
        },
        "office": {
            "label": "办公室 / Office",
            "required": ["shell.floor", "shell.wall", "shell.corner", "shell.doorway",
                         "shell.door", "desk.work", "seating.task", "storage.cabinet",
                         "lighting.desk"],
            "optional": ["shell.window", "desk.monitor", "desk.laptop", "storage.drawers",
                         "decor.plant", "entry.coat-rack", "lighting.ceiling"],
        },
        "control-room": {
            "label": "控制室 / Control Room",
            "required": ["shell.floor", "shell.wall", "shell.corner", "shell.doorway",
                         "shell.door", "control.console", "control.terminal", "display.data",
                         "lighting.ceiling"],
            "optional": ["display.wall.large", "interaction.lever", "interaction.switch",
                         "interaction.button", "seating.task"],
        },
        "storage": {
            "label": "储藏室 / Storage",
            "required": ["shell.floor", "shell.wall", "shell.corner", "shell.doorway",
                         "shell.door", "storage.cabinet", "storage.crate", "lighting.ceiling"],
            "optional": ["storage.drawers", "storage.canister", "storage.fridge", "storage.cart"],
        },
    }

    bundles = OrderedDict()
    for name, spec in bundle_specs.items():
        slots = OrderedDict()
        for slot in spec["required"] + spec["optional"]:
            cands = slot_assets(slot)
            if cands:
                slots[slot] = cands
        bundles[name] = {
            "label": spec["label"],
            "requiredSlots": spec["required"],
            "optionalSlots": spec["optional"],
            "candidates": slots,
        }

    # ------------------------------------------------------------------
    # Stats
    # ------------------------------------------------------------------
    def count_by(fn):
        c = Counter()
        for a in assets:
            v = fn(a)
            if isinstance(v, list):
                for x in v:
                    c[x] += 1
            else:
                c[v] += 1
        return dict(sorted(c.items()))

    stats = OrderedDict([
        ("totalAssets", len(assets)),
        ("totalTriangles", sum(a["triangleCount"] for a in assets)),
        ("totalBytes", sum(a["fileFacts"]["actualLength"] for a in assets)),
        ("totalMaterials", sum(a["materialCount"] for a in assets)),
        ("totalTextureMemoryKB", round(sum(a["performance"]["textureMemoryKB"] for a in assets), 1)),
        ("byCategory", count_by(lambda a: a["category"])),
        ("bySubcategory", count_by(lambda a: a["subcategory"])),
        ("byProgram", count_by(lambda a: a["categories"][1:])),
        ("byBiome", count_by(lambda a: a["biome"])),
        ("byWorldGrammar", count_by(lambda a: a["worldGrammar"])),
        ("byQuality", count_by(lambda a: a["qualityStatus"])),
        ("byCollisionStatus", count_by(lambda a: a["collisionStatus"])),
        ("byPerformanceTier", count_by(lambda a: a["performance"]["triangleTier"])),
        ("bySizeClass", count_by(lambda a: a["sizeClass"])),
        ("byAnimationStatus", count_by(lambda a: a["animationStatus"])),
        ("byLicense", count_by(lambda a: a["license"]["spdx"])),
        ("byPlacementGrammar", count_by(lambda a: a["compatibleGrammar"])),
    ])

    heaviest = sorted(assets, key=lambda a: a["triangleCount"], reverse=True)[:12]
    largest = sorted(assets, key=lambda a: a["dimensions"]["maxDim"], reverse=True)[:12]

    index = OrderedDict([
        ("schemaVersion", SCHEMA_VERSION),
        ("generatedAt", datetime.now(timezone.utc).isoformat()),
        ("project", "秩域 · 主元盆地 — Asset Database & Intelligent Retrieval"),
        ("sourceManifest", {
            "path": "assets/manifest/asset-manifest-v2.json",
            "sha256": sha256(MANIFEST),
            "assetCount": len(records),
            "note": "原始 Manifest 只读；本索引在其字段之上追加派生字段，不覆盖原文件。",
        }),
        ("conventions", manifest.get("conventions")),
        ("taxonomies", {
            "category": M.CATEGORIES,
            "program": M.PROGRAMS,
            "room": M.ROOMS,
            "biome": M.BIOMES,
            "worldGrammar": M.WORLD_GRAMMARS,
            "building": M.BUILDINGS,
            "sizeClass": ["tiny", "small", "medium", "large", "huge"],
            "performanceTier": ["low", "medium", "high", "very-high"],
            "collisionStatus": ["embedded", "proxy-valid", "not-required", "missing"],
            "lodStatus": ["none", "lod1", "lod2", "lod3", "impostor"],
            "animationStatus": ["static", "animated", "riggable"],
            "qualityStatus": ["approved", "needs-style-review", "deprecated"],
        }),
        ("stats", stats),
        ("heaviestAssets", [{"assetId": a["assetId"], "triangleCount": a["triangleCount"],
                             "tier": a["performance"]["triangleTier"],
                             "recommendedLod": a["performance"]["recommendedLod"]} for a in heaviest]),
        ("largestAssets", [{"assetId": a["assetId"], "size": [a["dimensions"]["width"],
                                                               a["dimensions"]["height"],
                                                               a["dimensions"]["depth"]],
                            "sizeClass": a["sizeClass"]} for a in largest]),
        ("indices", indices),
        ("compositionBundles", bundles),
        ("verification", audit),
        ("assets", assets),
    ])

    out = DB_DIR / "asset-index.json"
    with out.open("w", encoding="utf-8") as f:
        json.dump(index, f, ensure_ascii=False, indent=1)
    print(f"wrote {out} ({out.stat().st_size} bytes)")
    print(json.dumps({k: audit[k] for k in audit if k not in ("issues", "notes")}, ensure_ascii=False, indent=1))
    if audit["issues"]:
        print("ISSUES:")
        for i in audit["issues"]:
            print(" -", i)
    if audit["notes"]:
        print("NOTES:")
        for i in audit["notes"]:
            print(" -", i)


if __name__ == "__main__":
    main()
