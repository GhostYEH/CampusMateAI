# -*- coding: utf-8 -*-
"""Build batch 2: normalize + art-direct + export + measure + sidecar json."""
import os, sys, json, hashlib, shutil
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from artlib import normalize_scene, apply_art, export_glb, inspect_glb, bounds_of

PROJ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SPEC = os.path.join(PROJ, "assets", "spec", "batch2.json")
CATDIR = {
    "nature": "nature", "architecture": "architecture", "furniture": "furniture",
    "education": "education", "interactive": "interactive", "characters": "characters",
}
LICENSE_FILE = {
    "nature-kit": "kenney/nature-kit-LICENSE.txt",
    "survival-kit": "kenney/survival-kit-LICENSE.txt",
    "pirate-kit": "kenney/pirate-kit-LICENSE.txt",
    "furniture-kit": "kenney/furniture-kit-LICENSE.txt",
    "space-station-kit": "kenney/space-station-kit-LICENSE.txt",
    "modular-space-kit": "kenney/modular-space-kit-LICENSE.txt",
    "factory-kit": "kenney/factory-kit-LICENSE.txt",
    "city-kit-roads": "kenney/city-kit-roads-LICENSE.txt",
    "building-kit": "kenney/building-kit-LICENSE.txt",
    "animated-characters-protagonists": "kenney/animated-characters-protagonists-LICENSE.txt",
}

def dim_of(size, axis):
    x, y, z = size
    if axis == "y":
        return max(y, 1e-6)
    if axis == "x":
        return max(x, 1e-6)
    return max(x, z, 1e-6)

def main(limit=None):
    spec = json.load(open(SPEC, encoding="utf-8"))
    if limit:
        spec = spec[:limit]
    registry = []
    for e in spec:
        src = os.path.join(PROJ, e["src"])
        if not os.path.exists(src):
            alt = src.replace("GLB format", "GLTF format") if "GLB format" in src else src.replace("GLTF format", "GLB format")
            if os.path.exists(alt):
                src = alt
        if not os.path.exists(src):
            print("MISSING", e["slug"], e["src"]); continue
        b0 = bounds_of(src)
        scale = float(e["targetSize"]) / dim_of(b0["size"], e["targetAxis"])
        scene = normalize_scene(src, scale=scale, yaw=e.get("yaw", 0.0))
        apply_art(scene, kind=e["kind"], name_prefix=e["slug"])
        dst_rel = f"approved/{CATDIR[e['category']]}/{e['slug']}.glb"
        dst = os.path.join(PROJ, "assets", dst_rel)
        export_glb(scene, dst)
        info = inspect_glb(dst)
        dims = bounds_of(dst)
        rec = dict(e)
        rec.update({
            "scale": round(scale, 4),
            "size": dims["size"], "bounds": dims["bounds"], "minY": dims["minY"],
            "triangles": info["triangles"], "vertices": info["vertices"],
            "materials": info["materials"], "textures": info["textures"],
            "bytes": info["bytes"], "sha256": hashlib.sha256(open(dst, "rb").read()).hexdigest(),
            "glb": dst_rel,
        })
        registry.append(rec)
        print(f"{e['slug']:26} s={scale:5.2f} size={dims['size']} tris={info['triangles']:5} tex={len(info['textures'])} {info['bytes']//1024}KB")

    out = os.path.join(PROJ, "assets", "manifest", "build-batch2.json")
    json.dump(registry, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("built", len(registry))

if __name__ == "__main__":
    n = int(sys.argv[1]) if len(sys.argv) > 1 else None
    main(n)
