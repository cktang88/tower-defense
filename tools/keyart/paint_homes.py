"""Air, sky and tone for the homelands, and their three layers: paint_homes.py <render-prefix> <name> <W> <H> <preview.png> [nx ny]"""
from paint import *
from clouds import march
from places import CUTS, EYE
# sky: top, horizon, cloud light, cloud shade, cover, sun direction · air: cool, warm, where the warm light stands (x, z), density low and everywhere, height of the low mist · exposure
L = {
    'warrens': dict(air=('#4f7a5c', '#d9e8c4', (.06, .16), .010, .0045, 5), warm_r=5, exp=2.3, gain=(.98, 1.02, .94)),
    'tuskhold': dict(sky=('#2f5068', '#e0a070', '#ffc890', '#5a6c80', .56, (-.75, .8, .16)), air=('#8094aa', '#f0b080', (-.55, .02), .0050, .0012, 7), warm_r=1.6, exp=1.55, gain=(1.02, 1, .97)),
    'barrow': dict(sky=('#0e2030', '#4a7088', '#a8c8dc', '#1c3040', .55, (-.35, 1, .42)), air=('#4a6c84', '#9cc4d8', (0, .05), .0075, .0016, 6), warm_r=3, exp=1.9, gain=(.97, 1, 1.04)),
    'hellgate': dict(sky=('#56788a', '#ffd9a0', '#ffe2b4', '#8c7058', .60, (-.5, 1, .34)), air=('#93a4aa', '#ffc27a', (0, .02), .0040, .0018, 8), warm_r=2.6, exp=1.35, gain=(1.02, 1, .95)),
    'anvilwrack': dict(sky=('#4c6470', '#e8a868', '#ffc88c', '#4c4a4c', .72, (.75, .7, .30)), air=('#6c8694', '#f0b070', (.5, .10), .0060, .0020, 9), warm_r=1.7, exp=1.6, gain=(1.02, 1, .96)),
}
SMOKE = {'anvilwrack': [(-24, 62, 43), (-15, 78, 51), (-3, 92, 57), (16, 82, 49), (26, 64, 39), (37, 86, 45)], 'tuskhold': [(-1.5, 22, 2), (10.5, 14, 1), (3, 36, 1.5), (-7.6, 17, 8.5), (8.2, 23, 9.5)]}


