#!/usr/bin/env python3
"""Fire and smoke for the game, simulated offline and packed into flipbooks.

  nice -n 10 python3 tools/fxbake/bake.py sim [scene ...]    simulate (minutes each; kept in $FXBAKE or /tmp/fxbake)
  python3 tools/fxbake/bake.py pack                          all scenes into public/assets/textures/fx and src/render/fx/flips.ts

gas.c is the simulation. Layout of the pictures: src/render/fx/flip.ts. Needs gcc, numpy and Pillow with AVIF."""
import os, subprocess, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', '..')
WORK = os.environ.get('FXBAKE', '/tmp/fxbake')
PAGE, HEAT, MOVE, SHRINK = 2048, 1.6, 0.125, 4
# name: columns, cell in pixels, place on the page, simulation cells across
BOOKS = {
    'blast': dict(cols=6, cell=192, at=(0, 0), grid=96),
    'fire': dict(cols=7, cell=128, at=(1152, 0), grid=64),
    'sheet': dict(cols=4, cell=128, at=(1536, 1152), grid=80),
    'puff': dict(cols=7, cell=128, at=(1152, 640), grid=64),
    'dust': dict(cols=8, cell=192, at=(0, 1152), grid=96),
}

def sim(names):
    os.makedirs(WORK, exist_ok=True); exe = os.path.join(WORK, 'gas')
    subprocess.check_call(['gcc', '-O3', '-march=native', '-ffast-math', '-fopenmp', os.path.join(HERE, 'gas.c'), '-o', exe, '-lm'])
    for n in names:
        b = BOOKS[n]; raw = os.path.join(WORK, n + '.raw')
        subprocess.check_call([exe, n, raw + '.part', str(b['grid']), str(b['cell'])], env={**os.environ, 'OMP_NUM_THREADS': os.environ.get('OMP_NUM_THREADS', '1')})
        os.replace(raw + '.part', raw)

def load(n):
    b = open(os.path.join(WORK, n + '.raw'), 'rb').read(); W, F, P, over = np.frombuffer(b[:16], 'i4'); life, power, view, look, pitch = np.frombuffer(b[16:36], 'f4'); a = np.frombuffer(b[36:], 'f4').reshape(F, W, W, P).copy()
    if over: # a fire that burns on: its end is blended into its start
        for i in range(over): k = (i + 1) / (over + 1); a[i] = a[i] * k + a[F - over + i] * (1 - k)
        a = a[:F - over]
    return a, dict(pitch=float(pitch), loop=bool(over), life=float(life), power=float(power), view=float(view), look=float(look))

def blur(a, r):
    for ax in (0, 1):
        p = np.pad(a, [(r, r) if i == ax else (0, 0) for i in range(a.ndim)], mode='edge'); c = np.cumsum(p, ax); c = np.insert(c, 0, 0, ax)
        a = (np.take(c, range(2 * r + 1, c.shape[ax]), ax) - np.take(c, range(0, c.shape[ax] - 2 * r - 1), ax)) / (2 * r + 1)
    return a

def spread(col, w):
    """colour carried out over the empty part, so that nothing dark bleeds in at the rim"""
    out, have = col * w, w.copy()
    for r in (1, 2, 4, 8, 16, 32):
        c, k = blur(out, r), blur(have, r); miss = have < 0.02
        out = np.where(miss, np.where(k > 1e-5, c / np.maximum(k, 1e-6), out), out); have = np.where(miss & (k > 1e-5), 1.0, have); out = np.where(miss, out, out); 
    return np.where(w > 0.02, col, out)

def window(W):
    e = np.abs((np.arange(W) + 0.5) / W * 2 - 1); r = np.maximum(e[None], e[:, None]); t = np.clip((0.94 - r) / 0.2, 0, 1)
    return (t * t * (3 - 2 * t))[..., None]

