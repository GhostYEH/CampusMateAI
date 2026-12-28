#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
artlib.py — Asset art-direction + normalization library for the
"Polished Stylized Isometric 2.5D" library.

Responsibilities
  * one shared palette (warm ivory / sand / sage / teal / slate + accents)
  * texture + material remapping into that palette
  * metric normalization: 1 unit = 1 m, origin = bottom center, forward = +Z
  * GLB introspection (triangles, bounds, materials, textures, skins, clips)
"""
import os
import json
import struct
import colorsys
import numpy as np
import trimesh
from PIL import Image

PAL = {
    'ivory_light': (247, 240, 226),
    'ivory': (235, 222, 199),
    'bone': (214, 197, 170),
    'warm_gray': (166, 155, 139),
    'warm_gray_dark': (110, 101, 92),
    'charcoal': (62, 60, 58),
    'sand_pale': (226, 200, 154),
    'sand': (200, 168, 118),
    'sand_dark': (164, 128, 86),
    'gold_pale': (236, 198, 136),
    'gold_light': (214, 158, 84),
    'gold': (198, 127, 45),
    'gold_dark': (140, 80, 28),
    'copper': (168, 92, 54),
    'copper_dark': (122, 63, 34),
    'moss_light': (148, 172, 100),
    'moss': (112, 140, 74),
    'moss_dark': (80, 104, 56),
    'olive': (118, 130, 82),
    'aqua_pale': (188, 228, 222),
    'aqua': (128, 198, 192),
    'teal_light': (96, 168, 157),
    'teal': (40, 130, 120),
    'teal_dark': (24, 84, 79),
    'slate_pale': (190, 198, 202),
    'slate_light': (146, 156, 162),
    'slate': (98, 110, 120),
    'slate_dark': (66, 76, 86),
    'terracotta_light': (208, 133, 108),
    'terracotta': (184, 92, 69),
    'terracotta_dark': (126, 58, 44),
    'mauve': (138, 106, 123),
    'mauve_light': (176, 143, 159),
    'skin_light': (243, 206, 176),
    'skin': (226, 178, 146),
    'skin_tan': (198, 148, 116),
    'skin_dark': (156, 106, 80),
    'hair_dark': (58, 44, 38),
    'hair_brown': (96, 66, 46),
}

RAMPS = {
    'neutral_arch': ['warm_gray', 'bone', 'ivory', 'ivory_light'],
    'neutral_prop': ['charcoal', 'warm_gray_dark', 'warm_gray', 'bone'],
    'neutral_soft': ['warm_gray_dark', 'warm_gray', 'bone', 'ivory'],
    'wood': ['copper_dark', 'copper', 'gold_dark', 'gold'],
    'wood_light': ['gold_dark', 'gold', 'gold_light', 'gold_pale'],
    'sand': ['sand_dark', 'sand', 'sand_pale', 'ivory'],
    'moss': ['moss_dark', 'moss', 'olive', 'moss_light'],
    'water': ['teal_dark', 'teal', 'aqua', 'aqua_pale'],
    'stone': ['slate_dark', 'slate', 'slate_light', 'slate_pale'],
    'teal': ['teal_dark', 'teal', 'teal_light', 'aqua_pale'],
    'terracotta': ['terracotta_dark', 'terracotta', 'terracotta_light', 'gold_pale'],
    'mauve': ['hair_brown', 'mauve', 'mauve_light', 'ivory'],
    'skin': ['skin_dark', 'skin_tan', 'skin', 'skin_light'],
}

# Kenney kits name their materials semantically; map each to one art-directed
# colour so every kit shares the same material language.
SEMANTIC = {
    'grass': 'moss',
    'plant': 'moss',
    'leafsgreen': 'moss',
    'leafsdark': 'moss_dark',
    'leafsfall': 'terracotta_light',
    'wood': 'gold_light',
    'wooddark': 'gold',
    'woodbark': 'gold',
    'woodbarkdark': 'copper',
    'woodbirch': 'sand_pale',
    'woodinner': 'sand',
    'dirt': 'sand_dark',
    'dirtdark': 'copper',
    'stone': 'slate_light',
    'stonedark': 'slate',
    'metal': 'bone',
    'metallight': 'ivory_light',
    'metalmedium': 'warm_gray',
    'metaldark': 'warm_gray_dark',
    'glass': 'aqua_pale',
    'material-glass': 'aqua_pale',
    'water': 'aqua',
    'carpet': 'teal_light',
    'carpetwhite': 'ivory_light',
    'carpetblue': 'teal',
    'carpetdarker': 'teal_dark',
    'colorred': 'terracotta',
    'colorreddark': 'terracotta_dark',
    'coloryellow': 'gold_light',
    'colorpurple': 'mauve',
    'colortan': 'sand',
    'colorwhite': 'ivory_light',
    'corn': 'gold_light',
    'lamp': 'gold_pale',
    'fur': 'gold_dark',
}


def semantic_color(name):
    key = ''.join(ch for ch in (name or '').lower() if ch.isalnum() or ch in '-')
    if key in SEMANTIC:
        return PAL[SEMANTIC[key]]
    # tolerate suffixes such as "wood_2", "metal-plate"
    for k, v in sorted(SEMANTIC.items(), key=lambda kv: -len(kv[0])):
        if key.startswith(k):
            return PAL[v]
    return None


def ramp(name, v):
    steps = RAMPS[name]
    if v < 0.30:
        i = 0
    elif v < 0.55:
        i = 1
    elif v < 0.80:
        i = 2
    else:
        i = 3
    return PAL[steps[i]]


def _name_has(name, keys):
    n = (name or '').lower()
    return any(k in n for k in keys)


def map_color(rgb, kind='prop', name=''):
    r, g, b = rgb
    if r + g + b < 12:
        return (r, g, b)
    sem = semantic_color(name)
    if sem is not None:
        return sem
    if kind == 'road':
        _h, _s, v = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
        if v < 0.28:
            return PAL['slate_dark']
        if v < 0.52:
            return PAL['slate']
        if v < 0.78:
            return PAL['slate_light']
        return PAL['ivory_light']
    h, s, v = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
    deg = h * 360.0

    if _name_has(name, ('glass', 'window', 'lens')):
        return PAL['aqua_pale']
    if _name_has(name, ('water', 'river', 'sea')):
        return ramp('water', v)
    if _name_has(name, ('leaf', 'leaves', 'foliage', 'grass', 'plant', 'bush', 'hedge', 'crop', 'vine', 'moss')):
        return ramp('moss', v)
    if _name_has(name, ('skin', 'face', 'head')):
        return ramp('skin', v)
    if _name_has(name, ('hair', 'beard', 'brow')):
        return PAL['hair_dark'] if v < 0.5 else PAL['hair_brown']
    if _name_has(name, ('bark', 'trunk', 'log', 'wooddark', 'darkwood')):
        return ramp('wood', v)
    if _name_has(name, ('wood',)):
        return ramp('wood_light', v)
    if _name_has(name, ('sand',)):
        return ramp('sand', v)
    if _name_has(name, ('dirt', 'soil', 'mud')):
        return ramp('sand', v * 0.8)
    if _name_has(name, ('rock', 'stone', 'cliff', 'concrete', 'plaster', 'ceiling')):
        return ramp('stone' if kind == 'nature' else 'neutral_arch', v)
    if _name_has(name, ('metal', 'steel', 'chrome', 'iron', 'pipe')):
        return PAL['ivory'] if v > 0.55 else PAL['bone']
    if _name_has(name, ('carpet', 'fabric', 'cushion', 'cloth', 'uphol')):
        return PAL['teal_light'] if v > 0.5 else PAL['teal']

    if kind == 'nature':
        if deg < 20 or deg >= 340:
            return ramp('terracotta', v)
        if 20 <= deg < 45:
            return ramp('wood', v)
        if 45 <= deg < 75:
            return ramp('sand', v)
        if 75 <= deg < 165:
            return ramp('moss', v)
        if 165 <= deg < 260:
            return ramp('water', v) if s > 0.25 else ramp('stone', v)
        if 260 <= deg < 320:
            return ramp('mauve', v)
        return ramp('stone', v)

    if s < 0.22:
        return ramp('neutral_arch' if kind in ('arch', 'environment') else 'neutral_soft', v)
    if deg < 16 or deg >= 345:
        return ramp('terracotta', v)
    if deg < 45:
        return ramp('wood_light', v)
    if deg < 70:
        return ramp('sand', v)
    if deg < 100:
        return ramp('moss', v)
    if deg < 200:
        return ramp('teal', v)
    if deg < 265:
        return ramp('stone', v)
    if deg < 320:
        return ramp('mauve', v)
    return ramp('terracotta', v)


def remap_image(img, kind='prop', name=''):
    rgba = img.convert('RGBA')
    arr = np.array(rgba, dtype=np.uint8, copy=True)
    flat = arr.reshape(-1, 4)
    keys = flat[:, :3]
    uniq, inverse = np.unique(keys, axis=0, return_inverse=True)
    lut = np.zeros_like(uniq)
    for i, (r, g, b) in enumerate(uniq):
        lut[i] = map_color((int(r), int(g), int(b)), kind, name)
    flat[:, :3] = lut[inverse]
    return Image.fromarray(flat.reshape(arr.shape), 'RGBA')


def _iter_materials(scene):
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
        yield geom, mat


def normalize_scene(src, scale=1.0, yaw=0.0):
    scene = trimesh.load(src, force='scene', process=False)
    if not isinstance(scene, trimesh.Scene):
        scene = trimesh.Scene(scene)
    theta = float(yaw) * np.pi / 180.0
    c, s = np.cos(theta), np.sin(theta)
    R = np.array([[c, 0, s, 0], [0, 1, 0, 0], [-s, 0, c, 0], [0, 0, 0, 1]], dtype=float)
    scene.apply_transform(R)
    scene.apply_scale(float(scale))
    b = scene.bounds
    shift = np.array([-((b[0][0] + b[1][0]) / 2.0), -b[0][1], -((b[0][2] + b[1][2]) / 2.0)])
    scene.apply_translation(shift)
    return scene


def apply_art(scene, kind='prop', name_prefix=''):
    for geom, mat in _iter_materials(scene):
        name = getattr(mat, 'name', '') or ''
        tex = getattr(mat, 'baseColorTexture', None)
        if tex is not None:
            img = tex if isinstance(tex, Image.Image) else Image.fromarray(np.asarray(tex))
            mat.baseColorTexture = remap_image(img, kind, name or name_prefix)
        factor = getattr(mat, 'baseColorFactor', None)
        if factor is not None and len(factor) >= 3:
            fr, fg, fb = int(factor[0]), int(factor[1]), int(factor[2])
            nr, ng, nb = map_color((fr, fg, fb), kind, name or name_prefix)
            a = int(factor[3]) if len(factor) > 3 else 255
            mat.baseColorFactor = np.array([nr, ng, nb, a], dtype=np.uint8)
        lname = name.lower() + ' ' + (name_prefix or '').lower()
        is_water = 'water' in lname or 'river' in lname
        if is_water:
            mat.metallicFactor = 0.0
            mat.roughnessFactor = 0.08
            mat.alphaMode = 'BLEND'
            mat.baseColorFactor = np.array([*PAL['teal_light'], 215], dtype=np.uint8)
            mat.doubleSided = True
        elif 'glass' in lname or 'window' in lname:
            mat.metallicFactor = 0.0
            mat.roughnessFactor = 0.14
            mat.alphaMode = 'BLEND'
            if getattr(mat, 'baseColorTexture', None) is None:
                mat.baseColorFactor = np.array([*PAL['aqua_pale'], 200], dtype=np.uint8)
            mat.doubleSided = True
        elif any(k in lname for k in ('metal', 'steel', 'iron')):
            mat.metallicFactor = 0.30
            mat.roughnessFactor = 0.50
        elif any(k in lname for k in ('wood', 'fabric', 'cloth', 'leaf', 'grass')):
            mat.metallicFactor = 0.0
            mat.roughnessFactor = 0.74
        else:
            mat.metallicFactor = 0.0
            mat.roughnessFactor = 0.80
    return scene


def export_glb(scene, dst):
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    scene.export(dst, file_type='glb')
    return dst


def glb_json(path):
    with open(path, 'rb') as f:
        data = f.read()
    magic, ver, length = struct.unpack('<III', data[:12])
    ok = magic == 0x46546C67
    off, js, bin_chunk = 12, None, b''
    while off < len(data):
        clen, ctype = struct.unpack('<II', data[off:off + 8])
        chunk = data[off + 8:off + 8 + clen]
        if ctype == 0x4E4F534A:
            js = json.loads(chunk.decode('utf-8'))
        elif ctype == 0x004E4942:
            bin_chunk = chunk
        off += 8 + clen
    return {'ok': ok, 'version': ver, 'bytes': len(data), 'json': js, 'bin': bin_chunk, 'raw': data}


def _png_size(buf):
    if len(buf) < 24:
        return (0, 0)
    return struct.unpack('>II', buf[16:24])


def _jpeg_size(buf):
    i = 2
    while i < len(buf) - 9:
        if buf[i] != 0xFF:
            i += 1
            continue
        marker = buf[i + 1]
        if marker in (0xC0, 0xC1, 0xC2):
            h, w = struct.unpack('>HH', buf[i + 5:i + 9])
            return (w, h)
        seg_len = struct.unpack('>H', buf[i + 2:i + 4])[0]
        i += 2 + seg_len
    return (0, 0)


def inspect_glb(path):
    g = glb_json(path)
    js, bin_chunk = g['json'], g['bin']
    tris = 0
    verts = 0
    for m in js.get('meshes', []):
        for p in m.get('primitives', []):
            mode = p.get('mode', 4)
            if 'indices' in p:
                n = js['accessors'][p['indices']]['count']
            else:
                pos = p['attributes'].get('POSITION')
                n = js['accessors'][pos]['count'] if pos is not None else 0
            if mode == 4:
                tris += n // 3
            pos = p['attributes'].get('POSITION')
            if pos is not None:
                verts += js['accessors'][pos]['count']
    textures = []
    for img in js.get('images', []):
        entry = {'mimeType': img.get('mimeType'), 'name': img.get('name'), 'embedded': 'uri' not in img,
                 'size': [0, 0], 'bytes': 0}
        if 'bufferView' in img:
            bv = js['bufferViews'][img['bufferView']]
            buf = bin_chunk[bv.get('byteOffset', 0): bv.get('byteOffset', 0) + bv['byteLength']]
            entry['bytes'] = len(buf)
            if (img.get('mimeType') or '').endswith('png'):
                entry['size'] = list(_png_size(buf))
            elif (img.get('mimeType') or '').endswith('jpeg'):
                entry['size'] = list(_jpeg_size(buf))
        elif 'uri' in img:
            entry['uri'] = img['uri'][:60]
        textures.append(entry)
    materials = []
    for mat in js.get('materials', []):
        pbr = mat.get('pbrMetallicRoughness', {})
        materials.append({
            'name': mat.get('name', ''),
            'metallic': pbr.get('metallicFactor', 1.0),
            'roughness': pbr.get('roughnessFactor', 1.0),
            'alphaMode': mat.get('alphaMode', 'OPAQUE'),
            'doubleSided': bool(mat.get('doubleSided', False)),
            'baseColorTexture': 'baseColorTexture' in pbr,
        })
    anims = [a.get('name', 'anim%d' % i) for i, a in enumerate(js.get('animations', []))]
    skins = js.get('skins', [])
    joints = max([len(s.get('joints', [])) for s in skins], default=0)
    external = [i.get('uri') for i in js.get('images', []) if 'uri' in i]
    return {
        'magicOK': g['ok'], 'version': g['version'], 'bytes': g['bytes'],
        'nodes': len(js.get('nodes', [])), 'meshes': len(js.get('meshes', [])),
        'primitives': sum(len(m.get('primitives', [])) for m in js.get('meshes', [])),
        'triangles': tris, 'vertices': verts,
        'materials': materials, 'textures': textures,
        'skins': len(skins), 'joints': joints, 'animations': anims,
        'externalImageURIs': len(external),
    }


def bounds_of(path):
    scene = trimesh.load(path, force='scene', process=False)
    b = scene.bounds
    return {
        'bounds': [[round(float(v), 3) for v in row] for row in b],
        'size': [round(float(v), 3) for v in (b[1] - b[0])],
        'minY': round(float(b[0][1]), 4),
        'centerXZ': [round(float((b[0][0] + b[1][0]) / 2), 4), round(float((b[0][2] + b[1][2]) / 2), 4)],
    }
