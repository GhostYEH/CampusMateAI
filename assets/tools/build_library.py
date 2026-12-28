#!/usr/bin/env python3
import os, sys, json, hashlib, struct, math
sys.path.insert(0, os.path.dirname(__file__))
from style_transform import transform
from PIL import Image
import trimesh

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
spec = json.load(open(os.path.join(ROOT, 'assets/spec/assets.json')))
records = []
for a in spec:
    src = os.path.join(ROOT, a['src'])
    dst = os.path.join(ROOT, a['dst'])
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    transform(src, dst, scale=a['scale'], yaw=a['yaw'], kind=('environment' if a['category'] == 'environment' else 'prop'), double_sided=a['doubleSided'])
    data = open(dst, 'rb').read()
    magic, ver, length = struct.unpack('<III', data[:12])
    clen, ctype = struct.unpack('<II', data[12:20])
    js = json.loads(data[20:20+clen])
    imgs = js.get('images', [])
    external = [i for i in imgs if 'uri' in i]
    tex_sizes = []
    for i in imgs:
        pass
    scene = trimesh.load(dst, force='scene', process=False)
    b = scene.bounds
    ext = (b[1] - b[0]).tolist()
    tris = sum(len(g.faces) for g in scene.geometry.values())
    materials = js.get('materials', [])
    tex_count = len(js.get('textures', []))
    for mat in materials:
        pbr = mat.get('pbrMetallicRoughness', {})
        if 'baseColorTexture' in pbr:
            pass
    records.append({
        'id': a['id'], 'category': a['category'], 'group': a['group'], 'slot': a['slot'],
        'label': a['label'], 'dst': a['dst'], 'src': a['src'],
        'bounds': [[round(v, 3) for v in row] for row in b],
        'extents': [round(v, 3) for v in ext],
        'minY': round(float(b[0][1]), 4), 'centerXZ': [round(float((b[0][0]+b[1][0])/2), 4), round(float((b[0][2]+b[1][2])/2), 4)],
        'triangles': tris, 'materials': len(materials), 'textures': tex_count,
        'externalImageURIs': len(external), 'glbBytes': len(data),
        'sha256': hashlib.sha256(data).hexdigest(), 'magic': data[:4].decode('ascii','ignore'),
    })
    print(f"{a['id']:34} tris={tris:5} ext={[round(v,2) for v in ext]} size={len(data)//1024}KB extURI={len(external)}")
json.dump(records, open(os.path.join(ROOT, 'assets/manifest/models-build.json'), 'w'), ensure_ascii=False, indent=1)
print('total', len(records), 'bytes', sum(r['glbBytes'] for r in records))
