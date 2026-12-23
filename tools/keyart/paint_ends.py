"""Night with rain and ash over the ruin; dawn over the gate that held."""
from paint import *
from clouds import march


def paint(prefix, which, W, H, tiles=None):
    win = which == 'victory'; V = View(W, H, 46, -.03 * H / W); r = 4 if W > 1000 else 2; c, m = load(prefix, which, tiles); D = 5 + 895 * m; X, Y, Z = V.rays(2 if W > 2000 else 1); f = f'{prefix}-{which}-clouds-{W}.npz'; S = np.array([-.085, 1, .215] if win else [-.1, 1, .35]); S /= np.linalg.norm(S)
    if not os.path.exists(f): np.savez(f, *march(X, Y, Z, S, seed=6 if win else 5, cover=.40 if win else .74, steps=90 if W > 1000 else 50))
    q = np.load(f); L, A, F = (blur(q[n], 1.1) if W > 1000 else q[n] for n in ('arr_0', 'arr_1', 'arr_2')); d = np.hypot(X - S[0], (Z - S[2]) * 1.4)[..., None]; near, wide, high = np.exp(-d * 13), np.exp(-d * 3.6), ss(0, .34, Z)[..., None]; A = A[..., None]; far = np.exp(-F / (17 if win else 22))[..., None]
    if win: base = lin('#f2bf84') * (1 - high) * .95 + lin('#3f86b4') * high * 1.25 + lin('#ffc878') * wide * .55 + lin('#fff0cf') * near * 2.6; cl = L[..., None] * (lin('#ffd9a0') * (wide * 1.5 + .15)) + lin('#7d93a4') * .42; cool, warm, amt = lin('#8fa6b2'), lin('#ffc98c'), 1.0
    else: fire = np.exp(-np.hypot((X + .24) * 1.1, Z - .02) * 3.8)[..., None]; base = lin('#24505f') * .8 + lin('#c06a2a') * fire * .26; cl = lin('#2a5060') * (.35 + L[..., None] * .5) + lin('#c06a2a') * fire * (.22 + .5 * L[..., None]); cool, warm, amt = lin('#22404c') * .8, lin('#b0602a') * .6, 1.0
    sky = resize(base * (1 - A * far) + cl * A * far, W, H)
    def col(x, z, dd): g = np.exp(-np.hypot(x - S[0], z - S[2]) * 3)[..., None] if win else np.exp(-np.hypot((x + .24) * 1.2, z * 1.1) * 4.4)[..., None]; return cool * (1 - g) * .8 + warm * g
    def bank(floor, top, k, sc, seed): return lambda x, y, z, i: k * (1 - ss(floor, top, z + (fbm(x / sc + i * 1.7, z / sc * 2.2 + y / sc * .3, i + seed, 5, seed) - .5) * (top - floor) * 1.5)) * (.25 + .75 * ss(.3, .7, fbm(x / sc * .6 + 5, z / sc + i, i, 5, seed + 3))) + k * .04
    P = air(V, c, D, np.geomspace(850, 60, 9), bank(-8, 34 if win else 30, .0050 if win else .0040, 60, 4), col, r); P = air(V, P, D, np.geomspace(48, 14, 4), bank(-6, 1.5, .010, 12, 6), col, r); out = over(P, np.concatenate([sky, np.ones((H, W, 1), np.float32)], -1))[..., :3]
    cx, cy = .5 + S[0] / S[1] / V.t / 2, .5 - (S[2] / S[1] / V.t + .06 * H / W) * W / H / 2
    if win: lum = out @ np.array([.3, .6, .1], np.float32); out = out + shafts(np.clip(lum - .5, 0, 3), cx, cy, k=r)[..., None] * lin('#ffc67c') * .75
    out = out + glow(out, W, 1.1, ((.004, .5), (.014, .34), (.05, .2)))
    x, y = np.meshgrid((np.arange(W) + .5) / W, (np.arange(H) + .5) / H); g = np.random.default_rng(4)
    if not win: # rain in three depths, driven by the wind, lit by the fire; ash falls through it
        for k, (n, ln, w, a) in enumerate(((5200, .016, 1.0, .05), (2400, .034, 1.5, .07), (700, .075, 2.4, .07))):
            o = np.zeros((H, W), np.float32); px, py = g.random(n) * W * 1.1, g.random(n) * H; t = np.arange(int(ln * H * 1.0) + 2)
            for i in range(n):
                ww = max(1, round(w * W / 1920)); X0, Y0 = (px[i] - t * .16).astype(int), (py[i] + t).astype(int); ok = (X0 >= 0) & (X0 < W - ww) & (Y0 < H)
                for j in range(ww): o[Y0[ok], X0[ok] + j] += np.sin(np.pi * t[ok] / t[-1]) * g.uniform(.3, 1)
            out = out + o[..., None] * a * (lin('#7f98a4') * .5 + blur(out, W * .02) * 1.2)
        for _ in range(420): i, j, s = int(g.random() * W), int(g.random() ** 1.3 * H * .8), g.uniform(.5, 1.9) * W / 1920; b = np.s_[max(0, int(j - s * 2)):int(j + s * 2) + 1, max(0, int(i - s * 2)):int(i + s * 2) + 1]; yy, xx = np.mgrid[b[0], b[1]]; e = np.exp(-((xx - i) ** 2 + ((yy - j) * 1.5) ** 2) / (s * s))[..., None]; out[b] = out[b] + e * lin('#ff8a34') * (3.0 if g.random() < .4 else .25)
    shade = (1 - .25 * ss(.5, .95, np.hypot(x - .5, (y - .4) * .9) * 1.2)); return tone(out * shade[..., None], 1.2 if win else 2.2, 1.05, (.004, .008, .012), (1.02, 1.0, .96))


if __name__ == '__main__': # paint_ends.py <render-prefix> victory|defeat <W> <H> <preview.png> [nx ny]
    p, w, W, H, o, *t = sys.argv[1:]; to8(paint(p, w, int(W), int(H), tuple(map(int, t)) if t else None)).save(o)
