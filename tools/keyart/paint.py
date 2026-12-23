"""The painter's half: sky, air between the depth layers, shafts of light, glow, tone, and the split into page layers.
Plain numpy, no Blender. Everything is worked out in linear light at the size of the renders."""
import glob, math, os, re, sys
import numpy as np
from PIL import Image
from noise import fbm, noise, ridged, ss

HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.environ.get('KEYART', os.path.join(HERE, 'work'))
lin = lambda h: np.array([((int(h[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (1, 3, 5)], np.float32) # '#rrggbb' -> linear


def read(path):
    import OpenEXR
    c = {k: v for p in OpenEXR.File(path, separate_channels=True).parts for k, v in p.channels.items()}
    pick = lambda s: np.asarray(next(v.pixels for k, v in c.items() if re.search(s, k)), np.float32)
    return np.stack([pick(rf'Combined\.{k}$') for k in 'RGBA'], -1), pick(r'Mist(\.|$)')


def load(prefix, layer, tiles=None):
    """whole picture, or put together from tiles"""
    f = f'{prefix}-{layer}.exr'
    if not tiles: return read(f)
    nx, ny = tiles; rows = [[read(f'{prefix}-{layer}-{j * nx + i}.exr') for i in range(nx)] for j in range(ny)]
    return tuple(np.concatenate([np.concatenate([c[k] for c in r], 1) for r in rows], 0) for k in (0, 1))


def resize(a, W, H, how=Image.BICUBIC):
    a = np.asarray(a, np.float32)
    if a.shape[:2] == (H, W): return a
    if a.ndim == 2: return np.asarray(Image.fromarray(a).resize((W, H), how), np.float32)
    return np.stack([resize(a[..., k], W, H, how) for k in range(a.shape[2])], -1)


def down(a, k): h, w = a.shape[0] // k * k, a.shape[1] // k * k; a = a[:h, :w]; return a.reshape(h // k, k, w // k, k, *a.shape[2:]).mean((1, 3))


def blur(a, r):
    """wide soft blur: three box passes on a shrunken copy"""
    H, W = a.shape[:2]; k = max(1, int(r / 4)); k = min(k, H // 8, W // 8); s = down(a, k) if k > 1 else np.asarray(a, np.float32); n = max(1, int(round(r / k * .9)))
    for ax in (0, 1):
        for _ in range(3):
            p = np.concatenate([np.repeat(np.take(s, [0], ax), n + 1, ax), s, np.repeat(np.take(s, [-1], ax), n, ax)], ax); c = np.cumsum(p, ax, dtype=np.float64); L = s.shape[ax]
            s = ((np.take(c, np.arange(2 * n + 1, 2 * n + 1 + L), ax) - np.take(c, np.arange(L), ax)) / (2 * n + 1)).astype(np.float32)
    return resize(s, W, H) if k > 1 else s


class View:
    """the camera of the render: level, moved up by `shift`"""
    def __init__(s, W, H, hfov, rise, pitch=0.0):
        s.W, s.H = W, H; s.t = math.tan(math.radians(hfov) / 2); s.rise = rise; s.pitch = pitch
    def rays(s, k=1):
        w, h = s.W // k, s.H // k; x = (np.arange(w) + .5) / w * 2 - 1; y = (1 - (np.arange(h) + .5) / h * 2) * s.H / s.W + 2 * s.rise; X, Z = np.meshgrid(x * s.t, y * s.t); n = np.sqrt(1 + X * X + Z * Z)
        return (X / n).astype(np.float32), (1 / n).astype(np.float32), (Z / n).astype(np.float32)


def air(view, rgba, dist, slices, density, color, k=4):
    """fog between the camera and what was drawn: `slices` distances far to near, density(x, y, z, i) per metre at a quarter of the size,
    color(dx, dz, d) -> linear rgb. Returns premultiplied rgba with the fog in it."""
    X, Y, Z = view.rays(k); H, W = view.H, view.W; out = rgba.copy(); hit = np.where(rgba[..., 3] > .003, dist, 1e9)
    d = np.asarray(slices, float); step = np.abs(np.gradient(d))
    for i in range(len(d)):
        a = 1 - np.exp(-np.clip(density(X * d[i], Y * d[i], Z * d[i], i), 0, None) * step[i]); c = color(X, Z, d[i]); a = resize(a, W, H); c = resize(c, W, H) if np.ndim(c) == 3 else c
        a = (np.clip(a, 0, 1) * ss(d[i] - step[i] * .5, d[i] + step[i] * .5, hit)).astype(np.float32)[..., None]
        out[..., :3] = out[..., :3] * (1 - a) + c * a; out[..., 3:] = out[..., 3:] * (1 - a) + a
    return out


def over(top, under): return np.concatenate([top[..., :3] + under[..., :3] * (1 - top[..., 3:]), top[..., 3:] + under[..., 3:] * (1 - top[..., 3:])], -1)


def shafts(bright, cx, cy, steps=180, reach=.75, k=4):
    """light streaming away from (cx, cy): what is bright there is smeared outwards, what is dark cuts a shadow into the air"""
    b = blur(down(bright, k), 1.6); H, W = b.shape[:2]; y, x = np.mgrid[0:H, 0:W].astype(np.float32); o = np.zeros_like(b); px, py = cx * W, cy * H; t = 0
    for i in range(steps):
        f = 1 - reach * i / steps; X, Y = np.clip(px + (x - px) * f, 0, W - 1.01), np.clip(py + (y - py) * f, 0, H - 1.01); w = (1 - i / steps) ** 1.2; X0, Y0 = X.astype(int), Y.astype(int); u, v = X - X0, Y - Y0
        o += w * ((b[Y0, X0] * (1 - u) + b[Y0, X0 + 1] * u) * (1 - v) + (b[Y0 + 1, X0] * (1 - u) + b[Y0 + 1, X0 + 1] * u) * v); t += w
    return resize(o / t, bright.shape[1], bright.shape[0])


def glow(c, W, over_=1.0, parts=((.004, .5), (.014, .3), (.05, .16))):
    """light spilling from what is brighter than white, at three widths (shares of the picture's width)"""
    h = np.clip(c[..., :3] - over_, 0, 30); return sum(blur(h, W * r) * k for r, k in parts)


def tone(c, exposure=1.0, sat=1.0, lift=None, gain=None):
    """a film curve per channel (deep toe, soft shoulder), then colour of shadows and lights"""
    x = np.maximum(c * exposure, 0) * .72; y = np.clip((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0, 1); y = np.where(y <= .0031308, y * 12.92, 1.055 * np.maximum(y, 1e-6) ** (1 / 2.4) - .055)
    l = (y @ np.array([.3, .59, .11]))[..., None]; y = l + (y - l) * sat
    if lift is not None: y = y + (np.asarray(lift) * (1 - l) ** 3)
    if gain is not None: y = y * (1 + (np.asarray(gain) - 1) * l)
    return np.clip(y, 0, 1).astype(np.float32)


def split(stages, mattes):
    """stages: the picture after each layer (0..1, as seen). Gives one opaque and n see-through pictures that stack to exactly the same."""
    out = [np.concatenate([stages[0], np.ones_like(stages[0][..., :1])], -1)]
    for prev, now, m in zip(stages, stages[1:], mattes):
        up, dn = np.clip((now - prev) / np.maximum(1 - prev, .02), 0, 1).max(-1), np.clip((prev - now) / np.maximum(prev, 1e-3), 0, 1).max(-1)
        a = np.maximum(np.maximum(up, dn), m)[..., None]; a = np.where(a > .985, 1, a * (a > .004)); c = np.where(a > 0, (now - prev * (1 - a)) / np.maximum(a, 1e-3), now); out.append(np.concatenate([np.clip(c, 0, 1), a], -1).astype(np.float32))
    return out


def to8(a, seed=1):
    """dithered, for fog must not band; what is empty or solid stays exactly that"""
    r = np.random.default_rng(seed); n = r.random(a.shape[:2] + (1,)) + r.random(a.shape[:2] + (1,)) * .5 - .25; o = a * 255 + n
    if a.shape[2] > 3: A = a[..., 3]; o[..., 3] = np.where((A <= 0) | (A >= .999), A * 255, o[..., 3]); o[..., :3] *= (A > 0)[..., None]
    return Image.fromarray(np.clip(o, 0, 255).astype(np.uint8))


def save(path, layers, sizes, q=(56, 70)):
    """AVIF at every width with a WebP for the widest-known old browsers at the smallest"""
    for i, a in enumerate(layers):
        im = to8(a[..., :3] if i == 0 else a, i)
        for w in sizes:
            o = im if w == im.width else im.resize((w, round(w * im.height / im.width)), Image.LANCZOS); o.save(f'{path}-{i}-{w}.avif', quality=q[0], speed=4)


def bolt(W, H, a, b, seed=1, arms=5, width=2.6):
    """a stroke of lightning drawn on the picture from a to b (shares of it): one bright line that only ever goes on, thin short arms, light in the air round it"""
    from PIL import ImageDraw
    r = np.random.default_rng(seed); u = W / 1920; a, b = np.array(a) * (W, H), np.array(b) * (W, H)
    def path(a, b, n, rough):
        q = np.zeros(2)
        for k in range(n): m = (q[1:] + q[:-1]) / 2 + r.normal(0, rough * .60 ** k, len(q) - 1); o = np.empty(len(q) * 2 - 1); o[::2], o[1::2] = q, m; q = o
        d = b - a; return a + d * np.linspace(0, 1, len(q))[:, None] + np.array([-d[1], d[0]]) * q[:, None]
    lay = [Image.new('L', (W * 2, H * 2)) for _ in range(2)]
    def draw(q, w0, w1, im, v):
        g = ImageDraw.Draw(im); w = np.linspace(w0, w1, len(q)) * u * 2
        for i in range(len(q) - 1): x0, y0, x1, y1 = *(q[i] * 2), *(q[i + 1] * 2); g.line((x0, y0, x1, y1), fill=int(v), width=max(1, round(w[i]))); e = w[i] / 2; g.ellipse((x1 - e, y1 - e, x1 + e, y1 + e), fill=int(v))
    main = path(a, b, 6, .075); draw(main, width, width * .8, lay[0], 255); d = b - a; L = np.hypot(*d); n = np.array([-d[1], d[0]]) / L
    drawn = main
    for i in range(arms):
        for _ in range(200): # an arm that comes back to another line would close a loop: another try
            p = main[int((.12 + .70 * (i + r.uniform(.2, .8)) / arms) * len(main))]; q = path(p, p + (d / L * r.uniform(.8, 1.1) + n * (-1) ** i * r.uniform(.6, 1.1)) * L * r.uniform(.11, .24), 5, .07); gap = np.hypot(*(q[:, None] - drawn[None]).transpose(2, 0, 1)).min(1)
            if (gap[4:] > .02 * L).all() and (gap[10:] > .05 * L).all(): break
        else: continue
        drawn = np.concatenate([drawn, q]); draw(q, width * .42, .4, lay[1], 150)
    m, s = (np.asarray(i.resize((W, H), Image.BOX), np.float32) / 255 for i in lay); m = m + s * .7
    k = 4 if W > 1000 else 2; h = lambda x, sg: resize(blur(down(x, k), sg * W / k), W, H)
    return m[..., None] * np.array([5.2, 5.4, 7.0], np.float32) + h(m, .0022)[..., None] * np.array([1.5, 1.7, 3.6], np.float32) + h(m, .010)[..., None] * np.array([1.1, 1.3, 3.0], np.float32) + h(m, .035)[..., None] * np.array([.8, .9, 2.0], np.float32)
