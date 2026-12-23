"""The title: dusk behind the Warlord, the only strong lights are fires. title.py renders what this paints over."""
from paint import *
from clouds import march

RISE = .16 * 9 / 16; SUN = (.565, .56) # where the light stands, in shares of the picture
COOL, WARM, HOT = lin('#2f4850'), lin('#c06a34'), lin('#ffbe78')


def sky(V, prefix):
    """air first, then real clouds lit from behind by the low sun; kept on disk, they take a while"""
    W, H = V.W, V.H; k = 2 if W > 2000 else 1; f = f'{prefix}-clouds-{W}.npz'; X, Y, Z = V.rays(k); dx, dz = (SUN[0] * 2 - 1) * V.t, ((1 - SUN[1] * 2) * H / W + 2 * RISE) * V.t
    if not os.path.exists(f):
        s = np.array([dx, 1, max(dz, .07)]); s /= np.linalg.norm(s); np.savez(f, *march(X, Y, Z, s, seed=2, cover=.56, steps=110 if W > 1000 else 60))
    z = np.load(f); L, A, D = (blur(z[n], 1.1) if W > 1000 else z[n] for n in ('arr_0', 'arr_1', 'arr_2')); r = np.hypot(X - dx, (Z - dz) * 1.5)[..., None]
    near, wide = np.exp(-r * 9), np.exp(-r * 5.6); high = ss(0, .30, Z)[..., None]; o = lin('#56787f') * (1 - high) * .7 + lin('#123440') * high + WARM * wide * .62 + HOT * near * 1.7
    c = L[..., None] * (HOT * near * 2.6 + WARM * wide * 1.15 + lin('#86bccb') * .26) + lin('#17404e') * (.95 + .3 * high) + WARM * wide * .05; far = np.exp(-D / 15)[..., None]; c = c * far + o * (1 - far); return resize(o * (1 - A[..., None]) + c * A[..., None], W, H)


