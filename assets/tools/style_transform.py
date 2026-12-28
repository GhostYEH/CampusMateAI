#!/usr/bin/env python3
"""Normalize scale/origin/orientation and harmonize materials for the 2.5D asset library."""
import os, math, colorsys
import numpy as np
import trimesh
from PIL import Image

# ---------- palette ----------
PAL = {
    'ivory_light': (247, 239, 224),
    'ivory': (234, 220, 196),
    'bone': (214, 196, 168),
    'warm_gray': (167, 155, 138),
    'warm_gray_dark': (110, 101, 92),
    'charcoal': (59, 58, 58),
    'cream': (255, 246, 228),
    'teal_dark': (24, 84, 79),
    'teal': (40, 130, 120),
    'teal_light': (96, 168, 157),
    'teal_pale': (152, 200, 190),
    'gold_dark': (140, 80, 28),
    'gold': (198, 127, 45),
    'gold_light': (222, 165, 82),
    'gold_pale': (236, 198, 136),
    'copper_dark': (122, 63, 34),
    'copper': (168, 92, 54),
    'copper_light': (201, 131, 90),
    'terracotta_dark': (126, 58, 44),
    'terracotta': (184, 92, 69),
    'terracotta_light': (208, 133, 108),
    'slate_dark': (60, 72, 80),
    'slate': (92, 107, 118),
    'slate_light': (135, 152, 162),
    'slate_pale': (180, 193, 200),
    'teal_slate_dark': (58, 80, 78),
    'teal_slate': (92, 116, 111),
    'teal_slate_light': (133, 155, 149),
    'teal_slate_pale': (185, 201, 194),
    'olive_dark': (94, 98, 56),
    'olive': (122, 132, 80),
    'olive_light': (160, 168, 116),
    'mauve_dark': (94, 70, 83),
    'mauve': (138, 106, 123),
    'mauve_light': (176, 143, 159),
}

def ramp(name, v):
    """Pick one of four steps of a ramp by source value."""
    steps = {
        'teal': ['teal_dark', 'teal', 'teal_light', 'teal_pale'],
        'gold': ['gold_dark', 'gold', 'gold_light', 'gold_pale'],
        'copper': ['copper_dark', 'copper', 'copper_light', 'gold_pale'],
        'terracotta': ['terracotta_dark', 'terracotta', 'terracotta_light', 'gold_pale'],
        'slate': ['slate_dark', 'slate', 'slate_light', 'slate_pale'],
        'teal_slate': ['teal_slate_dark', 'teal_slate', 'teal_slate_light', 'teal_slate_pale'],
        'olive': ['olive_dark', 'olive', 'olive_light', 'olive_light'],
        'mauve': ['mauve_dark', 'mauve', 'mauve_light', 'mauve_light'],
        'neutral_arch': ['warm_gray', 'bone', 'ivory', 'ivory_light'],
        'neutral_prop': ['charcoal', 'warm_gray_dark', 'warm_gray', 'bone'],
        'neutral_soft': ['warm_gray_dark', 'warm_gray', 'bone', 'ivory'],
    }[name]
    if v < 0.34: i = 0
    elif v < 0.62: i = 1
    elif v < 0.85: i = 2
    else: i = 3
    return PAL[steps[i]]

def map_rgb(r, g, b, kind='prop', name=''):
    """Map a source sRGB color into the project palette."""
    if r + g + b < 9:
        return (r, g, b)
    h, s, v = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
    lname = (name or '').lower()
    if 'glass' in lname:
        return PAL['teal_pale']
    if any(k in lname for k in ('metal', 'steel', 'chrome', 'iron')):
        return PAL['ivory'] if v > 0.55 else PAL['bone']
    if 'wooddark' in lname or 'darkwood' in lname:
        return PAL['gold_dark']
    if 'wood' in lname:
        return PAL['gold']
    if any(k in lname for k in ('carpet', 'fabric', 'cushion', 'cloth', 'uphol')):
        return PAL['teal']
    if any(k in lname for k in ('leaf', 'plant', 'grass')):
        return ramp('teal', v)
    if any(k in lname for k in ('stone', 'rock', 'concrete', 'plaster')):
        return ramp('neutral_arch' if kind == 'environment' else 'neutral_soft', v)
    if s < 0.26:
        return ramp('neutral_arch' if kind == 'environment' else 'neutral_soft', v)
    deg = h * 360.0
    if deg < 16 or deg >= 345:
        return ramp('terracotta', v)
    if deg < 42:
        return ramp('copper', v)
    if deg < 70:
        return ramp('gold', v)
    if deg < 100:
        return ramp('olive', v)
    if deg < 195:
        return ramp('teal', v)
    if deg < 260:
        return ramp('teal_slate', v)
    if deg < 310:
        return ramp('slate', v)
    return ramp('mauve', v)

