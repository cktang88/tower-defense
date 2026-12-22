"""First light over the campaign land: mist in the low places, smoke from the chimneys, shadows of clouds, tone."""
from paint import *
from land import STOPS, height, rift, ss
CAM = np.array([0, -62, 74.]); TO = np.array([0, 5, -1.])


def frame(W, H):
    f = TO - CAM; f /= np.linalg.norm(f); r = np.cross(f, [0, 0, 1]); r /= np.linalg.norm(r); u = np.cross(r, f); k = math.tan(math.radians(21)); return f, r, u, k


def at(p, W, H):
    f, r, u, k = frame(W, H); d = np.asarray(p, float) - CAM; w = d @ f; return W / 2 + d @ r / w / k * H / 2, H / 2 - d @ u / w / k * H / 2, H / 2 / k / w


def paint(path, W, H, tiles=None, veil=False):
    c, m = load(path[:-4].rsplit('-', 1)[0], path[:-4].rsplit('-', 1)[1], tiles) if tiles else read(path); dist = 30 + 200 * m; f, r, u, k = frame(W, H)
    q = 4 if W > 1000 else 2; w, h = W // q, H // q; X, Y = np.meshgrid(((np.arange(w) + .5) / w * 2 - 1) * k * W / H, (1 - (np.arange(h) + .5) / h * 2) * k); D = f + X[..., None] * r + Y[..., None] * u; D /= np.linalg.norm(D, axis=-1, keepdims=True); d = down(dist, q); P = CAM + D * d[..., None]; x, y, z = P[..., 0], P[..., 1], P[..., 2]
    out = c[..., :3].copy()
    cl = fbm(x * .035 + z * .06, y * .05, 0, 5, 80); out *= resize(1 - .42 * ss(.50, .64, cl), W, H)[..., None] # clouds pass between the land and the sun
    # mist lies where the land is low and still in the shade, in sheets, thicker towards the mountains
    low = np.zeros((h, w), np.float32)
    for i, top in enumerate((3.4, 2.2, 1.2, .3)): sh = D * ((top - CAM[2]) / D[..., 2])[..., None] + CAM; n = fbm(sh[..., 0] * .075 + i * 3, sh[..., 1] * .15 + .3 * i, i, 6, 60 + i, .56); low += ss(.50, .70, n) * ss(top + .4, top - 1.6, z) * (.17 + .14 * ss(0, 40, y))
    gorge = ss(9, 4, np.abs(x - rift(y))) * ss(-1, -5, z) * .16 * ss(.45, .7, fbm(x * .2, y * .2, 0, 5, 66)); far = ss(112, 185, d) * .42; a = 1 - (1 - np.clip(low, 0, .6)) * (1 - far) * (1 - gorge); mx = (D * ((2. - CAM[2]) / D[..., 2])[..., None] + CAM)[..., 0]; g = ss(60, -70, mx)[..., None]; col = lin('#a3b6c4') * (1 - g) + lin('#ffdfba') * g * 1.05; hot = ss(40, 74, mx)[..., None]; col = col * (1 - hot * .55) + lin('#f0b070') * hot * .55
    if veil: # the land that is still closed: the mist stands high, only summits and spires look out
        for i, top in enumerate((10, 7.5, 5.2, 3.6)): sh = D * ((top - CAM[2]) / D[..., 2])[..., None] + CAM; n = fbm(sh[..., 0] * .055 + i * 5, sh[..., 1] * .10 + .4 * i, i, 7, 160 + i, .56); a = 1 - (1 - a) * (1 - ss(.30, .62, n) * ss(top + 2.4, top - 2.2, z) * .62)
        lit = fbm(x * .06 + 3, y * .11 + z * .1, 1, 7, 171) - fbm(x * .06 + 3 - .10, y * .11 + z * .1 + .06, 1, 7, 171); col = col * (.86 + 3.2 * lit)[..., None] # the low sun draws the billows
    a, col = resize(a, W, H)[..., None], resize(col, W, H); out = out * (1 - a) + col * a * 1.0
    # smoke from hearths, furnaces and the burning land
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    def smoke(p, hgt, wide, lean, dark, k_, seed):
        nonlocal out
        X0, Y0, s = (v / q for v in at(p, W, H)); t = (Y0 - yy) / (hgt * s); e = (xx - X0) / s - lean * np.clip(t, 0, 1) ** 1.4 * hgt; e = e + (fbm(xx / s * .8, yy / s * .8 + seed, 0, 5, seed) - .5) * wide * 3.2 * np.clip(t, 0, 1); ww = wide * (.16 + t * 1.0); A = np.exp(-(e / np.maximum(ww, 1e-3)) ** 2) * ss(-.02, .06, t) * ss(1, .35, t) * (.35 + ss(.3, .7, fbm(xx / s * 1.6, yy / s * 1.6 + 9, 1, 6, seed + 1))) * k_
        A = resize(np.clip(A, 0, 1), W, H)[..., None]; out = out * (1 - A) + (lin('#c9b9a6') * .55 if not dark else lin('#2a2422')) * A
    for n, (kx, ky), b in (('light', (-1, 2), 0), ('light', (2.2, 3), 0), ('lean', (1, 2), 0), ('hand', (1.5, 2.5), 0), ('winter', (-1.5, 2), 0), ('siege', (-2.6, 9.6), 1), ('siege', (2.8, 9.8), 1), ('warlord', (-1.5, 6), 1), ('warlord', (2.4, 7), 1)):
        px, py = STOPS[n][0] + kx, STOPS[n][1] + ky; smoke((px, py, float(height(np.array(px), np.array(py))[0]) + (5.0 if b else 1.0)), 9 if b else 5.5, 1.1 if b else .5, 2.4 if b else 1.4, b, .75 if b else .5, int(px * 3) % 40 + 3)
    out += glow(out, W, .95, ((.003, .5), (.012, .35), (.04, .22)))
    X, Y = np.meshgrid((np.arange(W) + .5) / W, (np.arange(H) + .5) / H); shade = 1 - .42 * ss(.55, .98, np.hypot((X - .5) * 1.0, (Y - .52) * 1.05) * 1.35)
    return tone(out * shade[..., None], 1.75, 1.06, (.006, .010, .016), (1.03, 1.0, .95))


if __name__ == '__main__': # paint_map.py <render.exr> <W> <H> <preview.png> [nx ny]
    p, W, H, o, *t = sys.argv[1:]; to8(paint(p, int(W), int(H), tuple(map(int, t)) if t else None, 'veil' in o)).save(o)