def paint(prefix, W, H, tiles=None):
    V = View(W, H, 42, RISE); r = 4 if W > 1000 else 2; L = {n: load(prefix, n, tiles) for n in ('lord', 'keep', 'field', 'near')}
    fld = L['field'][0]; y0, y1, x0, x1 = (int(q) for q in (.48 * H, .78 * H, .47 * W, .67 * W)); box = fld[y0:y1, x0:x1]; q = max(1, W // 640) # the smoke's cover is noisier than its colour (only colour is denoised): smooth it where it is thin, leave edges
    def middle(a, n): P = np.pad(a, n, 'edge'); return np.median(np.stack([P[n + j:n + j + a.shape[0], n + i:n + i + a.shape[1]] for j in range(-n, n + 1, max(1, n // 2)) for i in range(-n, n + 1, max(1, n // 2))]), 0)
    yy, xx = np.mgrid[0:1:box.shape[0] * 1j, 0:1:box.shape[1] * 1j]; k = np.clip(4 * np.minimum(np.minimum(xx, 1 - xx), np.minimum(yy, 1 - yy)), 0, 1); flat = np.stack([middle(middle(box[..., c], 2 * q), q) for c in range(4)], -1); solid = box[..., 3] > .995
    def near_(m, n, f): P = np.pad(m, n, 'edge'); o_ = m.copy(); [f(o_, P[n + j:n + j + m.shape[0], n + i:n + i + m.shape[1]], out=o_) for j in range(-n, n + 1) for i in range(-n, n + 1)]; return o_
    body = near_(near_(solid, 1, np.logical_and), q, np.logical_or) # thrown bodies and earth are solid: they stay as they were drawn
    k = (k * np.clip((.97 - flat[..., 3]) * 12, 0, 1) * ~body)[..., None]; fld[y0:y1, x0:x1] = box + (flat - box) * k
    from_mist = {'lord': (900, 4300), 'keep': (380, 1500), 'field': (140, 460), 'near': (7, 160)}; D = {n: a + (b - a) * L[n][1] for n, (a, b) in from_mist.items()}
    dx0, dz0 = (SUN[0] * 2 - 1) * V.t, ((1 - SUN[1] * 2) * H / W + 2 * RISE) * V.t
    def fogcol(k=1.0, warm=1.0):
        def f(X, Z, d): g = np.exp(-np.hypot(X - dx0, (Z - dz0) * 1.4) * 7.5)[..., None]; return (COOL * .72 * (1 - g) + (WARM * .95 + HOT * .35 * g) * g * warm) * k
        return f
    def bank(floor, top, k, scale, seed, wisps=.9): # thick below `floor`, gone above `top`, torn by the wind
        def f(x, y, z, i): n = fbm(x / scale + i * 1.7, z / scale * 2.4 + y / scale * .3, i * .9 + seed, 5, seed); t = floor + (top - floor) * (n * 1.7 - .35); return k * (1 - ss(floor, np.maximum(t, floor + 1), z)) * (1 - wisps + wisps * ss(.3, .7, n)) + k * .035
        return f
    S = sky(V, prefix); base = np.concatenate([S, np.ones((H, W, 1), np.float32)], -1)
    lord = air(V, L['lord'][0], D['lord'], np.geomspace(4200, 1500, 5), bank(-60, 420, .0009, 520, 3), fogcol(.85), r)
    lord = air(V, lord, D['lord'], np.geomspace(1040, 900, 3), bank(-170, 110, .010, 210, 5), fogcol(.8), r)
    p0 = over(lord, base); lum = p0[..., :3] @ np.array([.3, .6, .1], np.float32); ray = shafts(np.clip(lum - .18, 0, 2.0), *SUN, k=r); p0[..., :3] += ray[..., None] * lin('#ffae66') * .42; p0[..., :3] += glow(p0, W, .9)
    keep = L['keep'][0]
    hot = np.concatenate([glow(keep, W, 1.1), np.zeros((H, W, 1), np.float32)], -1)
    keep = air(V, keep, D['keep'], np.geomspace(1300, 640, 6), bank(-46, 34, .0080, 150, 7), fogcol(.95), r); keep = air(V, keep, D['keep'], np.geomspace(470, 400, 3), bank(-44, 6, .012, 90, 8), fogcol(.95), r) + hot
    p1 = over(keep, p0)
    f = L['field'][0]; hot = np.concatenate([glow(f, W, 1.1), np.zeros((H, W, 1), np.float32)], -1); f = air(V, f, D['field'], np.geomspace(380, 170, 5), bank(-40, 14, .0170, 70, 9), fogcol(.85), r) + hot; p2 = over(f, p1)
    p2[..., :3] += bolt(W, H, (.95417, .4906), (.8995, .7362), 4)
    n = L['near'][0]; hot = np.concatenate([glow(n, W, 1.0, ((.006, .5), (.02, .3), (.07, .2))), np.zeros((H, W, 1), np.float32)], -1); n = air(V, n, D['near'], np.geomspace(115, 18, 6), bank(-8, -2.2, .008, 9, 10), fogcol(.55), r) + hot; p3 = over(n, p2)
    # the menu's side stays dark and quiet, the corners fall off
    x, y = np.meshgrid((np.arange(W) + .5) / W, (np.arange(H) + .5) / H); shade = (1 - .50 * ss(.44, .02, x)) * (1 - .35 * ss(.55, .95, np.hypot((x - .56) * 1.05, y - .5)))
    T = lambda p: tone(p[..., :3] * shade[..., None], 1.8, 1.05, (.002, .012, .018), (1.03, 1.0, .95))
    return [T(p) for p in (p0, p1, p2, p3)], [a[..., 3] for a in (keep, f, n)]


if __name__ == '__main__': # paint_title.py <render-prefix> <W> <H> <preview.png> [nx ny]
    p, W, H, out, *t = sys.argv[1:]; st, m = paint(p, int(W), int(H), tuple(map(int, t)) if t else None); to8(st[-1]).save(out)
