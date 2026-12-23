"""The air of the ten battles: every hour has its own sky, mist in the low ground, light through it. paint_battles.py <render-prefix> <level> <W> <H> <preview.png> [nx ny]"""
from paint import *
from clouds import march
# low sky, high sky, round the sun, cloud's lit side, cloud's shade, mist, mist towards the sun; cloud cover; thickness of the mist; exposure
SKY = {
    'light': ('#e8b685', '#5f8ea3', '#ffd592', '#ffdcab', '#8197a5', '#93a9b2', '#ffcb90', .48, 1.0, 1.5),
    'wings': ('#93a5ac', '#3d5561', '#cfdde0', '#b9c8ce', '#4a5a64', '#7d9098', '#b4c3c8', .72, .9, 1.7),
    'shelf': ('#d98a55', '#46626f', '#ffb469', '#ffb27a', '#5b6870', '#7b8a90', '#f0a065', .60, .9, 1.7),
    'hand': ('#7b98a0', '#2f4a57', '#b8d0d4', '#a3b8bf', '#3f515b', '#6c858d', '#9db5ba', .70, 1.3, 1.9),
    'tide': ('#ecc890', '#6b929d', '#ffe3a6', '#ffe6ba', '#8a9aa0', '#9cabaa', '#ffd9a0', .52, .8, 1.5),
    'lean': ('#e6ab66', '#8a9490', '#ffcb80', '#ffd29a', '#93897c', '#b3a287', '#f7bd7c', .44, 1.2, 1.4),
    'winter': ('#e3cbb8', '#7599b3', '#ffe4c4', '#fff0e0', '#93a8bb', '#b6c6d4', '#f6dcc6', .58, 1.1, 1.15),
    'fronts': ('#3f5c6b', '#1c3140', '#7f9fb0', '#7794a4', '#24353f', '#3d5662', '#6b8896', .62, .9, 2.3),
    'drop': ('#e5b88a', '#5e8798', '#ffd9a0', '#ffe0b6', '#7f949f', '#98abb0', '#ffd2a0', .50, 1.4, 1.5),
    'warlord': ('#d8844a', '#3f5663', '#ffab5c', '#ffaa6c', '#4c565d', '#74797a', '#f2934f', .66, 1.0, 1.7),
}
# where the horizon lies: the lens is shifted, so towers stay upright. + looks up, - looks down
RISE = {'wings': .30, 'drop': -.34, 'fronts': -.26, 'tide': .13}
EYE = {'wings': 1.8, 'drop': 9.0, 'fronts': 17.0, 'tide': 1.35} # metres above the ground, else 3.3
SUN = {'light': (.55, 1, .16), 'wings': (-.5, 1, .30), 'shelf': (-.6, 1, .10), 'hand': (.7, .9, .35), 'tide': (-.35, 1, .22), 'lean': (.45, 1, .12), 'winter': (-.5, 1, .18), 'fronts': (-.8, 1, .55), 'drop': (.35, 1, .20), 'warlord': (.05, 1, .10)}


# cold vapour rolling away from what the ray strikes: middle, half width, distance, strength
COLD = {'hand': (.245, .90, .15, 19, .42), 'winter': (.355, .87, .16, 30, .5)}


