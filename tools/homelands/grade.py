"""Paints a baked homeland (see bake.mts): sky, smoke, flames, haze, glow and tone over the HDR layers.

  python3 tools/homelands/grade.py <raw-dir>/<id> <out-dir> [--preview preview.png] [--no-layers]

Writes <id>-bg.webp (opaque), <id>-mid.webp and <id>-fg.webp (alpha), and <id>.webp (small flat thumbnail).
"""
import json, sys, os
import numpy as np
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
preview = sys.argv[sys.argv.index('--preview') + 1] if '--preview' in sys.argv else None
M = json.load(open(os.path.join(src, 'meta.json')))
W, H, L = M['W'], M['H'], M['look']
K = H / 1035
rng = np.random.default_rng(sum(map(ord, M['id'])))
YY, XX = np.mgrid[0:H, 0:W].astype(np.float32)


def lin(h):
    v = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def blur(a, r):
    """three box passes: close to a gaussian of sigma r"""
    r = max(1, int(round(r)))
    x = a[..., None] if a.ndim == 2 else a
    for ax in (0, 1):
        n = x.shape[ax]
        q = min(r, n - 1)
        for _ in range(3):
            pad = [(0, 0)] * 3
            pad[ax] = (q + 1, q)
            c = np.cumsum(np.pad(x, pad, mode='edge'), axis=ax, dtype=np.float64)
            x = ((np.take(c, range(2 * q + 1, n + 2 * q + 1), ax) - np.take(c, range(0, n), ax)) / (2 * q + 1)).astype(np.float32)
    return x[..., 0] if a.ndim == 2 else x


def fbm(cx, cy, oct=5, seed=0):
    r = np.random.default_rng(seed)
    s, a, t = np.zeros((H, W), np.float32), 0.5, 0
    for o in range(oct):
        g = r.random((max(2, int(cy * 2 ** o) + 1), max(2, int(cx * 2 ** o) + 1))).astype(np.float32)
        s += a * np.asarray(Image.fromarray(g).resize((W, H), Image.BICUBIC))
        t += a
        a *= 0.52
    return s / t


def load(n):
    c = np.fromfile(os.path.join(src, n + '.c.f16'), np.float16).reshape(H, W, 4).astype(np.float32)
    d = np.fromfile(os.path.join(src, n + '.d.f16'), np.float16).reshape(H, W, 4).astype(np.float32)
    a = np.clip(d[..., 1], 0, 1)
    rgb = np.clip(np.nan_to_num(c[..., :3], posinf=60), 0, 60)
    z = np.where(a > 0.01, d[..., 0] / np.maximum(a, 0.01), 5000)
    return rgb, a, z


def sky():
    hz = float(M['horizon'])
    top, mid, low = (lin(c) for c in L['sky'])
    t = np.clip(YY / max(1, hz), 0, 1)[..., None]
    c = np.where(t < 0.6, top + (mid - top) * sm(0, 0.6, t), mid + (low - mid) * sm(0.6, 1.0, t))
    if L.get('stars'):
        n = int(1200 * W / 1840)
        ys, xs = rng.integers(0, max(1, int(hz * 0.8)), n), rng.integers(0, W, n)
        s = np.zeros((H, W), np.float32)
        s[ys, xs] = rng.random(n) ** 5 * 9
        c = c + ((s + blur(s, 1) * 2.5) * (1 - t[..., 0]) * L['stars'])[..., None] * lin('#dfe8ff')
    if L.get('aurora'):
        n = fbm(5, 1.2, 4, 3)
        for k, (yo, w) in enumerate(((0.36, 0.17), (0.56, 0.12))):
            line = hz * (yo + 0.24 * (n - 0.5) + 0.05 * np.sin(XX / W * 7 + k * 2))
            up = (line - YY) / (hz * w)
            band = np.where(up > 0, np.exp(-up * 0.9), np.exp(up * 7)) * (0.55 + 0.45 * blur(sm(0.3, 0.7, fbm(26, 1.05, 3, 9 + k)), 8 * K))
            c = c + band[..., None] * lin(L['aurora']) * (0.62 - 0.22 * k) * sm(0.32, 0.6, fbm(4, 1, 3, 21 + k))[..., None]
    if L.get('sun'):
        sx, sy, sc, sr = L['sun']
        x, y, r = W * (0.5 + sx * 0.5), hz * (1 - sy * 1.9), sr * H
        d = np.hypot(XX - x, YY - y)
        c = c + lin(sc) * (sm(r + 1.2, r - 1.2, d) * 3.4 * (0.82 + 0.3 * fbm(60, 34, 4, 5)) + 0.5 * np.exp(-d / (r * 2.4)) + 0.14 * np.exp(-d / (r * 9)))[..., None]
    shade, lit, cover = L['clouds']
    if cover:
        # clouds flatten towards the horizon; their undersides catch the ground light
        p = np.clip(YY / hz, 0, 1)
        n = fbm(4.5, 5, 6, 2) * (1 - p) + fbm(3.2, 15, 6, 4) * p
        n = n + 0.1 * (fbm(28, 40, 3, 8) - 0.5)
        th = 0.68 - cover * 0.36
        a = sm(th, th + 0.14, n)
        edge = sm(0.0, 0.05, n - np.roll(n, -int(12 * K), 0)) * (0.45 + 0.9 * p)
        cl = lin(shade) * (0.7 + 0.8 * p)[..., None] + (lin(lit) - lin(shade)) * np.clip(edge + p ** 3 * 0.45, 0, 1.2)[..., None]
        c = c * (1 - 0.92 * a)[..., None] + cl * (0.92 * a)[..., None]
    return c.astype(np.float32)