def pack():
    A = np.zeros((PAGE, PAGE, 4), 'f4'); B = np.zeros_like(A); M = np.full((PAGE // SHRINK, PAGE // SHRINK, 3), 128 / 255, 'f4'); A[..., :3] = B[..., :3] = 0.5; rows = []
    for n, b in BOOKS.items():
        if not os.path.exists(os.path.join(WORK, n + '.raw')): print('not simulated yet:', n); continue
        a, m = load(n); F, W = a.shape[:2]; w = window(W); T = m['life'] * ((np.arange(F + 1) + 0.5) / F) ** m['power']
        for i in range(F):
            cov = np.clip(a[i, ..., 6:7], 0, 1); L = spread(np.clip(a[i, ..., :6] / np.maximum(cov, 1e-4), 0, 1), (cov > 0.004) * cov)
            x, y = b['at'][0] + i % b['cols'] * W, b['at'][1] + i // b['cols'] * W; s = np.s_[y:y + W, x:x + W]
            A[s] = np.concatenate([L[..., :3], cov * w], -1); B[s] = np.concatenate([L[..., 3:], np.sqrt(np.clip(a[i, ..., 7:8] * w, 0, HEAT) / HEAT)], -1)
            mv = a[i, ..., 8:10] * (T[i + 1] - T[i]) * np.array([1, -1]); q = W // SHRINK
            weight = cov + 1e-3; low = lambda p: p.reshape(q, SHRINK, q, SHRINK, -1).mean((1, 3)); mv = blur(low(mv * weight) / low(weight), 1)
            M[y // SHRINK:y // SHRINK + q, x // SHRINK:x // SHRINK + q, :2] = np.clip(mv / MOVE * 0.5 + 128 / 255, 0, 1); far = np.abs(mv).max()
            if far > MOVE: print(f'{n} {i}: moves {far:.3f}, more than {MOVE}')
        # how far the picture is filled at 8 ages (half its width from the middle, lowest and highest line), with room for the soft rim
        seen = [np.nonzero((a[i, ..., 6] * w[..., 0] > 0.03) | (a[i, ..., 7] * w[..., 0] > 0.03)) for i in range(F)]; fit = []
        for k in range(8):
            ys, xs = [np.concatenate([q[j] for q in seen[max(0, k * F // 8 - 1):(k + 1) * F // 8 + 1]]) for j in (0, 1)]
            hw = max(abs(xs.max() + 1 - W / 2), abs(xs.min() - W / 2)) / W; lo, hi = 1 - (ys.max() + 1) / W, 1 - ys.min() / W; m1 = 0.07 * max(2 * hw, hi - lo) + 0.01
            fit.append([round(float(v), 3) for v in (min(0.5, hw + m1), max(0, lo - m1), min(1, hi + m1))])
        rows.append(f"  {n}: {{ x: {b['at'][0] / PAGE}, y: {b['at'][1] / PAGE}, cell: {W / PAGE}, cols: {b['cols']}, frames: {F}, life: {m['life']:.3g}, power: {m['power']:.3g}, loop: {str(m['loop']).lower()} as boolean, view: {m['view']:.4g}, look: {m['look']:.4g}, ground: {0.5 - m['look'] * np.cos(m['pitch']) / m['view']:.4f}, fit: {fit} }},")
    out = os.path.join(ROOT, 'public/assets/textures/fx'); os.makedirs(out, exist_ok=True); total = 0
    for name, p, q in (('a', A, 70), ('b', B, 70), ('m', M, 80)):
        f = os.path.join(out, f'flip-{name}.avif'); Image.fromarray((p * 255 + 0.5).astype('u1')).save(f, quality=q, subsampling='4:4:4', speed=7); total += os.path.getsize(f); print(f, os.path.getsize(f))
    print('download', total, 'bytes; on the card', round((PAGE ** 2 * 8 + (PAGE // SHRINK) ** 2 * 4) * 4 / 3 / 1e6, 1), 'MB')
    with open(os.path.join(ROOT, 'src/render/fx/flips.ts'), 'w') as f:
        f.write('// Written by tools/fxbake/bake.py: where each flipbook lies in the pictures, and how it is played. `view`, `look`: width of the\n// picture and height of its middle, in units of the simulation; `ground`: the line of the ground in it, from below;\n// `fit`: at 8 ages, how much of the picture is filled (half its width, lowest and highest line).\n')
        f.write('export const FLIPS = {\n' + '\n'.join(rows) + '\n} satisfies Record<string, { fit: number[][]; [k: string]: unknown }>;\nexport type FlipName = keyof typeof FLIPS;\n')

if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    if cmd == 'sim': sim(sys.argv[2:] or list(BOOKS))
    elif cmd == 'pack': pack()
    else: print(__doc__)