def paint(prefix, which, W, H, tiles=None):
    lo, hi, disc, lit, dim, cool, warm, cover, thick, expo = (lin(q) if isinstance(q, str) else q for q in SKY[which]); sd = sorted(SKY).index(which) + 3
    up = RISE.get(which, .05); low = 3.3 - EYE.get(which, 3.3); V = View(W, H, 46, up * H / W); r = 4 if W > 1000 else 2; c, m = load(prefix, which, tiles); D = 4 + 896 * m; X, Y, Z = V.rays(2 if W > 2000 else 1); f = f'{prefix}-{which}-clouds-{W}.npz'; S = np.array(SUN[which], float); S /= np.linalg.norm(S)
    if not os.path.exists(f): np.savez(f, *march(X, Y, Z, S, seed=sd, cover=cover, steps=90 if W > 1000 else 50))
    q = np.load(f); L, A, F = (blur(q[n], 1.1) if W > 1000 else q[n] for n in ('arr_0', 'arr_1', 'arr_2')); d = np.hypot(X - S[0], (Z - S[2]) * 1.4)[..., None]; near, wide, high = np.exp(-d * 13), np.exp(-d * 3.4), ss(0, .36, Z)[..., None]; A = A[..., None]; fade = np.exp(-F / 18)[..., None]
    sky = resize((lo * (1 - high) * .85 + hi * high * .8 + disc * (wide * .6 + near * 1.6)) * (1 - A * fade) + (L[..., None] * lit * (wide * 1.3 + .22) + dim * .46) * A * fade, W, H)
    def col(x, z, dd): g = np.exp(-np.hypot(x - S[0], z - S[2]) * 2.6)[..., None]; return (cool * (1 - g) + warm * g) * (.72 + .5 * g)
    def bank(floor, top, k, sc, seed): return lambda x, y, z, i: k * thick * ((1 - ss(floor, top, z + (fbm(x / sc + i * 1.7, z / sc * 2.2 + y / sc * .3, i + seed, 5, seed) - .5) * (top - floor) * 1.5)) * (.22 + .78 * ss(.3, .7, fbm(x / sc * .6 + 5, z / sc + i, i, 5, seed + 3))) + .035)
    P = air(V, c, D, np.geomspace(860, 90, 10), bank(-10 + low, 40 + low, .0040, 70, sd), col, r); P = air(V, P, D, np.geomspace(70, 14, 5), bank(-5 + low, .8 + low, .010, 10, sd + 2), col, r)
    if which == 'drop': P = air(V, P, D, np.geomspace(170, 34, 8), bank(-58, -17, .016, 24, sd + 5), col, r) # the gorge breathes
    if which in COLD:
        px, py, R, far, k = COLD[which]; u, v = np.meshgrid((np.arange(W) + .5) / W, (np.arange(H) + .5) / H); u, v = (u - px) / R, (v - py) / R * H / W * 2.1; n = fbm(u * 1.5 + 3, v * 1.9, 0, 6, sd + 9); a = np.clip(n * 1.5 - np.hypot(u, v) * .62 - .16, 0, 1) * 1.7; a = np.clip(a, 0, 1) * k * (.35 + .65 * ss(far - 5, far + 1.5, D)); P = over(np.concatenate([lin('#a9cfe4') * (.5 + .7 * n[..., None]) * a[..., None], a[..., None]], -1).astype(np.float32), P)
    out = over(P, np.concatenate([sky, np.ones((H, W, 1), np.float32)], -1))[..., :3]
    cx, cy = .5 + S[0] / S[1] / V.t / 2, .5 - (S[2] / S[1] / V.t - 2 * up * H / W) * W / H / 2; lum = out @ np.array([.3, .6, .1], np.float32); out = out + shafts(np.clip(lum - .5, 0, 2.5), cx, cy, k=r)[..., None] * warm * .34
    out = out + glow(out, W, 1.1, ((.004, .5), (.014, .32), (.05, .18))); g = np.random.default_rng(sd); x, y = np.meshgrid((np.arange(W) + .5) / W, (np.arange(H) + .5) / H)
    if which == 'winter':
        for _ in range(1500): i, j, s = int(g.random() * W), int(g.random() * H), (.5 + 2.4 * g.random() ** 4) * W / 1920; b = np.s_[max(0, int(j - s * 3)):min(H, int(j + s * 3) + 1), max(0, int(i - s * 3)):min(W, int(i + s * 3) + 1)]; yy, xx = np.mgrid[b[0], b[1]]; out[b] = out[b] + np.exp(-((xx - i) ** 2 + (yy - j - (xx - i) * .4) ** 2) / (s * s))[..., None] * .8 * lin('#e8eef4')
    shade = 1 - .34 * ss(.45, .95, np.hypot(x - .5, (y - .46) * .95) * 1.25); return tone(out * shade[..., None], expo, 1.06, (.004, .008, .012), (1.02, 1.0, .96))


if __name__ == '__main__':
    p, w, W, H, o, *t = sys.argv[1:]; to8(paint(p, w, int(W), int(H), tuple(map(int, t)) if t else None)).save(o)
