"""Merge Kenney Protagonists bodies + separate animation GLBs into one skinned NPC
per character, with a skin texture applied and a metric scale wrapper.

Output: assets/approved/characters/char.*.glb
"""
import os, sys, json, copy, struct
import numpy as np
from pygltflib import (GLTF2, BufferView, Accessor, Animation, AnimationChannel,
                       AnimationChannelTarget, AnimationSampler, Image, Texture, Sampler,
                       TextureInfo, PbrMetallicRoughness, Node)

PROJ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
C = os.path.join(PROJ, "assets", "incoming", "kenney", "kenney_animated-characters-protagonists")
BODY_DIR = os.path.join(C, "Models", "GLB format")
ANIM_DIR = os.path.join(C, "Animations", "GLB format")
SKIN_DIR = os.path.join(C, "Skins")
OUT = os.path.join(PROJ, "assets", "approved", "characters")
os.makedirs(OUT, exist_ok=True)

CLIPS = ["idle", "walk", "run", "jump", "attack", "kick", "punch", "shoot", "crouch", "death"]


def read_bin(g):
    return g.binary_blob()


def append_buffer(body, blob, data):
    while len(blob) % 4:
        blob += b"\x00"
    off = len(blob)
    blob += data
    return blob, off


def main():
    recs = []
    specs = [
        ("char.student-01", "学生 Student", "character-small", "skater-masculine", 1.62),
        ("char.teacher-01", "教师 Teacher", "character-medium", "adventurer", 1.72),
        ("char.scientist-01", "科学家 Scientist", "character-medium", "cyborg-feminine", 1.70),
        ("char.researcher-01", "研究员 Researcher", "character-feminine", "skater-feminine", 1.68),
        ("char.shopkeeper-01", "店主 Shopkeeper", "character-large", "criminal-masculine", 1.80),
        ("char.npc-01", "通用NPC Generic NPC", "character-large", "skater-masculine", 1.76),
    ]
    for slug, name, body_file, skin_file, height in specs:
        g = GLTF2().load(os.path.join(BODY_DIR, body_file + ".glb"))
        blob = read_bin(g)
        if blob is None:
            blob = b""
        body_names = [n.name for n in g.nodes]

        # --- skin texture -------------------------------------------------
        png = open(os.path.join(SKIN_DIR, skin_file + ".png"), "rb").read()
        blob, off = append_buffer(blob, blob, png)
        g.bufferViews.append(BufferView(buffer=0, byteOffset=off, byteLength=len(png), target=None))
        g.images.append(Image(bufferView=len(g.bufferViews) - 1, mimeType="image/png", name=skin_file))
        g.samplers.append(Sampler(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497))
        g.textures.append(Texture(sampler=len(g.samplers) - 1, source=len(g.images) - 1))
        g.materials[0].pbrMetallicRoughness = PbrMetallicRoughness(
            baseColorTexture=TextureInfo(index=len(g.textures) - 1), metallicFactor=0.0, roughnessFactor=0.95)
        g.materials[0].doubleSided = False

        # neutralise the built-in vertex tint so the skin texture reads true
        prim = g.meshes[0].primitives[0]
        cidx = prim.attributes.COLOR_0
        if cidx is not None:
            acc = g.accessors[cidx]
            bv = g.bufferViews[acc.bufferView]
            n = acc.count * 4
            start = bv.byteOffset + (acc.byteOffset or 0)
            blob = bytearray(blob)
            blob[start:start + n] = b"\xff" * n
            blob = bytes(blob)

        # --- animations ---------------------------------------------------
        for clip in CLIPS:
            ap = os.path.join(ANIM_DIR, clip + ".glb")
            if not os.path.exists(ap):
                continue
            a = GLTF2().load(ap)
            abin = read_bin(a)
            anim = None
            for an in a.animations:
                if (an.name or "").lower().startswith("0."):
                    continue
                anim = an
                break
            if anim is None:
                continue
            acc_map = {}
            samplers = []
            for s in anim.samplers:
                pair = []
                for acc_i in (s.input, s.output):
                    if acc_i in acc_map:
                        pair.append(acc_map[acc_i])
                        continue
                    acc = a.accessors[acc_i]
                    bv = a.bufferViews[acc.bufferView]
                    start = bv.byteOffset + (acc.byteOffset or 0)
                    chunk = abin[start:start + bv.byteLength]
                    blob, off = append_buffer(blob, blob, chunk)
                    g.bufferViews.append(BufferView(buffer=0, byteOffset=off, byteLength=bv.byteLength, target=None))
                    na = copy.deepcopy(acc)
                    na.bufferView = len(g.bufferViews) - 1
                    na.byteOffset = 0
                    g.accessors.append(na)
                    acc_map[acc_i] = len(g.accessors) - 1
                    pair.append(acc_map[acc_i])
                samplers.append(AnimationSampler(input=pair[0], output=pair[1], interpolation=s.interpolation))
            channels = []
            for c in anim.channels:
                tgt_name = a.nodes[c.target.node].name
                if tgt_name not in body_names:
                    continue
                channels.append(AnimationChannel(
                    sampler=c.sampler,
                    target=AnimationChannelTarget(node=body_names.index(tgt_name), path=c.target.path)))
            if not channels:
                continue
            g.animations.append(Animation(name=clip, samplers=samplers, channels=channels))

        # --- metric scale wrapper ----------------------------------------
        pos = g.accessors[prim.attributes.POSITION]
        src_h = pos.max[1] - pos.min[1]
        s = height / src_h
        root_nodes = list(g.scenes[0].nodes)
        wrap = Node(name="metric_root", children=root_nodes, scale=[s, s, s],
                    translation=[0.0, -pos.min[1] * s, 0.0])
        g.nodes.append(wrap)
        g.scenes[0].nodes = [len(g.nodes) - 1]

        g.buffers[0].byteLength = len(blob)
        g.set_binary_blob(blob)
        path = os.path.join(OUT, slug + ".glb")
        g.save(path)
        rec = dict(slug=slug, name=name, body=body_file, skin=skin_file,
                   height=round(height, 2), scale=round(s, 4),
                   animations=[a.name for a in g.animations],
                   bytes=os.path.getsize(path))
        print(f'{slug:20s} h={height} s={s:.3f} anims={len(g.animations)} {rec["bytes"]//1024}KB')
        recs.append(rec)
    json.dump(recs, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "chars-report.json"), "w",
                         encoding="utf-8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
