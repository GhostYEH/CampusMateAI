"""Build parametric building prefabs from approved Building Kit modules.

Walls are oriented by explicit side (the kit's detailed facade faces -X at yaw 0),
geometry is concatenated per material, so a prefab keeps one primitive per material
plus a flat roof slab and a text sign.
"""
import os, sys, json, math
import numpy as np
import trimesh
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import artlib

PROJ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ENV = os.path.join(PROJ, "assets", "approved", "environment")
OUT = os.path.join(PROJ, "assets", "approved", "architecture")
os.makedirs(OUT, exist_ok=True)

FONT_CN = os.getenv("HEWAN_SIGN_FONT_CN", os.path.join(PROJ, "godot-client", "assets", "fonts", "HeWangUI.ttf"))
FONT_EN = os.getenv("HEWAN_SIGN_FONT_EN", FONT_CN)
SIDE_YAW = {"+z": 90, "-z": -90, "+x": 180, "-x": 0}

_cache = {}


def module(key):
    if key in _cache:
        return _cache[key]
    sc = trimesh.load(os.path.join(ENV, key + ".glb"), force="scene")
    parts = []
    lo = np.array([1e9, 1e9, 1e9])
    hi = np.array([-1e9, -1e9, -1e9])
    for name, g in sc.geometry.items():
        v = np.array(g.vertices, dtype=np.float64)
        f = np.array(g.faces, dtype=np.int64)
        uv = np.array(g.visual.uv, dtype=np.float64)
        mat = g.visual.material
        parts.append([v, f, uv, mat, mat.name or "colormap"])
        lo = np.minimum(lo, g.bounds[0])
        hi = np.maximum(hi, g.bounds[1])
    off = np.array([(lo[0] + hi[0]) / 2.0, lo[1], (lo[2] + hi[2]) / 2.0])
    for p in parts:
        p[0] = p[0] - off
    _cache[key] = parts
    return parts


def place(key, x, y, z, side=None, yaw=0.0):
    if side is not None:
        yaw = SIDE_YAW[side]
    prims = []
    R = trimesh.transformations.rotation_matrix(math.radians(yaw), [0, 1, 0])
    for v, f, uv, mat, mn in module(key):
        vv = v @ R[:3, :3].T + [x, y, z]
        prims.append((vv, f, uv, mat, mn))
    return prims


def sign_image(cn, en, w=768, h=192):
    img = Image.new("RGB", (w, h), (40, 44, 48))
    d = ImageDraw.Draw(img)
    d.rectangle([6, 6, w - 7, h - 7], outline=(186, 152, 88), width=5)
    try:
        f1 = ImageFont.truetype(FONT_CN, 86)
        f2 = ImageFont.truetype(FONT_EN, 32)
    except Exception:
        f1 = f2 = ImageFont.load_default()
    tw = d.textlength(cn, font=f1)
    d.text(((w - tw) / 2, 14), cn, font=f1, fill=(242, 234, 214))
    tw2 = d.textlength(en, font=f2)
    d.text(((w - tw2) / 2, h - 48), en, font=f2, fill=(186, 152, 88))
    return img


def sign_mesh(cn, en, width=2.6):
    img = sign_image(cn, en)
    h = width * img.height / img.width
    v = np.array([[-width / 2, 0, 0], [width / 2, 0, 0], [width / 2, h, 0], [-width / 2, h, 0]], dtype=float)
    f = np.array([[0, 1, 2], [0, 2, 3]])
    uv = np.array([[0, 1], [1, 1], [1, 0], [0, 0]], dtype=float)
    mat = trimesh.visual.material.PBRMaterial(
        name="sign", baseColorTexture=img, metallicFactor=0.0, roughnessFactor=0.85,
        alphaMode="OPAQUE", doubleSided=False)
    return trimesh.Trimesh(vertices=v, faces=f, visual=trimesh.visual.TextureVisuals(uv=uv, material=mat),
                           process=False)


def rect_shell(W, D, stories, style_front, style_side, sign=None):
    parts = []
    hw, hd = W / 2.0, D / 2.0
    nw, nd = int(W / 2), int(D / 2)
    for st in range(stories):
        y = st * 2.4
        for i in range(nw):
            key = style_front(i, nw, st)
            if key:
                x = -hw + 1 + i * 2
                parts += place(key, x, y, hd - 0.05, side="+z")
                parts += place(key, x, y, -(hd - 0.05), side="-z")
        for i in range(nd):
            key = style_side(i, nd, st)
            if key:
                z = -hd + 1 + i * 2
                parts += place(key, hw - 0.05, y, z, side="+x")
                parts += place(key, -(hw - 0.05), y, z, side="-x")
        for ix in range(nw):
            for iz in range(nd):
                parts += place("env-floor-tile-01", -hw + 1 + ix * 2, y, -hd + 1 + iz * 2)
    y = stories * 2.4
    for i in range(nw):
        x = -hw + 1 + i * 2
        parts += place("env-wall-low-01", x, y + 0.06, hd - 0.05, side="+z")
        parts += place("env-wall-low-01", x, y + 0.06, -(hd - 0.05), side="-z")
    for i in range(nd):
        z = -hd + 1 + i * 2
        parts += place("env-wall-low-01", hw - 0.05, y + 0.06, z, side="+x")
        parts += place("env-wall-low-01", -(hw - 0.05), y + 0.06, z, side="-x")
    parts += place("env-door-01", 0, 0, hd - 0.04, yaw=0)
    # flat roof slab (kept separate: solid colour, no atlas sampling artifacts)
    roof = trimesh.creation.box(extents=[W + 0.1, 0.14, D + 0.1])
    roof.apply_translation([0, y + 0.07, 0])
    roof.visual = trimesh.visual.TextureVisuals(
        material=trimesh.visual.material.PBRMaterial(
            name="roof_slab", baseColorFactor=[212, 201, 178, 255], metallicFactor=0.0,
            roughnessFactor=0.92, alphaMode="OPAQUE"))
    s = None
    if sign:
        s = sign_mesh(sign[0], sign[1], width=min(2.8, W * 0.3))
        s.apply_translation([0, (stories - 1) * 2.4 + 2.62, hd + 0.06])
    return parts, s, roof


