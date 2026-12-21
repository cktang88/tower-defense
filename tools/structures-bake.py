#!/usr/bin/env python3
"""Bake each structure kit glb's atlas colour into COLOR_0 (linear) and drop the textures.

The KayKit packs colour by UV into a flat palette atlas, so per-vertex colour loses nothing. Baked
files load without image decoding (no canvas readback in the game, and they load in plain Node for
tools/lightrender). Run by tools/structures-kit.mjs after optimize; idempotent.
  python3 -I tools/structures-bake.py public/assets/models/structures/*.glb
"""
import io, json, struct, sys
from PIL import Image

COMP = {5126: ('f', 4), 5123: ('H', 2), 5121: ('B', 1), 5125: ('I', 4)}
NCOMP = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}

def srgb2lin(c):
    c /= 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def read_acc(j, binb, ai):
    a = j['accessors'][ai]; bv = j['bufferViews'][a['bufferView']]
    fmt, size = COMP[a['componentType']]; n = NCOMP[a['type']]
    stride = bv.get('byteStride', size * n); off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    out = []
    for i in range(a['count']):
        v = struct.unpack_from('<' + fmt * n, binb, off + i * stride)
        if a.get('normalized'):
            m = {5123: 65535.0, 5121: 255.0}[a['componentType']]; v = tuple(x / m for x in v)
        out.append(v)
    return out

def bake(path):
    b = open(path, 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + jl])
    o = 20 + jl
    binb = b[o + 8:o + 8 + struct.unpack('<I', b[o:o + 4])[0]] if o < len(b) else b''
    if not j.get('images'):
        return False
    imgs = {}
    def atlas(ti):
        t = j['textures'][ti]
        src = t.get('source', t.get('extensions', {}).get('EXT_texture_webp', {}).get('source'))
        if src not in imgs:
            im = j['images'][src]; bv = j['bufferViews'][im['bufferView']]
            data = binb[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
            imgs[src] = Image.open(io.BytesIO(data)).convert('RGB')
        return imgs[src]
    new_cols = []  # (prim, floats)
    for mesh in j['meshes']:
        for p in mesh['primitives']:
            mat = j['materials'][p['material']] if 'material' in p else {}
            pbr = mat.get('pbrMetallicRoughness', {})
            f = pbr.get('baseColorFactor', [1, 1, 1, 1])
            n = j['accessors'][p['attributes']['POSITION']]['count']
            cols = [(1.0, 1.0, 1.0)] * n
            if 'baseColorTexture' in pbr and 'TEXCOORD_0' in p['attributes']:
                im = atlas(pbr['baseColorTexture']['index']); W, H = im.size; px = im.load()
                uvs = read_acc(j, binb, p['attributes']['TEXCOORD_0'])
                cols = []
                for u, v in uvs:
                    x = min(W - 1, max(0, int((u - (u // 1)) * W))); y = min(H - 1, max(0, int((v - (v // 1)) * H)))
                    r, g, bb = px[x, y]; cols.append((srgb2lin(r), srgb2lin(g), srgb2lin(bb)))
            if 'COLOR_0' in p['attributes']:
                old = read_acc(j, binb, p['attributes']['COLOR_0'])
                cols = [(c[0] * q[0], c[1] * q[1], c[2] * q[2]) for c, q in zip(cols, old)]
            cols = [(c[0] * f[0], c[1] * f[1], c[2] * f[2]) for c in cols]
            new_cols.append((p, cols))
    for m in j['materials']:
        pbr = m.setdefault('pbrMetallicRoughness', {})
        pbr.pop('baseColorTexture', None); pbr.pop('baseColorFactor', None)
    image_views = {im['bufferView'] for im in j['images'] if 'bufferView' in im}
    for k in ('images', 'textures', 'samplers'):
        j.pop(k, None)
    for k in ('extensionsUsed', 'extensionsRequired'):
        if k in j:
            j[k] = [e for e in j[k] if e != 'EXT_texture_webp']
            if not j[k]: j.pop(k)
    # rebuild the binary buffer without the image views, then append the colours
    out = bytearray(); remap = {}; views = []
    for i, bv in enumerate(j['bufferViews']):
        if i in image_views: continue
        data = binb[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
        while len(out) % 4: out.append(0)
        nb = dict(bv); nb['byteOffset'] = len(out); out += data
        remap[i] = len(views); views.append(nb)
    for a in j['accessors']:
        if 'bufferView' in a: a['bufferView'] = remap[a['bufferView']]
    for p, cols in new_cols:
        while len(out) % 4: out.append(0)
        start = len(out)
        for c in cols: out += struct.pack('<3f', *c)
        views.append({'buffer': 0, 'byteOffset': start, 'byteLength': len(out) - start, 'target': 34962})
        j['accessors'].append({'bufferView': len(views) - 1, 'componentType': 5126, 'count': len(cols), 'type': 'VEC3',
                               'min': [min(c[k] for c in cols) for k in range(3)], 'max': [max(c[k] for c in cols) for k in range(3)]})
        p['attributes']['COLOR_0'] = len(j['accessors']) - 1
        p['attributes'].pop('TEXCOORD_0', None)
    j['bufferViews'] = views
    while len(out) % 4: out.append(0)
    j['buffers'] = [{'byteLength': len(out)}]
    js = json.dumps(j, separators=(',', ':')).encode()
    while len(js) % 4: js += b' '
    total = 12 + 8 + len(js) + 8 + len(out)
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<4sII', b'glTF', 2, total))
        fh.write(struct.pack('<I4s', len(js), b'JSON')); fh.write(js)
        fh.write(struct.pack('<I4s', len(out), b'BIN\x00')); fh.write(out)
    return True

def keep_anims(path, keep):
    """Drop every animation clip not named in `keep` (run gltf-transform prune afterwards to free the data)."""
    b = open(path, 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + jl]); rest = b[20 + jl:]
    j['animations'] = [a for a in j.get('animations', []) if a.get('name') in keep]
    js = json.dumps(j, separators=(',', ':')).encode()
    while len(js) % 4: js += b' '
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(js) + len(rest)))
        fh.write(struct.pack('<I4s', len(js), b'JSON')); fh.write(js); fh.write(rest)

if __name__ == '__main__':
    args = sys.argv[1:]
    if args and args[0] == '--keep-anims':
        keep = set(args[1].split(','))
        for p in args[2:]: keep_anims(p, keep)
        sys.exit(0)
    n = sum(bake(p) for p in args)
    print(f'[bake] {n} of {len(args)} files baked to vertex colour')