def plume(s, seed):
    """a rising, leaning column of smoke: alpha and self-lit shade"""
    x0, y0, p = s['x'], s['y'], s['ppm']
    h = max(4, s['h'] * p)
    v = (y0 - YY) / h
    n1, n2 = fbm(18, 11, 5, seed), fbm(44, 26, 4, seed + 1)
    lean = s['lean'] * p * (np.clip(v, 0, 2) ** 1.6)
    r = s['r'] * p * (1 + 4.4 * np.clip(v, 0, 1.5) ** 0.8)
    x = (XX - x0 - lean) / np.maximum(r, 1) + (n1 - 0.5) * 3.2 * np.clip(v * 3, 0, 1)
    body = sm(1.15, 0.15, np.abs(x) + (n2 - 0.5) * 1.5) * sm(-0.02, 0.05, v) * sm(1.15, 0.45, v)
    return np.clip(body * s['density'] * (0.55 + 0.9 * n2), 0, 0.96), np.exp(-np.clip(v, 0, 3) * 6), np.clip(0.55 + 1.4 * (n2 - 0.4) - 0.25 * x, 0.3, 1.5)


def flame(g, seed):
    h = g['flame'] * g['ppm']
    n = fbm(W / max(6, h * 0.42), H / max(6, h * 0.55), 3, seed)
    v = (g['y'] - YY) / h
    x = (XX - g['x']) / (h * 0.36) + (n - 0.5) * 2.4 * np.clip(v, 0, 1)
    f = np.clip(1 - np.abs(x) / np.maximum(0.02, 1.05 - np.clip(v, 0, 1) ** 0.8), 0, 1) * sm(-0.1, 0.08, v) * sm(1.25, 0.5, v + (n - 0.5) * 0.7)
    return f, f[..., None] * lin('#ff5a14') * 5 + (f ** 2.2)[..., None] * lin('#ffc050') * 9


names = ['bg', 'mid', 'fg']
layers = [list(load(n)) for n in names]
# a slice can shade to pure black at its far edge; the next slice overlaps it there and has the colour
for i in (1, 2):
    rgb, a, z = layers[i]
    dead = ((rgb.sum(-1) < 4e-3) & (a > 0) & (z > M['cuts'][2 - i] * 0.86)).astype(np.float32)
    if dead.any():
        keep = 1 - (blur(dead, 1.5 * K) > 0.02) * (layers[i - 1][1] > 0.99)
        layers[i][:2] = [rgb * keep[..., None], a * keep]
zr = [M['cuts'][1], M['cuts'][0], 0]
fogc = lin(L['fog'])
hz = float(M['horizon'])


def slot(d):
    return 0 if d >= zr[0] else 1 if d >= zr[1] else 2


for i, (rgb, a, z) in enumerate(layers):
    # contact shading from depth: creases and feet sink, silhouettes lift off what is behind them
    lz = np.log(np.clip(z, 0.5, 5000)) * (a > 0.5)
    w = (a > 0.5).astype(np.float32)
    for r, k in ((4 * K, 1.5), (14 * K, 0.8)):
        m = blur(lz, r) / np.maximum(blur(w, r), 0.05)
        rgb *= (1 - np.clip((lz - m) * k * 3, 0, 0.42) * w)[..., None]
    f = np.clip((z - L['fogNear']) / (L['fogFar'] - L['fogNear']), 0, 1) ** 0.7 * L['fogMax']
    bank = np.exp(-((YY - hz) / (0.13 * H)) ** 2) * L['low'] * sm(L['fogNear'] * 0.8, L['fogNear'] * 2.4, z) * (0.4 + 1.1 * fbm(5, 14, 4, 40))
    f = np.clip(f + bank * (1 - f), 0, 0.97)[..., None]
    layers[i][0] = rgb * (1 - f) + fogc * f * a[..., None]

rgb, a, z = layers[0]
layers[0] = [rgb + sky() * (1 - a)[..., None], np.ones_like(a), z]

if L.get('shaft'):  # daylight down the old cistern
    p, q, r, c = L['shaft']
    v = np.clip((YY - p['y']) / (q['y'] - p['y']), 0, 1.0)
    cx = p['x'] + (q['x'] - p['x']) * v
    wd = r * (p['ppm'] + (q['ppm'] - p['ppm']) * v) * (0.72 + 0.4 * v)
    s = sm(1.15, 0.1, np.abs(XX - cx) / wd) * (0.35 + 0.65 * fbm(70, 1.05, 3, 6)) * sm(q['y'] + 30 * K, q['y'] - 40 * K, YY)
    layers[0][0] = layers[0][0] + (s * 0.42)[..., None] * lin(c)

