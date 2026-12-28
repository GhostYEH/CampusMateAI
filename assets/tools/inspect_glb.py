#!/usr/bin/env python3
"""Inspect GLB files: bounds, triangle count, materials, texture sizes."""
import sys, json, os
import trimesh

def image_size(img):
    try:
        return list(img.size) if hasattr(img, 'size') else None
    except Exception:
        return None

def inspect(path):
    scene = trimesh.load(path, force='scene', process=False)
    geoms = list(scene.geometry.values())
    tris = 0
    verts = 0
    for g in geoms:
        try:
            tris += len(g.faces)
            verts += len(g.vertices)
        except Exception:
            pass
    b = scene.bounds
    ext = (b[1] - b[0]).tolist() if b is not None else None
    mats = {}
    for name, mat in (scene.geometry or {}).items():
        pass
    material_names = set()
    textures = []
    for g in geoms:
        for mat in (g.materials if getattr(g, 'materials', None) else []):
            material_names.add(mat.name)
            for attr in ('baseColorTexture', 'image', 'normalTexture', 'metallicRoughnessTexture'):
                img = getattr(mat, attr, None)
                if img is not None and hasattr(img, 'size'):
                    textures.append({'material': mat.name, 'slot': attr, 'size': list(img.size)})
    return {
        'file': os.path.basename(path),
        'trimesh_geoms': len(geoms),
        'triangles': tris,
        'vertices': verts,
        'bounds': [[round(v,3) for v in row] for row in b] if b is not None else None,
        'extents': [round(v,3) for v in ext] if ext else None,
        'materials': sorted(material_names),
        'textures': textures,
    }

if __name__ == '__main__':
    out = []
    for p in sys.argv[1:]:
        try:
            out.append(inspect(p))
        except Exception as e:
            out.append({'file': os.path.basename(p), 'error': str(e)})
    print(json.dumps(out, ensure_ascii=False, indent=1))
