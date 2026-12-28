#!/usr/bin/env python3
"""Parse GLB containers directly: geometry, materials, embedded textures, hashes."""
import sys, os, json, struct, hashlib

def png_size(b):
    if b[:8] == b'\x89PNG\r\n\x1a\n':
        w, h = struct.unpack('>II', b[16:24]); return w, h
    return None

def jpg_size(b):
    if b[:2] != b'\xff\xd8': return None
    i = 2
    while i + 9 < len(b):
        if b[i] != 0xFF: i += 1; continue
        m = b[i+1]
        if m in (0xC0,0xC1,0xC2,0xC3,0xC5,0xC6,0xC7,0xC9,0xCA,0xCB,0xCD,0xCE,0xCF):
            h, w = struct.unpack('>HH', b[i+5:i+9]); return w, h
        if m in (0xD8,0xD9) or 0xD0 <= m <= 0xD7: i += 2; continue
        ln = struct.unpack('>H', b[i+2:i+4])[0]; i += 2 + ln
    return None

def report(path):
    data = open(path,'rb').read()
    magic, ver, total = struct.unpack('<4sII', data[:12])
    off = 12; js = None; binchunk = b''
    while off < len(data):
        ln, typ = struct.unpack('<II', data[off:off+8]); chunk = data[off+8:off+8+ln]
        if typ == 0x4E4F534A: js = json.loads(chunk.decode('utf-8'))
        elif typ == 0x004E4942: binchunk = chunk
        off += 8 + ln
    imgs = js.get('images', []); bvs = js.get('bufferViews', [])
    textures = []
    for im in imgs:
        rec = {'mimeType': im.get('mimeType'), 'name': im.get('name')}
        if 'uri' in im:
            rec['uri'] = im['uri']; rec['embedded'] = False; rec['bytes'] = None
        else:
            bi = im.get('bufferView'); bv = bvs[bi] if bi is not None else None
            if bv:
                start = bv.get('byteOffset',0); blob = binchunk[start:start+bv['byteLength']]
                rec['bytes'] = len(blob)
                sz = png_size(blob) if (im.get('mimeType')=='image/png' or blob[:8]==b'\x89PNG\r\n\x1a\n') else jpg_size(blob)
                rec['size'] = list(sz) if sz else None
            rec['embedded'] = True
        textures.append(rec)
    mats = []
    for m in js.get('materials', []):
        pbr = m.get('pbrMetallicRoughness', {})
        mats.append({
            'name': m.get('name'),
            'baseColorFactor': pbr.get('baseColorFactor'),
            'baseColorTexture': pbr.get('baseColorTexture', {}).get('index'),
            'metallicFactor': pbr.get('metallicFactor'),
            'roughnessFactor': pbr.get('roughnessFactor'),
            'alphaMode': m.get('alphaMode','OPAQUE'),
            'doubleSided': m.get('doubleSided', False),
            'alphaCutoff': m.get('alphaCutoff')
        })
    tris = 0; prims = 0; verts = 0
    for mesh in js.get('meshes', []):
        for p in mesh.get('primitives', []):
            prims += 1
            if 'POSITION' in p.get('attributes', {}):
                verts += js['accessors'][p['attributes']['POSITION']]['count']
            if 'indices' in p:
                acc = js['accessors'][p['indices']]; tris += acc['count']//3
            elif 'POSITION' in p.get('attributes', {}):
                tris += js['accessors'][p['attributes']['POSITION']]['count']//3
    return {
        'file': os.path.basename(path), 'magic': magic.decode('ascii','replace'), 'version': ver,
        'declaredLength': total, 'actualLength': len(data), 'sha256': hashlib.sha256(data).hexdigest(),
        'bytes': len(data), 'triangles': tris, 'meshes': len(js.get('meshes', [])), 'primitives': prims, 'vertices': verts,
        'nodes': len(js.get('nodes', [])), 'materialsCount': len(mats), 'materials': mats,
        'texturesCount': len(js.get('textures', [])), 'images': textures,
        'externalImageURIs': sum(1 for i in imgs if 'uri' in i),
        'extensionsUsed': js.get('extensionsUsed', []),
    }

if __name__ == '__main__':
    print(json.dumps([report(p) for p in sys.argv[1:]], ensure_ascii=False, indent=1))