for k, s in sorted(enumerate(M['smoke']), key=lambda e: -e[1]['d']):
    i = slot(s['d'])
    rgb, a, z = layers[i]
    al, warm, sh = plume(s, 100 + k * 7)
    al = al * np.where(a > 0.5, sm(s['d'] - 0.5, s['d'] + 1.5, z), 1)
    c = lin(s['color']) * sh[..., None]
    if s.get('lit'):
        c = c + lin(s['lit']) * (warm * 0.9 + 0.05)[..., None]
    layers[i][0] = rgb * (1 - al)[..., None] + c * al[..., None]
    layers[i][1] = a + (1 - a) * al

for k, g in enumerate(M['glows']):
    if g.get('flame'):
        i = slot(g['d'])
        rgb, a, z = layers[i]
        f, c = flame(g, 300 + k)
        vis = np.where(a > 0.5, sm(g['d'] - 1.8, g['d'] - 0.6, z), 1)
        layers[i][0] = rgb + c * vis[..., None]
        layers[i][1] = np.clip(a + (1 - a) * np.clip(f * 1.6, 0, 1) * vis, 0, 1)

full = layers[0][0].copy()
zfull = layers[0][2].copy()
for rgb, a, z in layers[1:]:
    full = full * (1 - a)[..., None] + rgb
    zfull = np.where(a > 0.5, z, zfull)
bright = np.clip(full - 1.0, 0, 7)
bloom = blur(bright, 3 * K) * 0.2 + blur(bright, 11 * K) * 0.16 + blur(bright, 38 * K) * 0.14 + blur(bright, 110 * K) * 0.1
for g in M['glows']:
    r = g['r'] * g['ppm']
    d2 = ((XX - g['x']) ** 2 + (YY - g['y']) ** 2) / (r * r)
    vis = 0.35 + 0.65 * sm(g['d'] - 3, g['d'] - 0.5, zfull)
    bloom += (np.exp(-d2 * 2.2) * vis * g['k'] * 0.34)[..., None] * lin(g['color'])


def tone(c):
    c = c * L['exposure'] * 0.72
    c = np.clip((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0, 1)
    c = np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)
    l = (c @ np.array([0.2126, 0.7152, 0.0722], np.float32))[..., None]
    c = l + (c - l) * L['sat']
    sh = np.array([int(L['tint'][0][i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255
    li = np.array([int(L['tint'][1][i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255
    c = c + sh * (1 - l) ** 3 * 0.55
    return np.clip(c * (1 + (li / li.mean() - 1) * l * 0.7), 0, 1)


def paint(c, r):
    """Kuwahara: flat strokes with crisp edges, so the picture reads as a painting instead of a render"""
    l = c @ np.array([0.3, 0.59, 0.11], np.float32)
    stack = np.dstack([c, l, l * l])
    n = r + 1
    s = np.pad(np.cumsum(np.cumsum(np.pad(stack, ((r, r), (r, r), (0, 0)), mode='edge'), 0, dtype=np.float64), 1), ((1, 0), (1, 0), (0, 0)))
    best, bv = None, None
    for oy in (0, r):
        for ox in (0, r):
            q = (s[oy + n:oy + n + H, ox + n:ox + n + W] - s[oy:oy + H, ox + n:ox + n + W] - s[oy + n:oy + n + H, ox:ox + W] + s[oy:oy + H, ox:ox + W]) / (n * n)
            v = q[..., 4] - q[..., 3] ** 2
            if best is None:
                best, bv = q[..., :3], v
            else:
                m = v < bv
                best = np.where(m[..., None], q[..., :3], best)
                bv = np.where(m, v, bv)
    return best.astype(np.float32)


os.makedirs(out, exist_ok=True)
flat = None
for i, (rgb, a, z) in enumerate(layers):
    un = rgb / np.maximum(a, 0.02)[..., None]
    # bleed colour outwards so soft edges never pick up black
    if i:
        w = blur(a, 5 * K)
        un = np.where((a > 0.02)[..., None], un, blur(rgb, 5 * K) / np.maximum(w, 1e-3)[..., None])
    c = tone(np.clip(un, 0, 60) + bloom)
    c = c * 0.45 + paint(c, max(1, int(round(2 * K)))) * 0.55
    c = np.clip(c + (c - blur(c, 1.6 * K)) * 0.35, 0, 1)
    flat = c if flat is None else flat * (1 - a)[..., None] + c * a[..., None]
    if '--no-layers' not in sys.argv:
        im = Image.fromarray((np.dstack([c, a]) * 255 + 0.5).astype(np.uint8), 'RGBA')
        (im if i else im.convert('RGB')).save(os.path.join(out, f"{M['id']}-{names[i]}.webp"), quality=80, method=6)
flat = Image.fromarray((flat * 255 + 0.5).astype(np.uint8))
if preview:
    flat.save(preview)
if '--no-layers' not in sys.argv:
    flat.resize((460, round(460 * H / W)), Image.LANCZOS).save(os.path.join(out, f"{M['id']}.webp"), quality=78, method=6)
print(M['id'], 'done')