def paint(prefix, name, W, H, tiles=None):
    p = L[name]; V = View(W, H, 46, .07 * H / W); r = 4 if W > 1000 else 2; c, m = load(prefix, name, tiles); D = 2 + 698 * m; X, Y, Z = V.rays(2 if W > 2000 else 1); cool, warm, (wx, wz), low, thin, top = p['air']; cool, warm = lin(cool), lin(warm)
    if 'sky' in p:
        a, b, lit, shade, cover, S = p['sky']; S = np.array(S, float); S /= np.linalg.norm(S); f = f'{prefix}-{name}-clouds-{W}.npz'
        if not os.path.exists(f): np.savez(f, *march(X, Y, Z, S, seed=len(name), cover=cover, steps=90 if W > 1000 else 50))
        q = np.load(f); l, A, F = (blur(q[n], 1.1) if W > 1000 else q[n] for n in ('arr_0', 'arr_1', 'arr_2')); up = ss(0, .42, Z)[..., None]; sd = np.hypot(X - S[0], Z - S[2])[..., None]; base = lin(b) * (1 - up) + lin(a) * up
        if name == 'barrow': # a moon behind thin cloud, stars above it
            g = np.random.default_rng(2); st = np.zeros(X.shape, np.float32); n = int(X.size / 900); st[g.integers(0, X.shape[0], n), g.integers(0, X.shape[1], n)] = g.random(n) ** 6 * 5; base = base + st[..., None] * up + ss(.036, .033, sd) * 2.4 + lin('#a8c8dc') * np.exp(-sd * 7) * .6
        far = np.exp(-F / 20)[..., None]; cl = lin(lit) * (l[..., None] * (np.exp(-sd * 1.8) * 1.4 + .30)) + lin(shade) * .55; sky = resize(base * (1 - A[..., None] * far) + cl * A[..., None] * far, W, H)
    else: sky = np.broadcast_to(cool * .5, (H, W, 3)).astype(np.float32)
    def col(x, z, d): g = np.exp(-np.hypot(x - wx, (z - wz) * 1.3) * p['warm_r'])[..., None]; return cool * (1 - g) * .8 + warm * g
    def dens(x, y, z, i): return low * ss(top, 0, z + (fbm(x * .06 + i * 1.7, z * .14 + y * .02, i, 5, 7) - .5) * top) * (.2 + .8 * ss(.32, .70, fbm(x * .035 + 5, z * .08 + i, i, 5, 9))) + thin
    P = air(V, c, D, np.geomspace(600, 9, 14), dens, col, r); out = over(P, np.concatenate([sky, np.ones((H, W, 1), np.float32)], -1))[..., :3]
    k = 1 / V.t / 2; at = lambda x, y, z: (W * (.5 + x / y * k), H * .5 - W * ((z - EYE) / y * k - .07 * H / W))
    hh, ww = H // 4, W // 4; yy, xx = np.mgrid[0:hh, 0:ww].astype(np.float32) * 4
    for i, (x, y, z) in enumerate(SMOKE.get(name, ())): # columns that lean with the wind and tear
        u, v = at(x, y, z); s = W * k / y; big = 3.4 if name == 'anvilwrack' else .8; t = (v - yy) / s; e = (xx - u) / s - .34 * np.maximum(t, 0) ** 1.12 - (fbm(xx / s / big * .24, yy / s / big * .24, i, 6, 20 + i) - .5) * big * 3 * ss(0, big * 4, t); wd = big * (.55 + .13 * np.maximum(t, 0) / big); a = np.exp(-(e / wd) ** 2) * ss(-.1 * big, .5 * big, t) * np.exp(-np.maximum(t, 0) / (13 * big)) * (.3 + ss(.32, .68, fbm(xx / s / big * .7, yy / s / big * .7, i + 5, 6, 30 + i))) * .8
        a = resize(a, W, H) * (D > y - 1); lit = resize(ss(.3, .75, fbm(xx / s / big * .7 + .12, yy / s / big * .7 - .1, i + 5, 6, 30 + i)), W, H)[..., None]; a = np.clip(a, 0, .92)[..., None]; out = out * (1 - a) + (cool * .22 + warm * .42 * lit) * a
    if name == 'warrens': # daylight falls through the grate
        u, v = at(3, 52, 15); t = (yy - v) / (H * 1.0); w0 = W * (.010 + .050 * np.maximum(t, 0)); e = (xx - u - W * .02 * t) / w0; beam = np.exp(-np.abs(e) ** 3) * ss(-.02, .04, t) * np.exp(-np.maximum(t, 0) * 2.0) * (.55 + .7 * fbm((xx - u) / w0 * 2.2, t * .8, 0, 4, 3)); out = out + (resize(beam, W, H) * ss(20, 50, D))[..., None] * lin('#d4efdc') * .55
    lum = out @ np.array([.3, .6, .1], np.float32); cx, cy = {'tuskhold': (-.1, .5), 'hellgate': (.5, .30), 'anvilwrack': (1.1, .3), 'barrow': (.09, -.05), 'warrens': (.53, .2)}[name]; out = out + shafts(np.clip(lum - .7, 0, 3), cx, cy, k=r)[..., None] * warm * .22
    out = out + glow(out, W, 1.0, ((.004, .45), (.014, .28), (.05, .15))); x, y = np.meshgrid((np.arange(W) + .5) / W, (np.arange(H) + .5) / H)
    return tone(out * (1 - .30 * ss(.5, .95, np.hypot(x - .45, y - .5) * 1.25))[..., None], p['exp'], 1.05, (.004, .007, .010), p['gain']), D


def peel(img, D, cuts, W):
    """far, middle and near picture out of one; behind the nearer ones the farther picture goes on, so sliding opens no seam"""
    def fill(a, hole):
        ok = 1 - hole; o, open_ = a.copy(), hole > .5
        for s in (.002, .005, .012, .03, .08, .2): # from its own rim inwards, each step with a wider brush
            w = blur(ok, s * W); now = open_ & (w > .03); f = blur(a * ok[..., None], s * W) / np.maximum(w, 1e-4)[..., None]; o[now] = f[now]; open_ &= ~now
        return o
    near, mid = [np.clip(blur((D < c).astype(np.float32), .00035 * W) * 1.0, 0, 1) for c in cuts]; grow = lambda m: (blur(m, .0012 * W) > .02).astype(np.float32); bg = fill(img, grow(mid)); m = fill(img, grow(near)); return [np.concatenate([bg, np.ones_like(bg[..., :1])], -1), np.concatenate([m, mid[..., None]], -1), np.concatenate([img, near[..., None]], -1)]


if __name__ == '__main__':
    p, n, W, H, o, *t = sys.argv[1:]; a, D = paint(p, n, int(W), int(H), tuple(map(int, t)) if t else None); to8(a).save(o)
    if 'peel' in o: [to8(l, i).save(o[:-4] + f'-{i}.png') for i, l in enumerate(peel(a, D, CUTS[n], int(W)))]