def remap_texture(img, kind, name):
    rgba = img.convert('RGBA')
    arr = np.array(rgba, dtype=np.uint8)
    flat = arr.reshape(-1, 4)
    keys = flat[:, :3]
    uniq, inverse = np.unique(keys, axis=0, return_inverse=True)
    lut = np.zeros_like(uniq)
    for i, (r, g, b) in enumerate(uniq):
        lut[i] = map_rgb(int(r), int(g), int(b), kind, name)
    flat[:, :3] = lut[inverse]
    return Image.fromarray(flat.reshape(arr.shape), 'RGBA')

def transform(src, dst, *, scale=1.0, yaw=0.0, kind='prop', double_sided=False,
              category=None, asset_id=None):
    scene = trimesh.load(src, force='scene', process=False)
    if not isinstance(scene, trimesh.Scene):
        scene = trimesh.Scene(scene)
    b0 = scene.bounds
    center = (b0[0] + b0[1]) / 2.0
    M = np.eye(4)
    c, s = math.cos(yaw), math.sin(yaw)
    R = np.array([[c, 0, s, 0], [0, 1, 0, 0], [-s, 0, c, 0], [0, 0, 0, 1]], dtype=float)
    S = np.diag([scale, scale, scale, 1.0])
    M = R @ S
    scene.apply_transform(M)
    b1 = scene.bounds
    shift = np.array([-((b1[0][0] + b1[1][0]) / 2.0), -b1[0][1], -((b1[0][2] + b1[1][2]) / 2.0)])
    scene.apply_translation(shift)
    # materials
    seen = set()
    for geom in scene.geometry.values():
        visual = getattr(geom, 'visual', None)
        mat = getattr(visual, 'material', None) if visual is not None else None
        if mat is None:
            continue
        key = id(mat)
        if key in seen:
            continue
        seen.add(key)
        name = getattr(mat, 'name', '') or ''
        tex = getattr(mat, 'baseColorTexture', None)
        if tex is not None:
            mat.baseColorTexture = remap_texture(tex, kind, name)
        factor = getattr(mat, 'baseColorFactor', None)
        if factor is not None and len(factor) >= 3:
            r, g, b = [int(x) for x in factor[:3]]
            nr, ng, nb = map_rgb(r, g, b, kind, name)
            mat.baseColorFactor = np.array([nr, ng, nb, int(factor[3]) if len(factor) > 3 else 255], dtype=np.uint8)
        # unified surface response
        if 'glass' in name.lower():
            mat.metallicFactor = 0.0
            mat.roughnessFactor = 0.12
            mat.alphaMode = 'BLEND'
            mat.baseColorFactor = np.array([*PAL['teal_light'], 168], dtype=np.uint8)
            double_sided = True
        elif any(k in name.lower() for k in ('metal', 'steel', 'chrome', 'iron')):
            mat.metallicFactor = 0.35
            mat.roughnessFactor = 0.48
        elif any(k in name.lower() for k in ('wood', 'carpet', 'fabric', 'cloth')):
            mat.metallicFactor = 0.0
            mat.roughnessFactor = 0.72
        else:
            mat.metallicFactor = 0.0
            mat.roughnessFactor = 0.78
        mat.doubleSided = bool(double_sided)
        # keep texture crisp, no mip tricks
        if getattr(mat, 'baseColorTexture', None) is not None:
            mat.baseColorTexture = mat.baseColorTexture.convert('RGBA')
    scene.export(dst, file_type='glb')
    return dst

if __name__ == '__main__':
    import sys, json
    spec = json.load(open(sys.argv[1]))
    for item in spec:
        transform(item['src'], item['dst'], scale=item.get('scale', 1.0), yaw=item.get('yaw', 0.0),
                  kind=item.get('kind', 'prop'), double_sided=item.get('doubleSided', False))
        print('ok', item['dst'])
