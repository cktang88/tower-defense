"""Clouds as lit volumes, marched in numpy: heaps on a ceiling, each point asks how much cloud lies between it and the sun.
The way they are shaped (big heaps carved by finer noise) and lit (light that is scattered forwards and once more inside)
follows the solid clouds of VFX Forge by Kevin Ngo (MIT, https://github.com/kevintngo/vfx-forge), written anew for our own sky.

MIT License

Copyright (c) 2026 Kevin Ngo

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
"""
import math
import numpy as np
from noise import ss


def tile(n=96, seed=1, cells=(4, 8, 16, 32), gain=.55):
    """a cube of cloudy noise that repeats: gradient noise in several sizes, folded into billows"""
    r = np.random.default_rng(seed); o = np.zeros((n, n, n), np.float32); a = 1.0; t = 0
    for c in cells:
        g = r.normal(size=(c, c, c, 3)); g /= np.linalg.norm(g, axis=-1, keepdims=True); p = np.arange(n) / n * c; i = np.floor(p).astype(int); f = p - i; u = f * f * f * (f * (f * 6 - 15) + 10); s = np.zeros((n, n, n), np.float32)
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1):
                    G = g[(i + dx) % c][:, (i + dy) % c][:, :, (i + dz) % c]; d = G[..., 0] * (f - dx)[:, None, None] + G[..., 1] * (f - dy)[None, :, None] + G[..., 2] * (f - dz)[None, None, :]
                    s += (d * (u if dx else 1 - u)[:, None, None] * (u if dy else 1 - u)[None, :, None] * (u if dz else 1 - u)[None, None, :]).astype(np.float32)
        o += a * (1 - np.abs(s) * 2.6); t += a; a *= gain
    o /= t; lo, hi = np.percentile(o, (1, 99)); return np.clip((o - lo) / (hi - lo), 0, 1).astype(np.float32)


def look(T, x, y, z):
    n = T.shape[0]; X, Y, Z = np.floor(x).astype(np.int32), np.floor(y).astype(np.int32), np.floor(z).astype(np.int32); f, g, h = (x - X).astype(np.float32), (y - Y).astype(np.float32), (z - Z).astype(np.float32); o = 0
    a, b, c, A, B, C = X % n, Y % n, Z % n, (X + 1) % n, (Y + 1) % n, (Z + 1) % n
    return ((T[a, b, c] * (1 - f) + T[A, b, c] * f) * (1 - g) + (T[a, B, c] * (1 - f) + T[A, B, c] * f) * g) * (1 - h) + ((T[a, b, C] * (1 - f) + T[A, b, C] * f) * (1 - g) + (T[a, B, C] * (1 - f) + T[A, B, C] * f) * g) * h


def march(DX, DY, DZ, sun, base=1.2, top=2.6, cover=.5, seed=1, steps=44, far=34.0, size=1.0, k=9.0, fine=1.0):
    """directions (arrays), `sun` a unit vector; kilometres. -> (light 0..~3, cover 0..1, mean distance)"""
    shp = DX.shape; dx, dy, dz = (np.asarray(a, np.float32).ravel() for a in (DX, DY, DZ)); L, A, D = (np.zeros(dx.size, np.float32) for _ in range(3)); go = np.where(dz > .012)[0]; T = tile(96, seed); r = np.random.default_rng(seed); W = 96 / (11.0 * size); W2 = 96 / (2.6 * size)
    def dens(x, y, z, small=True):
        h = np.clip((z - base) / (top - base), 0, 1); big = look(T, x * W, y * W, z * W * 1.2 + 7); m = look(T, x * W * .31 + 30, y * W * .31, np.full_like(x, 11.0)); d = big * .62 + m * .55 - (1.02 - cover * .62) - .34 * h ** 1.4 - .30 * (1 - ss(0, .14, h))
        if small: d = d - (1 - look(T, x * W2, y * W2, z * W2 * 1.3)) * .17 * fine
        return np.clip(d * 3.2, 0, 1)
    for q in np.array_split(go, max(1, len(go) // 120000)):
        a, b, c = dx[q], dy[q], dz[q]; t0, t1 = base / c, np.minimum(top / c, far); ok = t0 < far; q, a, b, c, t0, t1 = (v[ok] for v in (q, a, b, c, t0, t1)); st = np.maximum(t1 - t0, 0) / steps; tr = np.ones(len(q), np.float32); li = np.zeros(len(q), np.float32); dd = np.zeros(len(q), np.float32); j = r.random(len(q)).astype(np.float32)
        cosv = a * sun[0] + b * sun[1] + c * sun[2]; ph = .5 * (1 - .72**2) / (1 + .72**2 - 1.44 * cosv) ** 1.5 + .35
        for i in range(steps):
            t = t0 + st * (i + j); x, y, z = a * t, b * t, c * t; d = dens(x, y, z); live = np.where((d > .004) & (tr > .02))[0]
            if len(live) == 0: continue
            X, Y, Z, dl = x[live], y[live], z[live], 0
            for s in (.07, .2, .45, .95): dl = dl + dens(X + sun[0] * s, Y + sun[1] * s, Z + sun[2] * s, s < .3) * s
            al = 1 - np.exp(-d[live] * st[live] * k); lit = np.exp(-dl * k * .62) * ph[live] + np.exp(-dl * k * .14) * .26; lit *= (1 - .55 * np.exp(-d[live] * 5)); w = tr[live] * al; li[live] += w * lit; dd[live] += w * t[live]; tr[live] *= 1 - al
        L[q], A[q], D[q] = li, 1 - tr, dd / np.maximum(1 - tr, 1e-3)
    return L.reshape(shp), A.reshape(shp), D.reshape(shp)


if __name__ == '__main__':
    import sys, time
    from PIL import Image
    from paint import View, lin, tone
    W, H = 640, 360; V = View(W, H, 42, .16 * 9 / 16); X, Y, Z = V.rays(); s = np.array([.10, 1, .10]); s /= np.linalg.norm(s); t = time.time(); L, A, D = march(X, Y, Z, s, seed=int(sys.argv[2]), cover=float(sys.argv[3])); print(time.time() - t)
    g = np.exp(-np.hypot(X - .1, Z - .1) * 3)[..., None]; sky = lin('#24404c') * (1 - g) + lin('#e08a4a') * g; c = L[..., None] * lin('#ffb070') * (g * 1.6 + .35) + lin('#1c2c34') * .6; f = np.exp(-D / 16)[..., None]; c = c * f + sky * (1 - f); Image.fromarray((tone(sky * (1 - A[..., None]) + c * A[..., None], 1.6) * 255).astype('uint8')).save(sys.argv[1])