def build(name, slug, parts, sign=None, roof=None, notes=""):
    groups, order = {}, []
    for v, f, uv, mat, mn in parts:
        img = getattr(mat, "baseColorTexture", None)
        key = (mn, id(img))
        if key not in groups:
            groups[key] = [mat, [], [], [], 0]
            order.append(key)
        g = groups[key]
        g[1].append(v)
        g[2].append(f + g[4])
        g[3].append(uv)
        g[4] += len(v)
    scene = trimesh.Scene()
    for i, key in enumerate(order):
        mat, vs, fs, uvs, _ = groups[key]
        mesh = trimesh.Trimesh(vertices=np.vstack(vs), faces=np.vstack(fs),
                               visual=trimesh.visual.TextureVisuals(uv=np.vstack(uvs), material=mat),
                               process=False)
        scene.add_geometry(mesh, geom_name=f"m{i}_{key[0]}")
    if roof is not None:
        scene.add_geometry(roof, geom_name="roof")
    if sign is not None:
        scene.add_geometry(sign, geom_name="sign")
    b = scene.bounds
    for g in scene.geometry.values():
        g.apply_translation([0, -b[0][1], 0])
    path = os.path.join(OUT, slug + ".glb")
    artlib.export_glb(scene, path)
    info = artlib.inspect_glb(path)
    b = scene.bounds
    rec = dict(slug=slug, name=name, file=os.path.relpath(path, PROJ).replace("\\", "/"),
               size=[round(float(b[1][i] - b[0][i]), 3) for i in range(3)],
               tris=info["triangles"], verts=info["vertices"],
               materials=len(info["materials"]), textures=len(info["textures"]), bytes=info["bytes"],
               notes=notes)
    print(f'{slug:24s} {rec["size"]} tris={rec["tris"]:5d} mats={rec["materials"]} tex={rec["textures"]} {rec["bytes"]//1024}KB')
    return rec


def main():
    recs = []
    p, s, r = rect_shell(6, 6, 1, lambda i, n, st: "env-arch-01" if i == n // 2 else "env-window-02",
                         lambda i, n, st: "env-window-02", ("民宅", "HOUSE"))
    recs.append(build("民宅 House", "arch.house-01", p, s, r, "6x6 m, 1 storey 2.4 m + roof deck"))

    def lib_f(i, n, st):
        if st == 0:
            if i == n // 2:
                return "env-arch-01"
            return "env-window-01" if i in (1, n - 2) else "env-wall-01"
        return "env-window-01" if i % 2 == 1 else "env-wall-01"
    p, s, r = rect_shell(14, 10, 2, lib_f, lambda i, n, st: "env-window-02" if i % 2 == 0 else "env-wall-01",
                         ("图书馆", "LIBRARY"))
    recs.append(build("图书馆 Library", "arch.library-01", p, s, r, "14x10 m, 2 storeys"))

    p, s, r = rect_shell(10, 10, 2, lambda i, n, st: "env-arch-01" if (i == n // 2 and st == 0) else "env-window-02",
                         lambda i, n, st: "env-window-02", ("实验楼", "LABORATORY"))
    recs.append(build("实验楼 Laboratory", "arch.laboratory-01", p, s, r, "10x10 m, 2 storeys, glass band facade"))

    p, s, r = rect_shell(14, 10, 2,
                         lambda i, n, st: ("env-arch-01" if (i == n // 2 and st == 0) else ("env-window-01" if i % 2 == 1 else "env-wall-01")),
                         lambda i, n, st: "env-window-02", ("研究中心", "RESEARCH CENTER"))
    for dx in (-2, 2):
        for dz in (-2, 2):
            p += place("env-pillar-02", dx, 4.8, dz)
    for ix in range(2):
        for iz in range(2):
            p += place("env-floor-tile-01", -1 + ix * 2, 7.14, -1 + iz * 2)
    for x in (-1.6, 0, 1.6):
        p += place("env-wall-low-01", x, 7.2, 1.9, side="+z")
        p += place("env-wall-low-01", x, 7.2, -1.9, side="-z")
    recs.append(build("研究中心 Research Center", "arch.research-center-01", p, s, r,
                      "14x10 m, 2 storeys + rooftop observation deck"))

    p, s, r = rect_shell(10, 6, 1, lambda i, n, st: "env-arch-01" if i == n // 2 else "env-window-01",
                         lambda i, n, st: "env-wall-01", ("工坊", "WORKSHOP"))
    recs.append(build("工坊 Workshop", "arch.workshop-01", p, s, r, "10x6 m, single tall storey"))

    p, s, r = rect_shell(6, 6, 3, lambda i, n, st: "env-arch-01" if st == 0 else "env-window-02",
                         lambda i, n, st: "env-window-02", ("钟塔", "TOWER"))
    recs.append(build("钟塔 Tower", "arch.tower-01", p, s, r, "6x6 m, 3 storeys 7.2 m"))

    json.dump(recs, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "prefabs-report.json"), "w",
                         encoding="utf-8"), ensure_ascii=False, indent=1)
    print("prefabs", len(recs))


if __name__ == "__main__":
    main()
