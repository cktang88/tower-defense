#!/usr/bin/env python3
"""Bake the Cataclysm Foundry UI skin: 9-slice frames, tiles, orbs, sockets, buttons, cursor and icons.

    npm i --prefix /tmp/rv @resvg/resvg-js            # SVG rasteriser, not a project dependency
    RESVG_DIR=/tmp/rv python3 tools/ui/bake.py [only...]

Inputs (downloaded once into ~/.cache/cf-ui):
  * game-icons.net SVGs (github.com/game-icons/icons, CC BY 3.0; authors per folder) -> icons/*.webp
  * ambientCG 1K PBR scans (CC0): albedo + normal maps shaded into metal, leather, stone, paper and cloth.
Everything is lit here, in numpy, with one top-left key light: height maps (bevels, rivets, hammer dimples,
filigree) -> normals -> diffuse + specular + fake environment reflection. The game only lays the bitmaps out.
Outputs go to public/assets/ui/ as name.webp (1x) and name@2x.webp (2x); src/ui/skin.css is generated.
"""
import io, json, math, os, re, subprocess, sys, tempfile, urllib.request, zipfile
import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'public', 'assets', 'ui')
CACHE = os.path.expanduser('~/.cache/cf-ui')
TMP = tempfile.mkdtemp(prefix='cfui-')
os.makedirs(OUT, exist_ok=True); os.makedirs(os.path.join(OUT, 'icons'), exist_ok=True); os.makedirs(CACHE, exist_ok=True)
RNG = np.random.default_rng(7)
ONLY = set(sys.argv[1:])
CSS: list[str] = []

# ----------------------------------------------------------------------------- sources
ACG = ['Metal053C', 'Metal055A', 'Metal035', 'Leather026', 'Leather037', 'Rock030', 'Paper005', 'Fabric026', 'Metal038']

def acg(asset, kind='Color', size=512):
    d = os.path.join(CACHE, asset)
    if not os.path.isdir(d):
        url = f'https://ambientcg.com/get?file={asset}_1K-JPG.zip'
        print('fetch', url)
        data = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'cf-ui-baker'})).read()
        zipfile.ZipFile(io.BytesIO(data)).extractall(d)
    f = [x for x in os.listdir(d) if x.endswith(f'_{kind}.jpg')][0]
    im = Image.open(os.path.join(d, f)).convert('RGB').resize((size, size), Image.LANCZOS)
    return np.asarray(im, np.float32) / 255

def gameicons():
    d = os.path.join(CACHE, 'game-icons')
    if not os.path.isdir(d):
        subprocess.check_call(['git', 'clone', '-q', '--depth', '1', 'https://github.com/game-icons/icons.git', d])
    return d

def rasterize(jobs):
    man = os.path.join(TMP, 'jobs.json')
    json.dump(jobs, open(man, 'w'))
    subprocess.check_call(['node', os.path.join(ROOT, 'tools', 'ui', 'rasterize.mjs'), man])

_n = [0]
def svgmask(body, w, h):
    """White shapes in an SVG body (viewBox = w x h px) -> float alpha (h, w)."""
    _n[0] += 1
    p = os.path.join(TMP, f'm{_n[0]}')
    open(p + '.svg', 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">{body}</svg>')
    rasterize([{'in': p + '.svg', 'out': p + '.png', 'w': w, 'h': h}])
    return np.asarray(Image.open(p + '.png').convert('RGBA'), np.float32)[..., 3] / 255

# ----------------------------------------------------------------------------- image maths
def blur(a, r, wrap=False):
    """Approximate gaussian: three box blurs (separable, cumsum)."""
    if r <= 0: return a
    a = a.astype(np.float32)
    k = max(1, int(round(r)))
    for _ in range(3):
        for ax in (0, 1):
            pad = [(0, 0)] * a.ndim; pad[ax] = (k + 1, k)
            p = np.pad(a, pad, mode='wrap' if wrap else 'edge')
            c = np.cumsum(p, axis=ax)
            n = a.shape[ax]
            hi = c.take(range(2 * k + 1, 2 * k + 1 + n), axis=ax)
            lo = c.take(range(0, n), axis=ax)
            a = (hi - lo) / (2 * k + 1)
    return a

def erode_steps(m, n):
    """Distance-to-edge (in px, capped at n) of a 0..1 mask via repeated 3x3 erosion."""
    im = Image.fromarray((np.clip(m, 0, 1) * 255).astype(np.uint8))
    acc = np.zeros(m.shape, np.float32)
    cur = im
    for _ in range(n):
        acc += np.asarray(cur, np.float32) / 255
        cur = cur.filter(ImageFilter.MinFilter(3))
    return acc

def bevel(m, w, kind='round'):
    """Height profile rising over w px from the mask edge: 'round' (pillow), 'flat' (chamfer)."""
    d = np.clip(erode_steps(m, w) / w, 0, 1)
    if kind == 'round': return np.sqrt(1 - (1 - d) ** 2)
    if kind == 'flat': return d
    return d * d * (3 - 2 * d)

def dome(shape, cx, cy, r):
    h, w = shape
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    q = 1 - ((x - cx) ** 2 + (y - cy) ** 2) / (r * r)
    return np.sqrt(np.clip(q, 0, 1))

def fbm(shape, scale, octaves=4, seed=0, wrap=True):
    rng = np.random.default_rng(seed)
    h, w = shape
    out = np.zeros(shape, np.float32); amp = 1; tot = 0
    for o in range(octaves):
        r = max(1, scale / (2 ** o))
        out += blur(rng.standard_normal(shape).astype(np.float32), r, wrap) * amp * r ** 0.5
        tot += amp; amp *= 0.5
    out -= out.mean(); out /= (np.abs(out).max() + 1e-6)
    return out

def hammered(size, cells, seed=1):
    """Tileable hammer-peen dimples: squared distance to the nearest of `cells` jittered points (F1)."""
    rng = np.random.default_rng(seed)
    pts = rng.random((cells, 2)) * size
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    d = np.full((size, size), 1e9, np.float32)
    for px, py in pts:
        dx = np.abs(x - px); dx = np.minimum(dx, size - dx)
        dy = np.abs(y - py); dy = np.minimum(dy, size - dy)
        d = np.minimum(d, dx * dx + dy * dy)
    d = np.sqrt(d); r = size / math.sqrt(cells) * 0.62
    return np.clip(d / r, 0, 1.3) ** 2  # bowls with ridges

LIGHT = np.array([-0.42, -0.62, 0.66], np.float32); LIGHT /= np.linalg.norm(LIGHT)
HALF = LIGHT + np.array([0, 0, 1], np.float32); HALF /= np.linalg.norm(HALF)

def normals(h, strength, nmap=None, nstrength=1.0):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * strength
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * strength
    n = np.stack([-gx, -gy, np.ones_like(h)], -1)
    if nmap is not None:  # OpenGL normal map (y up) -> image space (y down)
        t = nmap * 2 - 1
        n[..., 0] += t[..., 0] * nstrength; n[..., 1] -= t[..., 1] * nstrength
    return n / np.linalg.norm(n, axis=-1, keepdims=True)

def shade(albedo, n, metal=0.0, rough=0.5, ao=None, amb=0.28, env=0.0):
    if np.ndim(metal) == 2: metal = metal[..., None]
    diff = np.clip(n @ LIGHT, 0, 1)[..., None]
    p = 4 + (1 - rough) * 90
    spec = (np.clip(n @ HALF, 0, 1) ** p)[..., None] * (1 - rough) * 1.6
    up = np.clip(-n[..., 1], -1, 1)[..., None]  # facing up -> sees the bright "sky"
    refl = (0.55 + 0.45 * up) * env
    base = albedo * (amb + diff * (1 - amb) * (1 - 0.55 * metal))
    tint = albedo * metal + (1 - metal)
    col = base + albedo * refl * metal + spec * tint * (0.35 + 0.65 * metal)
    if ao is not None: col *= ao[..., None]
    return np.clip(col, 0, 1)

def ao_of(h, r, k=1.6):
    return np.clip(1 - np.clip(blur(h, r) - h, 0, None) * k, 0.25, 1)

def lerp(a, b, t): return a + (b - a) * t
def hexc(s): s = s.lstrip('#'); return np.array([int(s[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)
def grad(t, stops):
    """t (h,w) in 0..1 -> rgb through colour stops [(pos, '#hex')]."""
    t = np.clip(t, 0, 1)[..., None]
    out = np.zeros(t.shape[:2] + (3,), np.float32) + hexc(stops[0][1])
    for (p0, c0), (p1, c1) in zip(stops, stops[1:]):
        f = np.clip((t - p0) / max(p1 - p0, 1e-6), 0, 1)
        out = np.where(t >= p0, lerp(hexc(c0), hexc(c1), f), out)
    return out

def fit(tex, h, w):
    """Tile a square texture over (h, w)."""
    th, tw = tex.shape[:2]
    return np.tile(tex, (h // th + 1, w // tw + 1, 1))[:h, :w]

def over(dst_rgb, dst_a, src_rgb, src_a):
    a = src_a[..., None]
    out_a = src_a + dst_a * (1 - src_a)
    rgb = (src_rgb * a + dst_rgb * dst_a[..., None] * (1 - a)) / np.maximum(out_a[..., None], 1e-6)
    return rgb, out_a

def save(name, rgb, a=None, lossless=False, q=88, sub='', png=False):
    """Write name@2x (as baked) and name (half size)."""
    if a is None: a = np.ones(rgb.shape[:2], np.float32)
    arr = np.dstack([np.clip(rgb, 0, 1), np.clip(a, 0, 1)])
    im = Image.fromarray((arr * 255 + 0.5).astype(np.uint8), 'RGBA')
    d = os.path.join(OUT, sub)
    small = im.convert('RGBa').resize((im.width // 2, im.height // 2), Image.LANCZOS).convert('RGBA')
    ext = 'png' if png else 'webp'
    kw = {} if png else ({'lossless': True} if lossless else {'quality': q, 'method': 6})
    im.save(os.path.join(d, f'{name}@2x.{ext}'), **kw)
    small.save(os.path.join(d, f'{name}.{ext}'), **kw)
    return im.size

def css_url(name, sub='', ext='webp'):
    p = f'/assets/ui/{sub}{name}'
    return f'image-set(url("{p}.{ext}") 1x, url("{p}@2x.{ext}") 2x)'

# ----------------------------------------------------------------------------- materials
def mat_iron(size=512, seed=3):
    alb = acg('Metal053C', size=size)
    g = alb.mean(-1, keepdims=True)
    rust = np.clip((alb[..., :1] - alb[..., 2:3]) * 3, 0, 1)  # the orange spots in the scan
    base = lerp(hexc('#262a2f'), hexc('#40454b'), g) * 0.9  # gunmetal: almost grey, so neither the wood nor the blues of the game drown in it
    base = lerp(base, hexc('#33261d'), rust * 0.5)
    hmm = hammered(size, 46, seed)
    h = hmm * 3.2 + fbm((size, size), 3, 3, seed) * 0.35
    return base, h

def mat_bronze(shape, seed=5):
    hh, ww = shape
    st = fit(acg('Metal055A', size=256), hh, ww).mean(-1)
    t = st * 0.6 + 0.2 + fbm(shape, 30, 3, seed) * 0.15
    col = grad(t, [(0, '#3a2a10'), (0.35, '#8a6826'), (0.6, '#c39a42'), (0.85, '#e6c46c'), (1, '#fff0b8')])
    grime = np.clip(0.78 + fbm(shape, 12, 4, seed + 1) * 0.3, 0.5, 1.1)
    return col * grime[..., None]

def mat_steel(shape, seed=5):
    hh, ww = shape
    t = fit(acg('Metal055A', size=256), hh, ww).mean(-1) * 0.6 + 0.2 + fbm(shape, 30, 3, seed) * 0.15
    return grad(t, [(0, '#1c2733'), (0.35, '#465a6e'), (0.6, '#7189a0'), (0.85, '#9db3c6'), (1, '#e4eef6')])

def tile_tex(name, rgb, h, strength, nmap=None, metal=0.4, rough=0.55, env=0.4, amb=0.3, nstr=1.0):
    n = normals(h, strength, nmap, nstr)
    col = shade(rgb, n, metal=metal, rough=rough, ao=ao_of(h, 6, 0.5), env=env, amb=amb)
    save(name, col, q=86)
    CSS.append(f'--tex-{name.replace("tex-", "")}: {css_url(name)};')
    return col

def bake_tiles():
    s = 512
    rgb, h = mat_iron(s)
    tile_tex('tex-iron', rgb, h, 1.4, acg('Metal038', 'NormalGL', s), metal=0.75, rough=0.5, env=0.45, amb=0.32, nstr=2)
    # blackened leather for cards and consoles
    lc = acg('Leather037', size=s)
    rgb = lerp(hexc('#1c120c'), hexc('#3b291c'), lc.mean(-1, keepdims=True) * 1.4)
    tile_tex('tex-leather', rgb, fbm((s, s), 2, 2, 9) * 0.4, 1, acg('Leather037', 'NormalGL', s), metal=0, rough=0.7, env=0, amb=0.45, nstr=2.5)
    # dark stone for the hotbar console and socket wells
    rc = acg('Rock030', size=s)
    rgb = rc.mean(-1, keepdims=True) * np.array([0.5, 0.47, 0.45], np.float32) * 0.85
    tile_tex('tex-stone', rgb, np.zeros((s, s), np.float32), 1, acg('Rock030', 'NormalGL', s), metal=0, rough=0.75, env=0, amb=0.4, nstr=1.6)

# ----------------------------------------------------------------------------- 9-slice frames
def iron_lip_shadow(shape, inner, ramp):
    """Alpha of the soft shadow the frame casts onto the plate, from `inner` px inward over `ramp` px."""
    h, w = shape
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    d = np.minimum(np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y)) - inner
    return np.clip(1 - d / ramp, 0, 1) ** 1.6 * (d >= 0)

def frame_iron(name='frame-iron', S=192, B=40):
    """Plate frame: bronze-strapped edge, riveted square corner caps, inner lip and shadow; centre transparent."""
    sh = (S, S)
    band = svgmask(f'<path fill-rule="evenodd" fill="#fff" d="M2 2H{S-2}V{S-2}H2Z M22 22V{S-22}H{S-22}V22Z"/>', S, S)
    lip = svgmask(f'<path fill-rule="evenodd" fill="#fff" d="M20 20H{S-20}V{S-20}H20Z M29 29V{S-29}H{S-29}V29Z"/>', S, S)
    caps = ''.join(f'<rect x="{x}" y="{y}" width="36" height="36"/>' for x in (0, S - 36) for y in (0, S - 36))
    cap = svgmask(f'<g fill="#fff">{caps}</g>', S, S)
    capin = ''.join(f'<path d="M{x+18} {y+6} L{x+30} {y+18} L{x+18} {y+30} L{x+6} {y+18}Z"/>' for x in (0, S - 36) for y in (0, S - 36))
    capd = svgmask(f'<g fill="#fff">{capin}</g>', S, S)
    rgb_b = mat_bronze(sh)
    iron, hm = mat_iron(S)
    h = bevel(band, 6) * 4 + bevel(cap, 5) * 5 + bevel(capd, 4) * 2.5 + hm * 0.25
    h = np.maximum(h, lip * 1.0)
    rv = np.zeros(sh, np.float32)
    rivets = [(18, 18), (S - 18, 18), (18, S - 18), (S - 18, S - 18)]
    rivets += [(S / 2, 11), (S / 2, S - 11), (11, S / 2), (S - 11, S / 2)]
    for cx, cy in rivets:
        rv = np.maximum(rv, dome(sh, cx, cy, 7 if cx in (18, S - 18) and cy in (18, S - 18) else 5.5))
    h = h + rv * 6
    n = normals(h, 1.6)
    metal_mask = np.clip(band + cap + rv, 0, 1)
    brz = np.clip(cap + rv, 0, 1)
    alb = lerp(iron * 0.8, iron * 1.35 + 0.03, band[..., None])  # blackened steel strap
    alb = lerp(alb, rgb_b, brz[..., None])
    col = shade(alb, n, metal=0.85, rough=0.38, ao=ao_of(h, 4, 0.35), env=0.6, amb=0.3)
    # dark iron lip with a crisp hairline where it meets the plate
    col = np.where((lip > 0.5)[..., None] & (band < 0.5)[..., None] & (cap < 0.5)[..., None], col * 0.55, col)
    a = np.clip(band + cap + lip, 0, 1)
    sh_a = iron_lip_shadow(sh, 29, 11) * 0.75
    rgb, a = over(np.zeros(sh + (3,), np.float32), sh_a, col, a)
    save(name, rgb, a, q=90)
    CSS.append(f'--{name}: {css_url(name)}; --{name}-slice: {B / S * 100:.3f}%;')

def filigree_corner(size):
    """SVG body for a scrolling bronze corner ornament in the top-left of a size x size box."""
    s = size
    return (f'<g fill="none" stroke="#fff" stroke-linecap="round">'
            f'<path stroke-width="5" d="M6 {s*0.92} V14 Q6 6 14 6 H{s*0.92}"/>'
            f'<path stroke-width="3.2" d="M16 {s*0.62} C16 34 34 16 {s*0.62} 16"/>'
            f'<path stroke-width="3" d="M{s*0.62} 16 c10 0 16 8 10 16 c-5 6 -14 2 -11 -5"/>'
            f'<path stroke-width="3" d="M16 {s*0.62} c0 10 8 16 16 10 c6 -5 2 -14 -5 -11"/>'
            f'<path stroke-width="2.4" d="M24 24 L{s*0.42} {s*0.42}"/>'
            f'</g><circle cx="{s*0.42+2}" cy="{s*0.42+2}" r="7" fill="#fff"/>'
            f'<path fill="#fff" d="M2 2 H30 L2 30Z"/>')

def frame_bronze(name='frame-bronze', S=256, B=64):
    """Ornate modal frame: twin bronze rails, filigree corner scrolls with a stud, lozenge studs mid-edge."""
    sh = (S, S)
    rails = (f'<path fill-rule="evenodd" fill="#fff" d="M4 4H{S-4}V{S-4}H4Z M15 15V{S-15}H{S-15}V15Z"/>'
             f'<path fill-rule="evenodd" fill="#fff" d="M21 21H{S-21}V{S-21}H21Z M26 26V{S-26}H{S-26}V26Z"/>')
    rail = svgmask(rails, S, S)
    corner = filigree_corner(B + 6)
    orn = ''.join(f'<g transform="translate({tx} {ty}) scale({sx} {sy})">{corner}</g>'
                  for tx, ty, sx, sy in ((0, 0, 1, 1), (S, 0, -1, 1), (0, S, 1, -1), (S, S, -1, -1)))
    loz = ''.join(f'<path d="M{x} {y-8} L{x+12} {y} L{x} {y+8} L{x-12} {y}Z" transform="rotate({r} {x} {y})"/>'
                  for x, y, r in ((S / 2, 9.5, 0), (S / 2, S - 9.5, 0), (9.5, S / 2, 90), (S - 9.5, S / 2, 90)))
    ornm = svgmask(orn, S, S)
    lozm = svgmask(f'<g fill="#fff">{loz}</g>', S, S)
    back = svgmask(f'<path fill-rule="evenodd" fill="#fff" d="M0 0H{S}V{S}H0Z M30 30V{S-30}H{S-30}V30Z"/>', S, S)
    h = bevel(rail, 3) * 3 + bevel(ornm, 3) * 4 + bevel(lozm, 4) * 4
    for cx, cy in ((S / 2, 9.5), (S / 2, S - 9.5), (9.5, S / 2), (S - 9.5, S / 2)):
        h += dome(sh, cx, cy, 3.5) * 3
    metal = np.clip(rail + ornm + lozm, 0, 1)
    iron, hm = mat_iron(S, 11)
    h = h + (1 - metal) * hm * 0.2
    n = normals(h, 1.7)
    alb = lerp(iron * 0.5, mat_bronze(sh, 8), metal[..., None])
    col = shade(alb, n, metal=0.9, rough=0.35, ao=ao_of(h, 3, 0.5), env=0.65, amb=0.28)
    a = np.clip(back + metal, 0, 1)
    rgb, a = over(np.zeros(sh + (3,), np.float32), iron_lip_shadow(sh, 30, 18) * 0.7, col, a)
    save(name, rgb, a, q=90)
    CSS.append(f'--{name}: {css_url(name)}; --{name}-slice: {B / S * 100:.3f}%;')

def frame_tip(name='frame-tip', S=96, B=24):
    """Diablo-style tooltip slab: translucent ink, bronze rule, inner hairline, diamond corner caps (fill)."""
    sh = (S, S)
    rule = svgmask(f'<path fill-rule="evenodd" fill="#fff" d="M3 3H{S-3}V{S-3}H3Z M6 6V{S-6}H{S-6}V6Z"/>', S, S)
    hair = svgmask(f'<path fill-rule="evenodd" fill="#fff" d="M10 10H{S-10}V{S-10}H10Z M11.4 11.4V{S-11.4}H{S-11.4}V11.4Z"/>', S, S)
    caps = ''.join(f'<path d="M{x} {y-9} L{x+9} {y} L{x} {y+9} L{x-9} {y}Z"/>' for x in (6, S - 6) for y in (6, S - 6))
    cap = svgmask(f'<g fill="#fff">{caps}</g>', S, S)
    h = bevel(rule, 2) * 2 + bevel(cap, 4) * 4
    n = normals(h, 1.5)
    metal = np.clip(rule + cap, 0, 1)
    col = shade(mat_bronze(sh, 4), n, metal=0.9, rough=0.35, env=0.6)
    slab = lerp(hexc('#0c0e11'), hexc('#181b1f'), (fbm(sh, 6, 3, 2) * 0.5 + 0.5)[..., None])
    rgb, a = over(slab, np.full(sh, 0.96, np.float32), col, metal)
    rgb, a = over(rgb, a, hexc('#7d7a72') * np.ones(sh + (3,), np.float32), hair * 0.55)
    save(name, rgb, a, q=90)
    CSS.append(f'--{name}: {css_url(name)}; --{name}-slice: {B / S * 100:.3f}%;')

def ragged_alpha(shape, inset, amp, seed, wrap=False):
    h, w = shape
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    d = np.minimum(np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y))
    d = d + fbm(shape, 10, 4, seed, wrap) * amp + fbm(shape, 2, 2, seed + 1, wrap) * amp * 0.35
    return d - inset

def frame_parch(name='frame-parch', S=640, B=112):
    """Burnt-edge parchment sheet (fill): stained paper, ragged charred border, edge curl shading."""
    sh = (S, S)
    paper = acg('Paper005', size=S)
    stain = fbm(sh, 40, 4, 21) * 0.5 + 0.5
    base = lerp(hexc('#dcc797'), hexc('#fbf1d6'), (paper.mean(-1) * 0.5 + stain * 0.7 - 0.1)[..., None])
    base *= (0.92 + fbm(sh, 3, 2, 5) * 0.06)[..., None]
    d = ragged_alpha(sh, 10, 14, 4)
    burn = np.clip(1 - d / 34, 0, 1) ** 1.4
    base = lerp(base, hexc('#8a6438'), burn[..., None] * 0.7)
    base = lerp(base, hexc('#1a0e06'), (np.clip(1 - d / 10, 0, 1) ** 1.2)[..., None])
    h = fbm(sh, 18, 3, 6) * 2 + np.clip(d / 40, 0, 1) * 3
    n = normals(h, 1.2, acg('Paper005', 'NormalGL', S), 2)
    col = shade(base, n, metal=0, rough=0.85, amb=0.74)
    a = np.clip(d / 2.5, 0, 1)
    save(name, col, a, q=86)
    CSS.append(f'--{name}: {css_url(name)}; --{name}-slice: {B / S * 100:.3f}%;')

def frame_card(name='frame-card', S=320, B=84):
    """Tarot / relic card frame: bronze outer rail, inner gilt border with arched top corners; centre clear."""
    sh = (S, S)
    outer = svgmask(f'<path fill-rule="evenodd" fill="#fff" d="M3 3H{S-3}V{S-3}H3Z M16 16V{S-16}H{S-16}V16Z"/>', S, S)
    inner = svgmask(f'<path fill="none" stroke="#fff" stroke-width="3.5" d="M30 {B+10} V{S-30} H{S-30} V{B+10} '
                    f'Q{S-30} 30 {S-B-10} 30 H{B+10} Q30 30 30 {B+10}Z"/>', S, S)
    orn = ''.join(f'<g transform="translate({tx} {ty}) scale({sx} {sy})">{filigree_corner(B)}</g>'
                  for tx, ty, sx, sy in ((0, 0, 1, 1), (S, 0, -1, 1), (0, S, 1, -1), (S, S, -1, -1)))
    ornm = svgmask(orn, S, S)
    metal = np.clip(outer + inner + ornm, 0, 1)
    h = bevel(outer, 4) * 3.5 + bevel(inner, 2) * 2 + bevel(ornm, 3) * 3.5
    n = normals(h, 1.6)
    col = shade(mat_bronze(sh, 12), n, metal=0.9, rough=0.33, ao=ao_of(h, 3, 0.5), env=0.7)
    shadow = blur(metal, 4) * 0.8
    rgb, a = over(np.zeros(sh + (3,), np.float32), shadow, col, metal)
    save(name, rgb, a, q=90)
    CSS.append(f'--{name}: {css_url(name)}; --{name}-slice: {B / S * 100:.3f}%;')

def bake_frames():
    frame_iron(); frame_bronze(); frame_tip(); frame_parch(); frame_card()

# ----------------------------------------------------------------------------- buttons, plaques, bars
def button(name, face, rim, glow=None, pressed=False, hover=False, W=192, H=72, B=24):
    sh = (H, W)
    c = 10
    body = svgmask(f'<path fill="#fff" d="M{c} 0H{W-c}L{W} {c}V{H-c}L{W-c} {H}H{c}L0 {H-c}V{c}Z"/>', W, H)
    inner = svgmask(f'<path fill="#fff" d="M{c+5} 6H{W-c-5}L{W-6} {c+5}V{H-c-5}L{W-c-5} {H-6}H{c+5}L6 {H-c-5}V{c+5}Z"/>', W, H)
    iron, hm = mat_iron(256, 17)
    iron = fit(iron, H, W); hm = fit(hm[..., None], H, W)[..., 0]
    rimm = np.clip(body - inner, 0, 1)
    h = bevel(body, 5) * 3 + (bevel(inner, 7, 'smooth') * (-2.5 if pressed else 2.5)) + hm * 0.35 * inner
    n = normals(h, 1.5)
    alb = lerp(iron * face, mat_bronze(sh, 3) * rim, rimm[..., None])
    col = shade(alb, n, metal=0.8, rough=0.4, env=0.55 + (0.2 if hover else 0), amb=0.34 + (0.08 if hover else 0) - (0.08 if pressed else 0))
    if glow is not None:
        y = np.linspace(0, 1, H, dtype=np.float32)[:, None]
        g = (np.clip(1 - erode_steps(inner, 14) / 14, 0, 1) * 0.6 + (y ** 2) * 0.55) * inner
        col = col + hexc(glow) * g[..., None] * (1.25 if hover else 1.0)
    save(name, np.clip(col, 0, 1), body, q=90)

def runestone(name, state, W=240, H=112, B=32):
    """A chunky slab of cut stone (9-slice, fill): chipped edge, bevel, warm grey. Picked: a gilt channel runs round it."""
    sh = (H, W)
    edge = ragged_alpha(sh, 2, 3, 17); body = np.clip(edge, 0, 1); c = 12
    cut = svgmask(f'<path fill="#fff" d="M{c} 0H{W-c}L{W} {c}V{H-c}L{W-c} {H}H{c}L0 {H-c}V{c}Z"/>', W, H); body = body * cut
    stone = fit(acg('Rock030', size=256), H, W).mean(-1, keepdims=True) * np.array([1, 0.93, 0.86], np.float32)
    alb = lerp(hexc('#2d2824'), hexc('#6a6058'), np.clip(stone * 1.5, 0, 1)) * {'': 1.5, 'hover': 2.0, 'sel': 1.55}[state]
    h = bevel(body, 10) * 9 + fbm(sh, 5, 3, 23) * 1.2
    col = shade(alb, normals(h, 1.5, fit(acg('Rock030', 'NormalGL', 256), H, W), 1.0), metal=0, rough=0.7, amb=0.42)
    face = np.clip(erode_steps(body, 16) - 13, 0, 1); col = col * (1 - 0.32 * face)[..., None]  # words sit on the quieter middle
    if state == 'sel':
        d = erode_steps(body, 16); ring = np.exp(-((d - 7) / 2.2) ** 2); glow = np.exp(-((d - 7) / 6) ** 2) * 0.5
        col = col + hexc('#ffb52e') * glow[..., None] * 0.7; col = lerp(col, hexc('#ffe08a') * np.ones_like(col), ring[..., None])
    out = np.clip(blur(body, 1.5) * 3, 0, 1); rgb, a = over(np.zeros(sh + (3,), np.float32), out * 0.8, col, body)
    save(name, np.clip(rgb, 0, 1), a, q=88)
    CSS.append(f'--{name}: {css_url(name)}; --stone-slice: {B / H * 100:.3f}% {B / W * 100:.3f}%;')

def bake_stones():
    for st in ('', 'hover', 'sel'): runestone('stone' + (f'-{st}' if st else ''), st)

def bake_forge(W=1180, H=220):
    """The forge's own backdrop, cropped from the painted Anvilwrack (tools/homelands), dark enough for metal to stand on."""
    im = Image.open(os.path.join(OUT, 'homelands', 'anvilwrack-bg.webp')).convert('RGB'); w, h = im.size
    im = im.crop((0, int(h * 0.3), w, int(h * 0.3 + w * H / W))).resize((W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(2.2))
    x = np.linspace(-1, 1, W, dtype=np.float32)[None, :]; y = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    rgb = np.asarray(im, np.float32) / 255 * (0.34 + 0.3 * np.exp(-(x / 0.35) ** 2))[..., None]
    fire = np.exp(-(x / 0.2) ** 2) * y ** 1.6
    save('forge-stage', np.clip(rgb + hexc('#ff6a14') * fire[..., None] * 0.55, 0, 1), q=78)
    CSS.append(f'--forge-stage: {css_url("forge-stage")};')

def bake_buttons():
    W, H, B = 192, 72, 24
    variants = {
        'btn': dict(face=np.array([1, 1, 1], np.float32), rim=np.array([0.85, 0.85, 0.85], np.float32)),
        'btn-primary': dict(face=np.array([2.6, 0.75, 0.3], np.float32), rim=np.array([1.2, 1.1, 0.95], np.float32), glow='#a83a0a'),
        'btn-danger': dict(face=np.array([1.9, 0.4, 0.35], np.float32), rim=np.array([0.95, 0.75, 0.65], np.float32), glow='#7a1410'),
        'btn-on': dict(face=np.array([1.5, 1.05, 0.5], np.float32), rim=np.array([1.35, 1.25, 1.0], np.float32), glow='#a8741a'),
    }
    for k, v in variants.items():
        button(k, **v)
        button(k + '-hover', hover=True, **{**v, 'rim': v['rim'] * 1.2})
        button(k + '-down', pressed=True, **v)
    CSS.append(f'--btn-slice: {B / H * 100:.3f}% {B / W * 100:.3f}%;')
    for k in variants:
        CSS.append(f'--{k}: {css_url(k)}; --{k}-hover: {css_url(k + "-hover")}; --{k}-down: {css_url(k + "-down")};')

def plaque(name, point, W=280, H=80):
    sh = (H, W)
    if point == 'l': d = f'M30 0H{W}V{H}H30L0 {H/2}Z'
    elif point == 'r': d = f'M0 0H{W-30}L{W} {H/2}L{W-30} {H}H0Z'
    else: d = f'M10 0H{W-10}L{W} 10V{H-10}L{W-10} {H}H10L0 {H-10}V10Z'
    body = svgmask(f'<path fill="#fff" d="{d}"/>', W, H)
    inner = np.clip(erode_steps(body, 9) - 7, 0, 1)
    rimm = np.clip(body - inner, 0, 1)
    iron, hm = mat_iron(256, 23)
    iron = fit(iron, H, W); hm = fit(hm[..., None], H, W)[..., 0]
    h = bevel(body, 7) * 4 + hm * 0.4 * inner
    for cx in ((46, W - 18) if point == 'l' else (18, W - 46) if point == 'r' else (18, W - 18)):
        for cy in (16, H - 16):
            h = h + dome(sh, cx, cy, 5) * 5
            rimm = np.maximum(rimm, dome(sh, cx, cy, 5) > 0)
    n = normals(h, 1.6)
    alb = lerp(iron * 0.9, mat_bronze(sh, 31), np.clip(rimm, 0, 1)[..., None])
    col = shade(alb, n, metal=0.85, rough=0.4, ao=ao_of(h, 4, 0.3), env=0.55)
    save(name, col, body, q=90)
    return W, H

def bake_plaques():
    for p in 'lrn':
        W, H = plaque(f'plaque-{p}', p)
    CSS.append(f'--plaque-l: {css_url("plaque-l")}; --plaque-r: {css_url("plaque-r")}; --plaque-n: {css_url("plaque-n")};')
    CSS.append(f'--plaque-slice: 0 {30 / W * 100 + 8:.3f}%;')
    # notice strip: iron with a bronze tab on the left
    W, H = 240, 56
    sh = (H, W)
    body = svgmask(f'<path fill="#fff" d="M0 0H{W-12}L{W} 12V{H-12}L{W-12} {H}H0Z"/>', W, H)
    tab = svgmask(f'<rect x="0" y="0" width="12" height="{H}" fill="#fff"/>', W, H)
    iron, hm = mat_iron(256, 29)
    iron = fit(iron, H, W); hm = fit(hm[..., None], H, W)[..., 0]
    h = bevel(body, 4) * 2 + bevel(tab, 4) * 3 + hm * 0.3
    n = normals(h, 1.5)
    alb = lerp(iron * 0.75, mat_bronze(sh, 2), tab[..., None])
    col = shade(alb, n, metal=0.8, rough=0.45, env=0.5)
    save('notice', col, body * 0.94, q=88)
    CSS.append(f'--notice: {css_url("notice")};')

def bar_fill(name, stops, H=28, W=256):
    y = np.linspace(0, 1, H, dtype=np.float32)[:, None] * np.ones((1, W), np.float32)
    col = grad(np.clip(1 - y + fbm((H, W), 4, 2, len(name)) * 0.08, 0, 1), stops)
    hl = np.exp(-((y - 0.22) / 0.1) ** 2) * 0.35
    col = col + hl[..., None]
    save(name, np.clip(col, 0, 1), q=88)
    CSS.append(f'--{name}: {css_url(name)};')

def bake_bars():
    bar_fill('bar-blood', [(0, '#3a0404'), (0.45, '#8e1b1b'), (0.8, '#e0301e'), (1, '#ff8a5a')])
    bar_fill('bar-xp', [(0, '#0e1a3a'), (0.5, '#3a5aaf'), (1, '#b8d0ff')])
    bar_fill('bar-heat', [(0, '#4a1405'), (0.5, '#e0661f'), (1, '#ffd08a')])
    bar_fill('bar-hp', [(0, '#3a0606'), (0.5, '#a82a1a'), (1, '#ff9a6a')])
    bar_fill('bar-mana', [(0, '#06121c'), (0.5, '#2a6ab0'), (1, '#b8f4ff')])
    # trough: recessed iron channel (9-slice, fill)
    W, H, B = 96, 32, 10
    sh = (H, W)
    body = np.ones(sh, np.float32)
    h = -bevel(np.pad(np.ones((H - 8, W - 8), np.float32), 4), 4) * 3
    col = shade(np.full(sh + (3,), 0.06, np.float32), normals(h, 1.5), metal=0.5, rough=0.4, env=0.3)
    rim = np.pad(np.zeros((H - 4, W - 4), np.float32), 2, constant_values=1)
    col = lerp(col, shade(mat_bronze(sh, 41), normals(h, 1.5), metal=0.9, rough=0.4, env=0.5), rim[..., None] * 0.9)
    save('trough', col, body, q=90)
    CSS.append(f'--trough: {css_url("trough")}; --trough-slice: {B / H * 100:.2f}% {B / W * 100:.2f}%;')
    # boss rail: long iron rail with horned bronze end caps, trough in the middle (9-slice, fill)
    W, H, B = 640, 88, 96
    sh = (H, W)
    horn = (f'<path d="M0 {H/2} L34 8 Q54 2 70 14 L{B} 22 V{H-22} L70 {H-14} Q54 {H-2} 34 {H-8}Z"/>'
            f'<path d="M34 8 Q18 -6 2 4 Q20 6 26 18Z"/><path d="M34 {H-8} Q18 {H+6} 2 {H-4} Q20 {H-6} 26 {H-18}Z"/>')
    caps = svgmask(f'<g fill="#fff">{horn}<g transform="translate({W} 0) scale(-1 1)">{horn}</g></g>', W, H)
    railm = svgmask(f'<rect x="60" y="18" width="{W-120}" height="{H-36}" fill="#fff"/>', W, H)
    well = svgmask(f'<rect x="74" y="30" width="{W-148}" height="{H-60}" fill="#fff"/>', W, H)
    iron, hm = mat_iron(256, 37)
    iron = fit(iron, H, W); hm = fit(hm[..., None], H, W)[..., 0]
    h = bevel(caps, 6) * 5 + bevel(railm, 5) * 3 - bevel(well, 3) * 3 + hm * 0.3
    for cx in (52, W - 52):
        h += dome(sh, cx, H / 2, 8) * 6
    n = normals(h, 1.5)
    alb = lerp(iron * 0.9, mat_bronze(sh, 43), caps[..., None])
    alb = lerp(alb, hexc('#0a0606') * np.ones_like(alb), well[..., None])
    col = shade(alb, n, metal=0.85, rough=0.4, ao=ao_of(h, 4, 0.4), env=0.55)
    a = np.clip(caps + railm, 0, 1)
    save('rail', col, a, q=90)
    CSS.append(f'--rail: {css_url("rail")}; --rail-slice: {34 / H * 100:.2f}% {B / W * 100:.3f}%;')

def bake_divider():
    W, H = 640, 28
    sh = (H, W)
    m = svgmask(f'<path fill="#fff" d="M8 {H/2} Q{W*0.25} {H/2-3} {W/2-26} {H/2-1.5} L{W/2-26} {H/2+1.5} Q{W*0.25} {H/2+3} 8 {H/2}Z'
                f' M{W-8} {H/2} Q{W*0.75} {H/2-3} {W/2+26} {H/2-1.5} L{W/2+26} {H/2+1.5} Q{W*0.75} {H/2+3} {W-8} {H/2}Z'
                f' M{W/2} 2 L{W/2+16} {H/2} L{W/2} {H-2} L{W/2-16} {H/2}Z"/>'
                f'<circle cx="{W/2-24}" cy="{H/2}" r="3.5" fill="#fff"/><circle cx="{W/2+24}" cy="{H/2}" r="3.5" fill="#fff"/>', W, H)
    h = bevel(m, 3) * 3
    col = shade(mat_bronze(sh, 51), normals(h, 1.5), metal=0.9, rough=0.35, env=0.7)
    save('divider', col, m, q=90)
    CSS.append(f'--divider: {css_url("divider")};')

# ----------------------------------------------------------------------------- sockets, orbs, banner, console
def socket(name, state, S=128):
    sh = (S, S)
    c = 16
    body = svgmask(f'<path fill="#fff" d="M{c} 0H{S-c}L{S} {c}V{S-c}L{S-c} {S}H{c}L0 {S-c}V{c}Z"/>', S, S)
    inner = svgmask(f'<path fill="#fff" d="M{c+2} 11H{S-c-2}L{S-11} {c+2}V{S-c-2}L{S-c-2} {S-11}H{c+2}L11 {S-c-2}V{c+2}Z"/>', S, S)
    stone = fit(acg('Rock030', size=256), S, S).mean(-1, keepdims=True) * np.array([0.16, 0.22, 0.3], np.float32)
    rimm = np.clip(body - inner, 0, 1)
    h = bevel(body, 6) * 5 - bevel(inner, 8, 'smooth') * 6
    n = normals(h, 1.5, fit(acg('Rock030', 'NormalGL', 256), S, S), 0.8)
    rimc = {'hover': 1.25, 'sel': 1.35, 'ready': 1.0, 'on': 1.5}.get(state, 1.0)
    alb = lerp(stone * 0.9, (mat_bronze(sh, 61) if state in ('hover', 'sel', 'on') else mat_steel(sh, 61)) * 0.9 * rimc, rimm[..., None])
    col = shade(alb, n, metal=0.6 + 0.3 * rimm, rough=0.5, ao=ao_of(h, 6, 0.6), env=0.45, amb=0.3)
    # well inner shadow from the top rim
    y = np.linspace(0, 1, S, dtype=np.float32)[:, None]
    col = col * (1 - inner * np.clip(1 - erode_steps(inner, 18) / 18, 0, 1) * 0.6)[..., None]
    glow = {'hover': '#e6c46c', 'sel': '#ffc84a', 'ready': '#5fe1ff', 'on': '#ffd9a0'}.get(state)
    if glow:
        e = np.clip(1 - erode_steps(inner, 22) / 22, 0, 1) * inner
        k = {'hover': 0.25, 'sel': 0.85, 'ready': 0.7, 'on': 1.0}[state]
        col = col + hexc(glow) * (e ** 1.5 * k + inner * 0.06 * k)[..., None]
        col = col + hexc(glow) * (rimm * 0.25 * k)[..., None]
    save(name, np.clip(col, 0, 1), body, q=90)

def tile_frame(name, state, S=96, B=20):
    """Square slot rim (9-slice, clear centre): cut corners, bevelled steel, gold when picked. The field shows through."""
    sh = (S, S); w = {'sel': 11}.get(state, 7)
    d = lambda i, c: f'M{i+c} {i}H{S-i-c}L{S-i} {i+c}V{S-i-c}L{S-i-c} {S-i}H{i+c}L{i} {S-i-c}V{i+c}Z'
    body = svgmask(f'<path fill="#fff" d="{d(0, 12)}"/>', S, S); inner = svgmask(f'<path fill="#fff" d="{d(w, 9)}"/>', S, S)
    rim = np.clip(body - inner, 0, 1); h = bevel(rim, max(2, w // 2)) * 4
    alb = mat_bronze(sh, 61) * {'sel': 1.5, 'hover': 1.1}[state] if state in ('sel', 'hover') else mat_steel(sh, 61) * 0.95
    if state == 'ready': alb = lerp(alb, hexc('#8ff2ff') * np.ones_like(alb), 0.85)
    col = shade(alb, normals(h, 1.4), metal=0.75, rough=0.35, env=0.7, amb=0.5)
    ins = np.clip(1 - erode_steps(inner, 12) / 12, 0, 1) * inner  # a soft dark lip, so the field sits below the rim
    glow = {'sel': '#ffe08a', 'ready': '#5fe9ff'}.get(state)
    under = hexc(glow) if glow else np.zeros(3, np.float32)
    edge = np.clip(blur(rim, 1) * 3, 0, 1) * inner
    rgb, a = over(under * np.ones(sh + (3,), np.float32), ins ** 1.5 * (0.75 if glow else 0.5), np.zeros(sh + (3,), np.float32), edge * 0.8)
    rgb, a = over(rgb, a, col, rim)
    save(name, rgb, a, q=92)
    CSS.append(f'--{name}: {css_url(name)}; --tile-slice: {B / S * 100:.3f}%;')

def bake_tileframes():
    for st in ('', 'hover', 'sel', 'ready'): tile_frame('tile' + (f'-{st}' if st else ''), st)

def bake_sockets():
    for st in ('', 'hover', 'sel', 'ready', 'on'):
        nm = 'socket' + (f'-{st}' if st else '')
        socket(nm, st)
        CSS.append(f'--{nm}: {css_url(nm)};')
    # round core socket
    S = 56; sh = (S, S)
    ring = svgmask(f'<circle cx="{S/2}" cy="{S/2}" r="{S/2-2}" fill="#fff"/>', S, S)
    well = svgmask(f'<circle cx="{S/2}" cy="{S/2}" r="{S/2-9}" fill="#fff"/>', S, S)
    h = bevel(ring, 5) * 4 - bevel(well, 6) * 4
    alb = lerp(np.full(sh + (3,), 0.05, np.float32), mat_bronze(sh, 71), np.clip(ring - well, 0, 1)[..., None])
    col = shade(alb, normals(h, 1.5), metal=0.85, rough=0.4, env=0.6)
    save('socket-round', col, ring, q=90)
    CSS.append(f'--socket-round: {css_url("socket-round")};')

def sphere_n(S, r):
    y, x = np.mgrid[0:S, 0:S].astype(np.float32)
    dx, dy = (x - S / 2 + 0.5) / r, (y - S / 2 + 0.5) / r
    q = dx * dx + dy * dy
    z = np.sqrt(np.clip(1 - q, 0, 1))
    return np.stack([dx, dy, z], -1), q

def bake_orbs():
    # housing: 1x 160px around a 116px orb
    S = 320; sh = (S, S); R0 = 116; c = S / 2
    teeth = ''.join(f'<rect x="{c-9}" y="{c-157}" width="18" height="24" rx="3" transform="rotate({i * 360 / 18} {c} {c})"/>' for i in range(18))
    gear = svgmask(f'<g fill="#fff">{teeth}<circle cx="{c}" cy="{c}" r="{R0 + 34}"/></g>', S, S)
    ring = svgmask(f'<circle cx="{c}" cy="{c}" r="{R0 + 26}" fill="#fff"/>', S, S)
    hole = svgmask(f'<circle cx="{c}" cy="{c}" r="{R0 + 2}" fill="#fff"/>', S, S)
    lip = svgmask(f'<circle cx="{c}" cy="{c}" r="{R0 + 8}" fill="#fff"/>', S, S)
    ringm = np.clip(ring - lip, 0, 1)
    h = bevel(gear, 6) * 4 + bevel(ring, 8) * 4 - (lip - hole) * 1.5
    rv = np.zeros(sh, np.float32)
    for i in range(8):
        a = (i + 0.5) * math.pi / 4
        rv = np.maximum(rv, dome(sh, c + math.cos(a) * (R0 + 17), c + math.sin(a) * (R0 + 17), 7))
    h += rv * 6
    iron, hm = mat_iron(S, 81)
    alb = lerp(iron * 0.8, mat_bronze(sh, 83), np.clip(ringm + rv, 0, 1)[..., None])
    alb = lerp(alb, np.full(sh + (3,), 0.04, np.float32), np.clip(lip - hole, 0, 1)[..., None])
    col = shade(alb, normals(h + hm * 0.3 * (1 - ringm), 1.6), metal=0.85, rough=0.38, ao=ao_of(h, 5, 0.4), env=0.6)
    a = np.clip(gear - hole, 0, 1)
    save('orb-housing', col, a, q=90)
    # glass, liquid and empty interior: 1x 116px
    S = 232; r = S / 2 - 1
    n, q = sphere_n(S, r)
    inside = np.clip((1 - q) * r / 1.5, 0, 1)
    spec = np.clip(n @ HALF, 0, 1) ** 60 * 1.2
    y, x = np.mgrid[0:S, 0:S].astype(np.float32)
    turn = np.cos(np.arctan2(S * 0.46 - y, x - S * 0.42) - math.radians(118))  # 1 in the middle of the streak: it fades out both ways, no cut ends
    arc = np.exp(-((np.sqrt((x - S * 0.42) ** 2 + (y - S * 0.46) ** 2) - S * 0.36) / (S * 0.025)) ** 2) * np.clip((turn - 0.5) / 0.4, 0, 1) ** 2 * 0.55
    fres = np.clip(q, 0, 1) ** 3 * 0.35
    bounce = np.exp(-(((x - S * 0.62) / (S * 0.18)) ** 2 + ((y - S * 0.84) / (S * 0.06)) ** 2)) * 0.25
    ga = np.clip(spec + arc + fres + bounce, 0, 1) * inside
    dark = (np.clip(q, 0, 1) ** 2 * 0.6) * inside
    rgb, a = over(np.zeros((S, S, 3), np.float32), dark, np.ones((S, S, 3), np.float32), ga)
    save('orb-glass', rgb, a, q=90)
    swirl = fbm((S, S), 14, 4, 91) * 0.5 + 0.5
    lit = np.clip(n[..., 2], 0, 1) ** 0.8
    for nm, stops in (('heart', [(0, '#1a0202'), (0.35, '#5a0a06'), (0.6, '#8e1b1b'), (0.84, '#c8371c'), (1, '#ff9a5a')]),
                      ('mana', [(0, '#040a1a'), (0.35, '#0f2a56'), (0.6, '#18498c'), (0.84, '#2474bc'), (1, '#7fdcff')])):
        t = lit * 0.55 + (y / S) * 0.25 + swirl * 0.35 - 0.05
        col = grad(t, stops)
        if nm == 'mana':
            col = lerp(col, hexc('#8a3cff') * col.mean(-1, keepdims=True) * 2, (np.clip(fbm((S, S), 20, 3, 93), 0, 1) * 0.5)[..., None])
        save(f'orb-liq-{nm}', col, inside, q=88)
    col = grad(lit * 0.3 + swirl * 0.15, [(0, '#030203'), (1, '#1c1418')])
    save('orb-empty', col, inside, q=88)
    for k in ('orb-housing', 'orb-glass', 'orb-liq-heart', 'orb-liq-mana', 'orb-empty'):
        CSS.append(f'--{k}: {css_url(k)};')

def bake_banner():
    # cloth: 9-slice with swallowtail; 1x 260 x 140, slice 22 top/sides, 52 bottom
    W, H = 520, 280
    sh = (H, W)
    cloth = acg('Fabric026', size=512)
    cl = fit(cloth, H, W)
    shape = svgmask(f'<path fill="#fff" d="M0 0H{W}V{H}L{W/2} {H-80}L0 {H}Z"/>', W, H)
    trim = svgmask(f'<path fill="none" stroke="#fff" stroke-width="7" d="M16 6V{H-34}L{W/2} {H-104}L{W-16} {H-34}V6"/>', W, H)
    x = np.linspace(0, 1, W, dtype=np.float32)[None, :]
    folds = np.sin(x * math.pi * 7) * 0.5 + np.sin(x * math.pi * 3 + 1) * 0.5
    h = folds * 6 * np.ones((H, 1), np.float32) + bevel(trim, 3) * 3
    n = normals(h, 1.2, fit(acg('Fabric026', 'NormalGL', 512), H, W), 1.5)
    base = lerp(hexc('#3a0604'), hexc('#7a1410'), cl.mean(-1, keepdims=True) * 1.8)
    alb = lerp(base, mat_bronze(sh, 101) * 1.15, trim[..., None])
    col = shade(alb, n, metal=0.6 * trim, rough=0.7, amb=0.4, env=0.4)
    yy = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    col = col * (1 - np.exp(-yy * 18)[..., None] * 0.55)  # shadow under the rod
    save('banner', col, shape, q=88)
    CSS.append(f'--banner: {css_url("banner")}; --banner-slice: {44 / H * 100:.2f}% {44 / W * 100:.2f}% {110 / H * 100:.2f}%;')
    # rod with finials (9-slice horizontally)
    W, H = 600, 40
    sh = (H, W)
    m = svgmask(f'<rect x="24" y="12" width="{W-48}" height="16" rx="8" fill="#fff"/>'
                f'<circle cx="18" cy="20" r="16" fill="#fff"/><circle cx="{W-18}" cy="20" r="16" fill="#fff"/>'
                f'<path d="M2 20 L-8 20" stroke="#fff"/>', W, H)
    h = bevel(m, 8) * 6
    col = shade(mat_bronze(sh, 103), normals(h, 1.5), metal=0.9, rough=0.3, env=0.7)
    save('rod', col, m, q=90)
    CSS.append(f'--rod: {css_url("rod")};')

def bake_console():
    W, H = 1040, 176
    sh = (H, W)
    body = svgmask(f'<path fill="#fff" d="M0 40 L44 0 H{W-44} L{W} 40 V{H} H0Z"/>', W, H)
    trim = svgmask(f'<path fill="none" stroke="#fff" stroke-width="9" d="M6 44 L48 6 H{W-48} L{W-6} 44"/>', W, H)
    stone = fit(acg('Rock030', size=512), H, W).mean(-1, keepdims=True) * np.array([0.44, 0.44, 0.45], np.float32)
    h = bevel(body, 10) * 5 + bevel(trim, 4) * 4
    rv = np.zeros(sh, np.float32)
    for cx in list(range(80, W - 60, 120)):
        rv = np.maximum(rv, dome(sh, cx, 6, 5.5))
    h += rv * 5
    n = normals(h, 1.4, fit(acg('Rock030', 'NormalGL', 512), H, W), 1.3)
    metal = np.clip(trim + rv, 0, 1)
    alb = lerp(stone, mat_steel(sh, 111), metal[..., None])
    col = shade(alb, n, metal=0.85 * metal, rough=0.55, ao=ao_of(h, 6, 0.4), env=0.55, amb=0.32)
    yy = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    col = col * (1 - yy * 0.45)[..., None]
    save('console', col, body, q=88)
    CSS.append(f'--console: {css_url("console")}; --console-slice: {60 / H * 100:.2f}% {90 / W * 100:.2f}% 10%;')

def bake_gems():
    S = 64
    cols = ['#9c9c9c', '#4a6cff', '#a45cff', '#ff8a1e']  # common, rare, epic (violet), legendary
    facets = svgmask(f'<path fill="#fff" d="M{S/2} 4 L{S-6} {S/2} L{S/2} {S-4} L6 {S/2}Z"/>', S, S)
    y, x = np.mgrid[0:S, 0:S].astype(np.float32)
    # faceted height: pyramid with a table
    h = np.minimum(1 - (np.abs(x - S / 2) + np.abs(y - S / 2)) / (S / 2 - 4), 0.55) * 14 * facets
    setting = svgmask(f'<path fill="#fff" d="M{S/2} 0 L{S} {S/2} L{S/2} {S} L0 {S/2}Z"/>', S, S)
    hs = bevel(setting, 3) * 3
    for i, cc in enumerate(cols):
        alb = lerp(mat_bronze((S, S), 7), hexc(cc) * np.ones((S, S, 3), np.float32), facets[..., None])
        col = shade(alb, normals(np.maximum(h, hs * (1 - facets)), 1), metal=0.4 + 0.5 * (1 - facets), rough=0.12, env=0.8, amb=0.4)
        save(f'gem-{i}', col, setting, q=92)
    CSS.append(' '.join(f'--gem-{i}: {css_url(f"gem-{i}")};' for i in range(4)))

def bake_cursor():
    for nm, tip in (('cursor', None), ('cursor-act', '#ff8a2a')):
        S = 64
        m = svgmask('<path fill="#fff" d="M4 3 L4 46 L15 36 L23 56 L31 52 L23 33 L38 33Z"/>', S, S)
        out = np.clip(blur(m, 1.5) * 3, 0, 1)
        h = bevel(m, 4) * 4
        alb = mat_bronze((S, S), 121) * 1.1
        if tip:
            y = np.mgrid[0:S, 0:S][0].astype(np.float32)
            alb = lerp(alb, hexc(tip) * 1.2 * np.ones_like(alb), (np.clip(1 - y / 22, 0, 1) ** 1.5)[..., None])
        col = shade(alb, normals(h, 1.5), metal=0.9, rough=0.3, env=0.8)
        rgb, a = over(np.zeros((S, S, 3), np.float32), out, col, m)
        save(nm, rgb, a, png=True)
    CSS.append(f'--cursor: url("/assets/ui/cursor.png") 2 2, auto; --cursor-act: url("/assets/ui/cursor-act.png") 2 2, pointer;')

def bake_smoke():
    W, H = 512, 96
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    e = np.exp(-(((x - W / 2) / (W * 0.36)) ** 4 + ((y - H / 2) / (H * 0.3)) ** 2))
    d = np.maximum(abs(x - (W - 1) / 2) / (W / 2 - 3), abs(y - (H - 1) / 2) / (H / 2 - 3))  # nothing left at the border, or a banner shows a box
    a = np.clip(e * (0.8 + fbm((H, W), 10, 3, 141) * 0.35), 0, 0.88) * np.clip((1 - d) / 0.35, 0, 1) ** 1.5
    rgb = np.dstack([np.full((H, W), v, np.float32) for v in (0.02, 0.035, 0.05)])
    save('smoke', rgb, a, q=85)
    CSS.append(f'--smoke: {css_url("smoke")};')

def bake_maps(S=400):
    """Battlefield pictures from tools/ui/maps.mts (MAPS=<its folder>): each land has its own colour, and the roads are what you see first."""
    src = os.environ.get('MAPS', '/tmp/maps'); os.makedirs(os.path.join(OUT, 'maps'), exist_ok=True)
    LAND = [('#5f7a34', '#2c4420'), ('#a8703a', '#5a3018'), ('#8fa6b8', '#48596c'), ('#4a7f78', '#1d4142'), ('#7a5a92', '#3a2850'), ('#b08a3c', '#5c4218'), ('#9a4a3c', '#4c1f1c'), ('#6c8a5c', '#2f4a3c')]
    y, x = np.mgrid[0:S, 0:S].astype(np.float32); vig = 1 - np.clip(np.hypot(x / S - 0.5, y / S - 0.5) / 0.75, 0, 1) ** 3 * 0.6
    for n, (hi, lo) in enumerate(LAND):
        d = np.asarray(Image.open(os.path.join(src, f'map-{n}.png')).convert('RGB'), np.float32) / 255; j = json.load(open(os.path.join(src, f'map-{n}.json')))
        h = blur(d[..., 0], 1.5); road = np.clip(blur(d[..., 1], 1.2) * 1.5, 0, 1); chasm = blur(d[..., 2], 1)
        lit = 0.55 + 0.75 * np.clip(normals(h, 26) @ LIGHT, 0, 1)
        col = lerp(hexc(lo), hexc(hi), np.clip(h * 1.5 - 0.35 + fbm((S, S), 12, 4, n) * 0.35, 0, 1)[..., None])
        wood = np.clip((fbm((S, S), 5, 3, 40 + n) - 0.12) * 6, 0, 1) * (1 - np.clip(blur(d[..., 1], 6) * 4, 0, 1)) * (1 - chasm)
        col = lerp(col, hexc(lo) * 0.55, (wood * 0.75)[..., None]) * lit[..., None]
        glow = blur(d[..., 2], 9); col = lerp(col, hexc('#120a26') + hexc('#6a3cff') * (0.25 + 0.5 * np.clip(fbm((S, S), 16, 3, 9), 0, 1))[..., None], chasm[..., None]); col = col + hexc('#5a34d8') * (glow * (1 - chasm) * 0.35)[..., None]
        edge = np.clip(blur(d[..., 1], 5) * 2.6, 0, 1) * (1 - road); col = col * (1 - edge * 0.75)[..., None]
        col = lerp(col, hexc('#ffe6ae') * (0.86 + 0.12 * lit)[..., None], road[..., None])
        im = Image.fromarray((np.clip(col * vig[..., None], 0, 1) * 255).astype(np.uint8)).resize((S * 2, S * 2), Image.LANCZOS)
        from PIL import ImageDraw
        dr = ImageDraw.Draw(im)
        for p in j.get('decks', []):  # a road over another one: dark walls beside it, so it lies on top
            for w, c in ((52, '#1c100a'), (34, '#fff0c8')):
                dr.line([(a * 2, b * 2) for a, b in p], fill=c, width=w, joint='curve')
        for p in j['paths']:  # arrowheads down each road
            acc = 0
            for a, b in zip(p, p[1:]):
                L = math.hypot(b[0] - a[0], b[1] - a[1]); acc += L
                if acc > 46 and L > 0:
                    acc = 0; ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L; cx, cy = b[0] * 2, b[1] * 2
                    dr.polygon([(cx + ux * 13, cy + uy * 13), (cx - ux * 9 - uy * 11, cy - uy * 9 + ux * 11), (cx - ux * 9 + uy * 11, cy - uy * 9 - ux * 11)], fill='#7a2410')
        for a, b in j['spawns']:
            a, b = min(max(a * 2, 34), S * 2 - 34), min(max(b * 2, 34), S * 2 - 34); dr.ellipse([a - 26, b - 26, a + 26, b + 26], fill='#c81e14', outline='#12060a', width=6); dr.ellipse([a - 9, b - 9, a + 9, b + 9], fill='#ffd9c0')
        a, b = j['gate']; a = min(max(a * 2, 40), S * 2 - 40); b = min(max(b * 2, 44), S * 2 - 44)
        dr.polygon([(a - 34, b + 28), (a - 34, b - 22), (a - 20, b - 22), (a - 20, b - 10), (a - 7, b - 10), (a - 7, b - 30), (a + 7, b - 30), (a + 7, b - 10), (a + 20, b - 10), (a + 20, b - 22), (a + 34, b - 22), (a + 34, b + 28)], fill='#ffcf3a', outline='#140a04', width=6)
        im = im.resize((S, S), Image.LANCZOS); save(f'map-{n}', np.asarray(im, np.float32) / 255, q=80, sub='maps')

def bake_vignette():
    S = 512
    y, x = np.mgrid[0:S, 0:S].astype(np.float32) / S - 0.5
    d = np.sqrt(x * x + y * y) / 0.707
    a = np.clip(0.62 + d ** 1.6 * 0.4, 0, 0.96) + fbm((S, S), 30, 3, 131) * 0.04
    rgb = np.dstack([np.full((S, S), v, np.float32) for v in (0.015, 0.03, 0.05)])
    save('vignette', rgb, a, q=85)
    CSS.append(f'--vignette: {css_url("vignette")};')


# ----------------------------------------------------------------------------- reward cards (src/ui/reward.ts)
TIER_COL = ['#c4b8a4', '#4f86ff', '#b45cff', '#ffb02a']   # common bronze, rare blue, epic violet, legendary gold

def mat_tier(shape, tier, seed):
    """Frame metal per rarity: pewter, brushed steel, blackened gunmetal, polished gold."""
    hh, ww = shape
    if tier == 0:
        return grad(0.5 + fbm(shape, 14, 4, seed) * 0.3, [(0, '#3a342d'), (0.5, '#7d7365'), (1, '#b3a894')]) * 0.8, dict(metal=0.7, rough=0.6, env=0.4)
    streak = np.repeat(fbm((hh, 1), 2, 2, seed), ww, 1) * 0.5 + fbm(shape, 20, 3, seed + 1) * 0.5
    if tier == 1:
        col = grad(0.55 + streak * 0.35, [(0, '#272c34'), (0.45, '#6b7584'), (0.8, '#b8c2d2'), (1, '#e8eef8')])
        return col, dict(metal=0.95, rough=0.3, env=0.75)
    if tier == 2:
        col = grad(0.5 + streak * 0.35, [(0, '#141018'), (0.5, '#3a3242'), (0.85, '#6e5f80'), (1, '#a898c0')])
        return col, dict(metal=0.95, rough=0.28, env=0.7)
    col = grad(0.6 + streak * 0.3, [(0, '#4a2c06'), (0.35, '#9a6414'), (0.65, '#e0a83a'), (0.85, '#ffd879'), (1, '#fff3c8')])
    return col, dict(metal=1.0, rough=0.18, env=0.95)

def gem_at(sh, cx, cy, r, colour):
    """Cabochon gem: dome height, albedo colour and a mask."""
    d = dome(sh, cx, cy, r)
    return d, (d > 0).astype(np.float32), hexc(colour)

def card_frame(tier, S=320, B=84):
    """Rarity card frame. More metal and ornament per tier: rivets, filigree, enamel inlay band, corner gems."""
    sh = (S, S)
    outer = svgmask(f'<path fill-rule="evenodd" fill="#fff" d="M3 3H{S-3}V{S-3}H3Z M16 16V{S-16}H{S-16}V16Z"/>', S, S)
    inner = svgmask(f'<path fill="none" stroke="#fff" stroke-width="{3.5 + tier * 0.8}" d="M30 {B+10} V{S-30} H{S-30} V{B+10} '
                    f'Q{S-30} 30 {S-B-10} 30 H{B+10} Q30 30 30 {B+10}Z"/>', S, S)
    band = svgmask(f'<path fill-rule="evenodd" fill="#fff" d="M18 18H{S-18}V{S-18}H18Z M25 25V{S-25}H{S-25}V25Z"/>', S, S) if tier else np.zeros(sh, np.float32)
    orn = np.zeros(sh, np.float32)
    if tier:
        corner = filigree_corner(B + (12 if tier == 3 else 0))
        orn = svgmask(''.join(f'<g transform="translate({tx} {ty}) scale({sx} {sy})">{corner}</g>'
                              for tx, ty, sx, sy in ((0, 0, 1, 1), (S, 0, -1, 1), (0, S, 1, -1), (S, S, -1, -1))), S, S)
    if tier == 3:  # second, outer gilt rail and leaf sprigs along the corners
        outer = np.clip(outer + svgmask(f'<path fill-rule="evenodd" fill="#fff" d="M0 0H{S}V{S}H0Z M5 5V{S-5}H{S-5}V5Z"/>', S, S), 0, 1)
        leaves = ''.join(f'<ellipse cx="{x}" cy="{y}" rx="7" ry="3" transform="rotate({a} {x} {y})"/>'
                         for x, y, a in ((62, 40, -30), (78, 34, -20), (40, 62, -60), (34, 78, -70)))
        orn = np.clip(orn + svgmask(''.join(f'<g fill="#fff" transform="translate({tx} {ty}) scale({sx} {sy})">{leaves}</g>'
                                            for tx, ty, sx, sy in ((0, 0, 1, 1), (S, 0, -1, 1), (0, S, 1, -1), (S, S, -1, -1))), S, S), 0, 1)
    metal = np.clip(outer + inner + orn, 0, 1)
    h = bevel(outer, 4) * 3.5 + bevel(inner, 2) * 2 + bevel(orn, 3) * 3.5
    rv = np.zeros(sh, np.float32)
    if tier == 0:  # plain iron rivets at the corners
        for cx, cy in ((10, 10), (S - 10, 10), (10, S - 10), (S - 10, S - 10)):
            rv = np.maximum(rv, dome(sh, cx, cy, 5))
    alb, kw = mat_tier(sh, tier, 12 + tier)
    # enamel inlay band in the tier colour (glassy, darker at the edges)
    enamel = hexc(TIER_COL[tier]) * (0.55 + 0.45 * (fbm(sh, 8, 3, 40 + tier) * 0.5 + 0.5))[..., None]
    h = h + bevel(band, 2) * 1.2 + rv * 3
    gems = np.zeros(sh, np.float32); galb = np.zeros(sh + (3,), np.float32)
    if tier >= 1:
        r = 6 + tier * 1.5
        for cx, cy in ((10, 10), (S - 10, 10), (10, S - 10), (S - 10, S - 10)):
            d, m, c = gem_at(sh, cx, cy, r, TIER_COL[tier])
            h = np.maximum(h, d * 5); gems = np.maximum(gems, m); galb = np.where(m[..., None] > 0, c * (0.35 + 0.65 * d[..., None]), galb)
    n = normals(h, 1.6)
    body = np.clip(metal + rv, 0, 1)
    col = shade(alb, n, ao=ao_of(h, 3, 0.5), **kw)
    ecol = shade(enamel, n, metal=0.1, rough=0.12, env=0.5, amb=0.5)
    gcol = shade(galb, n, metal=0.2, rough=0.08, env=0.9, amb=0.55)
    rgb, a = over(np.zeros(sh + (3,), np.float32), blur(np.clip(body + band, 0, 1), 4) * 0.8, ecol, band * (1 - body))
    rgb, a = over(rgb, a, col, body)
    rgb, a = over(rgb, a, gcol, gems)
    name = f'card-r{tier}'
    save(name, rgb, a, q=90)
    CSS.append(f'--{name}: {css_url(name)};' + (f' --card-slice: {B / S * 100:.3f}%;' if tier == 1 else ''))

def card_back(W=480, H=760):
    """Face-down card: blackened leather, iron rails, filigree corners, an embossed bronze Foundry seal."""
    sh = (H, W)
    lc = fit(acg('Leather037', size=512), H, W)
    base = lerp(hexc('#140c0a'), hexc('#2e1c14'), lc.mean(-1, keepdims=True) * 1.4)
    rails = svgmask(f'<path fill-rule="evenodd" fill="#fff" d="M4 4H{W-4}V{H-4}H4Z M20 20V{H-20}H{W-20}V20Z"/>'
                    f'<path fill="none" stroke="#fff" stroke-width="3" d="M36 36H{W-36}V{H-36}H36Z"/>', W, H)
    corner = filigree_corner(110)
    orn = svgmask(''.join(f'<g transform="translate({tx} {ty}) scale({sx} {sy})">{corner}</g>'
                          for tx, ty, sx, sy in ((0, 0, 1, 1), (W, 0, -1, 1), (0, H, 1, -1), (W, H, -1, -1))), W, H)
    cx, cy = W / 2, H / 2
    star = ' '.join(f'{cx + math.cos(a) * rr:.1f},{cy + math.sin(a) * rr:.1f}'
                    for k in range(16) for a, rr in [(k * math.pi / 8 - math.pi / 2, 150 if k % 2 == 0 else 96)])
    seal = svgmask(f'<circle cx="{cx}" cy="{cy}" r="118" fill="none" stroke="#fff" stroke-width="10"/>'
                   f'<circle cx="{cx}" cy="{cy}" r="96" fill="none" stroke="#fff" stroke-width="3"/>'
                   f'<polygon points="{star}" fill="none" stroke="#fff" stroke-width="4"/>'
                   + ''.join(f'<circle cx="{cx + math.cos(k * math.pi / 4) * 107:.1f}" cy="{cy + math.sin(k * math.pi / 4) * 107:.1f}" r="5" fill="#fff"/>' for k in range(8)), W, H)
    # the anvil glyph from game-icons (lorc/anvil) in the middle of the seal
    src = open(os.path.join(gameicons(), 'lorc', 'anvil.svg')).read().replace('<path d="M0 0h512v512H0z"/>', '')
    p = os.path.join(TMP, 'anvil'); open(p + '.svg', 'w').write(src)
    rasterize([{'in': p + '.svg', 'out': p + '.png', 'w': 140, 'h': 140}])
    g = np.asarray(Image.open(p + '.png').convert('RGBA'), np.float32)[..., 3] / 255
    glyph = np.zeros(sh, np.float32); glyph[int(cy) - 70:int(cy) + 70, int(cx) - 70:int(cx) + 70] = g
    metal = np.clip(rails + orn + seal + glyph, 0, 1)
    h = bevel(rails, 4) * 3 + bevel(orn, 3) * 3 + bevel(seal, 3) * 3 + bevel(glyph, 3) * 4
    hl = fbm(sh, 2, 2, 77) * 0.3
    n = normals(h + hl * (1 - metal), 1.5, fit(acg('Leather037', 'NormalGL', 512), H, W), 1.2)
    alb = lerp(base, mat_bronze(sh, 91), metal[..., None])
    col = shade(alb, n, metal=0.9 * metal, rough=0.4, ao=ao_of(h, 4, 0.5), env=0.65, amb=0.42)
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    vig = 1 - np.clip(np.sqrt(((x - cx) / W) ** 2 + ((y - cy) / H) ** 2) / 0.7, 0, 1) ** 2 * 0.45
    save('card-back', col * vig[..., None], q=88)
    CSS.append(f'--card-back: {css_url("card-back")};')

def foil_mask(S=256):
    """Tileable holo foil: diagonal interference bands plus glitter, as alpha (mask-image for sheen layers)."""
    y, x = np.mgrid[0:S, 0:S].astype(np.float32) / S
    warp = fbm((S, S), 24, 3, 700)
    bands = np.sin((x + y) * math.pi * 2 * 6 + warp * 5) * 0.5 + 0.5
    glit = (RNG.random((S, S)) > 0.985).astype(np.float32)
    glit = np.clip(blur(glit, 0.7, True) * 5, 0, 1)
    a = np.clip(bands * 0.55 + glit * 0.9 + (fbm((S, S), 6, 3, 701, True) * 0.5 + 0.5) * 0.25, 0, 1)
    save('foil', np.ones((S, S, 3), np.float32), a, q=90)
    CSS.append(f'--foil: {css_url("foil")};')

def burn_sheet(N=10, W=160, H=240):
    """Dissolve flipbook: N frames of a card-shaped noise mask eaten away, plus the matching ember edge (glow band)."""
    sh = (H, W)
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    nz = fbm(sh, 22, 4, 800) * 0.5 + 0.5
    nz = nz * 0.75 + (1 - y / H) * 0.0 + (np.abs(x / W - 0.5) + np.abs(y / H - 0.5)) * 0.25  # edges go first
    nz = (np.argsort(np.argsort(nz.ravel())).reshape(sh) / nz.size).astype(np.float32)  # equalised: area eaten grows linearly
    keep = np.zeros((H, W * N), np.float32); edge = np.zeros((H, W * N), np.float32)
    for k in range(N):
        t = k / (N - 1)
        keep[:, k * W:(k + 1) * W] = np.clip((nz - t) * 40, 0, 1) if k else 1
        edge[:, k * W:(k + 1) * W] = np.exp(-((nz - t) / 0.035) ** 2) * (k > 0) * (k < N - 1)
    save('burn-mask', np.ones((H, W * N, 3), np.float32), keep, q=90)
    ember = grad(edge, [(0, '#3a0800'), (0.5, '#ff5a10'), (1, '#ffe0a0')])
    save('burn-edge', ember, np.clip(edge * 1.2, 0, 1), q=90)
    CSS.append(f'--burn-mask: {css_url("burn-mask")}; --burn-edge: {css_url("burn-edge")}; --burn-frames: {N};')

def god_rays(S=512):
    """Soft gold god rays (screen-blended and slowly rotated behind legendary cards and the evolution reveal)."""
    y, x = np.mgrid[0:S, 0:S].astype(np.float32)
    dx, dy = (x - S / 2) / (S / 2), (y - S / 2) / (S / 2)
    r = np.sqrt(dx * dx + dy * dy); ang = np.arctan2(dy, dx)
    rays = np.zeros((S, S), np.float32)
    rng = np.random.default_rng(901)
    for k in range(22):  # uneven beams: random width, length and strength
        a0 = rng.random() * 2 * math.pi; w = 0.04 + rng.random() * 0.1; ln = 0.8 + rng.random() * 0.2
        d = np.angle(np.exp(1j * (ang - a0)))
        rays += np.exp(-(d / w) ** 2) * (0.5 + rng.random() * 0.5) * np.clip(1 - r / ln, 0, 1) ** 0.8
    a = np.clip(rays * 1.1 + np.exp(-r * r / 0.12) * 0.6, 0, 1) * np.clip(1 - r, 0, 1) ** 0.4
    col = grad(np.clip(1 - r, 0, 1), [(0, '#ff8a1e'), (0.6, '#ffc94a'), (1, '#fff4d0')])
    save('rays', col, a, q=86)
    CSS.append(f'--rays: {css_url("rays")};')

# ---- full card faces: one composed bitmap per tier (silhouette, crest, art hole, name banner, text well, rarity plate).
# Layout in 2x px. The card box is CW x CH at (CX, CY) inside the sheet; reward.css mirrors these numbers at 1x.
CW, CH, CX, CY, SW, SH = 528, 872, 92, 140, 712, 1064

def glyph(path, size, flip=False, rot=0):
    """game-icons silhouette as a (size, size) mask."""
    src = open(os.path.join(gameicons(), path)).read().replace('<path d="M0 0h512v512H0z"/>', '')
    _n[0] += 1
    p = os.path.join(TMP, f'g{_n[0]}'); open(p + '.svg', 'w').write(src)
    rasterize([{'in': p + '.svg', 'out': p + '.png', 'w': size, 'h': size}])
    im = Image.open(p + '.png').convert('RGBA').split()[3]
    if flip: im = im.transpose(Image.FLIP_LEFT_RIGHT)
    if rot: im = im.rotate(rot, Image.BICUBIC)
    return np.asarray(im, np.float32) / 255

def stamp(dst, m, cx, cy):
    """max-blend mask m into dst, centred on (cx, cy), clipped to the sheet."""
    h, w = m.shape; x0, y0 = int(cx - w / 2), int(cy - h / 2)
    ya, yb, xa, xb = max(0, y0), min(dst.shape[0], y0 + h), max(0, x0), min(dst.shape[1], x0 + w)
    dst[ya:yb, xa:xb] = np.maximum(dst[ya:yb, xa:xb], m[ya - y0:yb - y0, xa - x0:xb - x0])
    return dst

def crest(tier, sh, cx, cy, k=1.0):
    """What breaks the silhouette above the card: horned caps (rare), bat wings (epic), twin dragon heads on feathered wings (legendary)."""
    back = np.zeros(sh, np.float32); front = np.zeros(sh, np.float32)
    if tier == 1:
        for sx in (-1, 1): stamp(back, glyph('lorc/curly-wing.svg', int(120 * k), sx > 0), cx + sx * 74 * k, cy + 6 * k)
    if tier == 2:
        for sx in (-1, 1): stamp(back, glyph('lorc/bat-wing.svg', int(176 * k), sx > 0), cx + sx * 104 * k, cy - 4 * k)
    if tier == 3:
        for sx in (-1, 1):
            stamp(back, glyph('lorc/feathered-wing.svg', int(216 * k), sx > 0), cx + sx * 168 * k, cy - 12 * k)
            stamp(front, glyph('lorc/dragon-head.svg', int(150 * k), sx < 0), cx + sx * 84 * k, cy + 2 * k)
    return back, front

def faceted(sh, cx, cy, rx, ry, colour):
    """A cut gem: stepped facets around a flat table, lit like glass, with its mask."""
    y, x = np.mgrid[0:sh[0], 0:sh[1]].astype(np.float32)
    u, v = (x - cx) / rx, (y - cy) / ry
    q = np.maximum(np.abs(u) * 0.92 + np.abs(v) * 0.52, np.maximum(np.abs(u) * 0.3 + np.abs(v), np.abs(u)))
    m = np.clip((1 - q) * min(rx, ry) * 0.8, 0, 1)
    h = np.minimum(np.clip(1 - q, 0, 1), 0.42) * min(rx, ry) * 1.1
    n = normals(h, 1.0)
    c = hexc(colour)
    glow = np.clip(1 - (u * u + (v - 0.45) ** 2) / 0.8, 0, 1)[..., None]  # light pooling at the bottom, like a real stone
    base = c * 0.4 + c * glow * 1.1 + np.clip(glow - 0.55, 0, 1) * 0.7
    col = shade(base, n, metal=0.1, rough=0.04, env=0.8, amb=0.6)
    tb = np.clip(1 - ((u + 0.28) ** 2 / 0.05 + (v + 0.42) ** 2 / 0.02), 0, 1)[..., None]
    return np.clip(col + tb * 0.85, 0, 1), m

def metal_layer(rgb, a, mask, height, tier, seed, strength=1.6, dark=1.0, sh_r=7):
    """shade a metal shape and lay it over the sheet with its own contact shadow."""
    shp = mask.shape
    alb, kw = mat_tier(shp, tier, seed)
    if tier == 2: alb = np.clip(alb * hexc('#e6c2ff') * 2.1 + 0.05, 0, 1)  # the big card reads better in bright amethyst steel
    if tier == 0: alb = alb * 1.35
    n = normals(height, strength)
    col = shade(alb * dark, n, ao=ao_of(height, 5, 0.35), **kw)
    sd = np.clip(blur(np.roll(mask, 6, 0), sh_r) * 1.1, 0, 1) * 0.75
    rgb, a = over(rgb, a, np.zeros(shp + (3,), np.float32) + hexc('#050304'), sd)
    return over(rgb, a, col, np.clip(mask, 0, 1))

FACE_BODY = ['#1c1511', '#0d1830', '#1f0c33', '#3a0f0a']   # the text well: burnt leather, night blue, amethyst, oxblood

def card_full(tier):
    sh = (SH, SW)
    X0, Y0, X1, Y1 = CX, CY, CX + CW, CY + CH
    mid = SW / 2
    y, x = np.mgrid[0:SH, 0:SW].astype(np.float32)
    # ---- outline: clipped corners, then shoulders and a pointed foot that grow with the tier
    c = 26
    foot = [0, 14, 24, 34][tier]
    out_d = f'M{X0+c} {Y0} H{X1-c} L{X1} {Y0+c} V{Y1-c} L{X1-c} {Y1} H{mid+90} L{mid} {Y1+foot} L{mid-90} {Y1} H{X0+c} L{X0} {Y1-c} V{Y0+c}Z'
    outline = svgmask(f'<path fill="#fff" d="{out_d}"/>', SW, SH)
    rim_w = [20, 22, 24, 28][tier]
    d_in = erode_steps(outline, rim_w + 4)
    rim = np.clip(rim_w - d_in, 0, 1) * outline
    # ---- art hole (transparent) with an arched top, and its moulding
    ax0, ax1, ay0, ay1 = X0 + 34, X1 - 34, Y0 + 36, Y0 + 432
    arch = lambda g: (f'M{ax0-g} {ay1+g} V{ay0+88} Q{ax0-g} {ay0-g} {ax0+110} {ay0-g} H{ax1-110} Q{ax1+g} {ay0-g} {ax1+g} {ay0+88} V{ay1+g}Z')
    hole = svgmask(f'<path fill="#fff" d="{arch(0)}"/>', SW, SH)
    mould = np.clip(svgmask(f'<path fill="#fff" d="{arch(11 + tier * 2)}"/>', SW, SH) - hole, 0, 1)
    # ---- face: a slab of tier-tinted stone; the text well is sunk into it
    st = fit(acg('Rock030', size=512), SH, SW).mean(-1, keepdims=True)
    bodyc = hexc(FACE_BODY[tier])
    face = bodyc * (0.75 + st * 0.9)
    tx0, tx1, ty0, ty1 = X0 + 34, X1 - 34, Y0 + 470, Y0 + 806
    well = svgmask(f'<path fill="#fff" d="M{tx0+16} {ty0} H{tx1-16} L{tx1} {ty0+16} V{ty1-16} L{tx1-16} {ty1} H{tx0+16} L{tx0} {ty1-16} V{ty0+16}Z"/>', SW, SH)
    n0 = normals(-bevel(well, 7) * 6, 1.2, fit(acg('Rock030', 'NormalGL', 512), SH, SW), 0.55)
    face = shade(face, n0, metal=0.0, rough=0.7, amb=0.5)
    glowc = hexc(TIER_COL[tier])
    pool = np.exp(-(((x - mid) / 230) ** 2 + ((y - ty0) / 150) ** 2))[..., None]
    face = face * (1 - well[..., None] * 0.35) + well[..., None] * pool * glowc * [0.05, 0.14, 0.17, 0.2][tier]
    if tier == 3:  # damask in the oxblood: tiled laurels, barely lit gold
        dm = np.zeros(sh, np.float32); g = glyph('lorc/laurels.svg', 78)
        for r in range(5):
            for k in range(6): stamp(dm, g, tx0 + 20 + k * 88 + (44 if r % 2 else 0), ty0 + 30 + r * 76)
        face = face + (dm * well * 0.13)[..., None] * hexc('#ffb84a')
    if tier == 2:  # runic circle etched into the amethyst
        rg = svgmask(''.join(f'<circle cx="{mid}" cy="{(ty0+ty1)/2}" r="{r}" fill="none" stroke="#fff" stroke-width="{w}"/>' for r, w in ((150, 3), (138, 1.5), (96, 2)))
                     + ''.join(f'<path d="M{mid+math.cos(a)*138:.1f} {(ty0+ty1)/2+math.sin(a)*138:.1f}L{mid+math.cos(a+2.0944)*138:.1f} {(ty0+ty1)/2+math.sin(a+2.0944)*138:.1f}" stroke="#fff" stroke-width="1.5"/>' for a in [k * math.pi / 3 for k in range(6)]), SW, SH)
        face = face + (rg * well * 0.16)[..., None] * glowc
    a = outline * (1 - hole)
    rgb = face
    # recess shadow falling from the moulding onto the art: dark ring just inside the hole
    ins = np.clip(1 - erode_steps(hole, 26) / 26, 0, 1) * hole
    drop = np.clip(1 - (y - ay0) / 60, 0, 1) * 0.35 * hole
    rgb, a = over(rgb, a, np.zeros(sh + (3,), np.float32), np.clip(ins ** 1.6 * 0.85 + drop, 0, 0.92) * hole)
    # ---- crest pieces behind the card go first, so the rim sits over them
    cb, cf = crest(tier, sh, mid, Y0 - 8)
    if tier:
        base_rgb, base_a = metal_layer(np.zeros(sh + (3,), np.float32), np.zeros(sh, np.float32), cb, bevel(cb, 6) * 6, tier, 900 + tier, dark=0.95)
        keep = np.clip(outline, 0, 1)
        r2, a2 = over(base_rgb, base_a, rgb, a)
        rgb, a = r2, np.where(hole > 0, a, a2)
    # ---- metal: rim, moulding, corner pieces, inlay channel
    ch = np.clip(1 - np.abs(d_in - rim_w * 0.52) / (2.2 + tier * 0.7), 0, 1) * outline * (tier > 0)
    metal = np.clip(rim + mould, 0, 1)
    h = np.clip(np.sin(np.clip(d_in / rim_w, 0, 1) * math.pi), 0, 1) ** 0.6 * 7 * rim + bevel(mould, 6) * 5 - ch * 3
    orn = np.zeros(sh, np.float32)
    if tier:
        sz = [0, 100, 132, 176][tier]
        corner = filigree_corner(sz)
        ins_ = [0, 14, 12, 4][tier]
        orn = svgmask(''.join(f'<g transform="translate({tx} {ty}) scale({sx} {sy})">{corner}</g>'
                              for tx, ty, sx, sy in ((X0 + ins_, Y1 - ins_, 1, -1), (X1 - ins_, Y1 - ins_, -1, -1), (X0 + ins_, Y0 + ins_, 1, 1), (X1 - ins_, Y0 + ins_, -1, 1))), SW, SH) * (1 - hole)
        orn = orn * np.clip(outline + 0, 0, 1)
    if tier == 3:  # wing sprigs hugging the lower corners, outside the box
        for sx in (-1, 1):
            stamp(orn, glyph('lorc/curly-wing.svg', 120, sx > 0, 0), mid + sx * (CW / 2 + 4), Y1 - 86)
    if tier == 2:
        for sx in (-1, 1):
            for yy in (Y0 + 210, Y1 - 200):
                orn = np.maximum(orn, svgmask(f'<path fill="#fff" d="M{mid+sx*(CW/2-14)} {yy-46} L{mid+sx*(CW/2+20)} {yy} L{mid+sx*(CW/2-14)} {yy+46} L{mid+sx*(CW/2-4)} {yy}Z"/>', SW, SH))
    metal = np.maximum(metal, orn); h = np.maximum(h, bevel(orn, 5) * 8 + h * 0.4)
    if tier == 0:
        for px, py in ((X0 + 34, Y0 + 34), (X1 - 34, Y0 + 34), (X0 + 34, Y1 - 34), (X1 - 34, Y1 - 34)):
            dd = dome(sh, px, py, 9); metal = np.maximum(metal, (dd > 0) * 1.0); h = np.maximum(h, dd * 8)
    rgb, a = metal_layer(rgb, a, metal, h, tier, 12 + tier)
    if tier:  # enamel poured into the channel, bright and glassy
        en = shade(glowc * (0.75 + 0.35 * fbm(sh, 10, 3, 41 + tier)[..., None]), normals(bevel(ch, 2) * 2, 1.2), metal=0.1, rough=0.1, env=0.5, amb=0.65)
        if tier == 3: en = shade(np.zeros(sh + (3,), np.float32) + hexc('#c81e0c'), normals(bevel(ch, 2) * 2, 1.2), metal=0.1, rough=0.08, env=0.6, amb=0.7)
        rgb, a = over(rgb, a, en, ch * (1 - orn))
    # ---- name banner across the seam between art and text, wider than the card from rare up
    bw = [CW / 2 - 6, CW / 2 + 8, CW / 2 + 16, CW / 2 + 26][tier]
    by0, by1 = Y0 + 396, Y0 + 474
    def ban(g): 
        t = 24 if tier else 10
        return f'M{mid-bw+g} {by0+g} H{mid+bw-g} L{mid+bw-t-g*0.4} {(by0+by1)/2} L{mid+bw-g} {by1-g} H{mid-bw+g} L{mid-bw+t+g*0.4} {(by0+by1)/2}Z' if tier else f'M{mid-bw+g} {by0+g} H{mid+bw-g} V{by1-g} H{mid-bw+g}Z'
    bo = svgmask(f'<path fill="#fff" d="{ban(0)}"/>', SW, SH); bi = svgmask(f'<path fill="#fff" d="{ban(9)}"/>', SW, SH)
    rgb, a = metal_layer(rgb, a, bo, bevel(bo, 8) * 7 - bi * 5, tier, 60 + tier, sh_r=9)
    cloth = fit(acg('Fabric026', size=256), SH, SW).mean(-1, keepdims=True)
    enc = [hexc('#37322b'), hexc('#173a8c'), hexc('#4d1a86'), hexc('#8f1407')][tier]
    yy = np.clip((y - by0) / (by1 - by0), 0, 1)[..., None]
    enm = enc * (0.55 + cloth * 0.75) * (1.25 - yy * 0.75)
    rgb, a = over(rgb, a, shade(enm, normals(bevel(bi, 6) * -3, 1), rough=0.5, amb=0.7), bi)
    # ---- rarity plate on the foot
    pw = [104, 116, 128, 148][tier]; py0, py1 = Y1 - 52, Y1 + 2
    plate = lambda g: f'M{mid-pw+g} {(py0+py1)/2} L{mid-pw+22+g*0.6} {py0+g} H{mid+pw-22-g*0.6} L{mid+pw-g} {(py0+py1)/2} L{mid+pw-22-g*0.6} {py1-g} H{mid-pw+22+g*0.6}Z'
    po = svgmask(f'<path fill="#fff" d="{plate(0)}"/>', SW, SH); pi = svgmask(f'<path fill="#fff" d="{plate(7)}"/>', SW, SH)
    rgb, a = metal_layer(rgb, a, po, bevel(po, 6) * 6 - pi * 4, tier, 70 + tier, sh_r=6)
    rgb, a = over(rgb, a, enc * (0.5 + cloth * 0.6), pi)
    # ---- crest front and its gem
    if tier == 3: rgb, a = metal_layer(rgb, a, cf, bevel(cf, 7) * 8, tier, 950, sh_r=6)
    gr = [22, 30, 36, 46][tier]; gy = Y0 + [10, 2, -4, -10][tier]
    ring = svgmask(f'<ellipse cx="{mid}" cy="{gy}" rx="{gr+11}" ry="{gr*1.12+11}" fill="#fff"/>', SW, SH)
    rgb, a = metal_layer(rgb, a, ring, bevel(ring, 10) * 9, tier, 980 + tier, sh_r=6)
    gc, gm = faceted(sh, mid, gy, gr, gr * 1.12, ['#cfc3ae', '#3f78ff', '#b04cff', '#ff8a12'][tier])
    rgb, a = over(rgb, a, gc, gm)
    name = f'card-full-r{tier}'
    save(name, rgb, a, q=90)
    CSS.append(f'--{name}: {css_url(name)};')

def crest_sprite():
    """The legendary crest alone, for the evolution plate and the victory screen."""
    sh = (260, 640); cx, cy = 320, 140
    cb, cf = crest(3, sh, cx, cy)
    rgb, a = metal_layer(np.zeros(sh + (3,), np.float32), np.zeros(sh, np.float32), cb, bevel(cb, 6) * 6, 3, 903, dark=0.95)
    rgb, a = metal_layer(rgb, a, cf, bevel(cf, 7) * 8, 3, 950, sh_r=6)
    ring = svgmask(f'<ellipse cx="{cx}" cy="{cy}" rx="57" ry="62" fill="#fff"/>', sh[1], sh[0])
    rgb, a = metal_layer(rgb, a, ring, bevel(ring, 10) * 9, 3, 983, sh_r=6)
    gc, gm = faceted(sh, cx, cy, 46, 51, '#ff8a12')
    rgb, a = over(rgb, a, gc, gm)
    save('crest', rgb, a, q=90)
    CSS.append(f'--crest: {css_url("crest")};')

SCENES = {  # art behind the card icon: the game's own world, painted over; (screenshot, centre x, centre y, crop width) in 0..1
    'forge': ('env-fortress', 0.5, 0.52, 0.62), 'peaks': ('env-mountains', 0.5, 0.42, 0.7), 'rift': ('env-portal-frost', 0.48, 0.5, 0.42),
    'frost': ('env-frost', 0.52, 0.45, 0.66), 'inferno': ('env-inferno-cliff', 0.5, 0.42, 0.66),
}
def card_scenes(W=460, H=400):
    for k, (f, cx, cy, cw) in SCENES.items():
        im = Image.open(os.path.join(ROOT, 'docs', 'screenshots', f + '.png')).convert('RGB')
        w = im.width * cw; hh = w * H / W
        if hh > im.height: hh = im.height; w = hh * W / H
        x0 = min(max(0, im.width * cx - w / 2), im.width - w); y0 = min(max(0, im.height * cy - hh / 2), im.height - hh)
        im = im.crop((int(x0), int(y0), int(x0 + w), int(y0 + hh))).resize((W, H), Image.LANCZOS)
        for r in (7, 5): im = im.filter(ImageFilter.ModeFilter(r))  # brush dabs
        im = im.filter(ImageFilter.GaussianBlur(0.8)).filter(ImageFilter.UnsharpMask(4, 90, 2))
        rgb = np.asarray(im, np.float32) / 255
        lum = rgb.mean(-1); lo, hi = np.percentile(lum, 2), np.percentile(lum, 98)
        rgb = np.clip((rgb - lo) / (hi - lo), 0, 1) ** 0.9
        canvas = fit(acg('Fabric026', size=256), H, W).mean(-1, keepdims=True)
        rgb = rgb * (0.9 + canvas * 0.2)
        save(f'scene-{k}', rgb, q=82)
        CSS.append(f'--scene-{k}: {css_url(f"scene-{k}")};')

def bake_cards():
    god_rays()
    for t in range(4): card_full(t)
    for t in range(1, 4): card_frame(t)
    crest_sprite(); card_scenes()
    card_back(); foil_mask(); burn_sheet()

def bake_faces():
    """TIERS=0,2 bakes only those rarities"""
    for t in map(int, os.environ.get('TIERS', '0,1,2,3').split(',')): card_full(t)
    crest_sprite()

# ----------------------------------------------------------------------------- icons
RAMP = {  # material -> light, middle, deep: every glyph is lit from white-hot at the top to a deep foot
    'bone': '#ffffff #f3e6c8 #b79a66', 'steel': '#ffffff #d3dfeb #7d95ae', 'goldc': '#fff8cf #ffcf3a #c9780c', 'ember': '#fff2b0 #ff9a2e #dc3c10',
    'blood': '#ffd9cc #ff5a48 #b3161c', 'ice': '#ffffff #8fe6ff #2a93e6', 'bolt': '#ffffff #aabcff #4a63f2', 'void': '#f0e4ff #a983ff #5b2fd8',
    'venom': '#f3ffc4 #98e84a #2f9a2c', 'arcane': '#ffe8ff #ff86f2 #b32ccc', 'rune': '#ffffff #7df0e2 #129c9c', 'wood': '#ffe9c2 #e2a45c #8e5220',
}
STYLE = {  # name or prefix -> ramp (icons.json lists what each one is)
    'd-': 'steel', 'm-': 'rune', 'w-': 'goldc', 'x-': 'ember', 'r-': 'goldc', 'a-': 'ember', 's-': 'goldc', 'ev-': 'arcane', 'h-': 'ember',
    'route': 'ice', 'air-yes': 'ice', 'air-part': 'goldc', 'air-no': 'blood',
    'e-fire': 'ember', 'e-frost': 'ice', 'e-lightning': 'bolt', 'e-gravity': 'void', 'e-poison': 'venom', 'e-arcane': 'arcane', 'e-gold': 'goldc',
    'm-chain': 'bolt', 'm-explosive': 'ember', 'm-overcharge': 'bolt', 'm-lingering': 'venom', 'm-shatter': 'ice', 'm-vortex': 'void', 'm-serrated': 'blood', 'm-hex': 'arcane',
    'm-catalyst': 'goldc', 'm-accelerate': 'ember', 'm-giant': 'bone', 'm-rail': 'steel', 'm-spinup': 'steel', 'm-longshot': 'goldc', 'm-pierce': 'steel', 'm-growing': 'venom',
    'm-multishot': 'bone', 'm-split': 'goldc', 'm-rapid': 'ember', 'm-resonator': 'arcane', 'm-duplicate': 'bone', 'm-return': 'wood',
    'w-none': 'steel', 'w-hit': 'bone', 'w-kill': 'blood', 'w-shatter': 'ice', 'w-timer': 'rune',
    'x-recast': 'rune', 'x-nova': 'goldc', 'x-singularity': 'void', 'x-chain': 'bolt', 'x-shards': 'ice',
    'r-shatterglass': 'ice', 'r-plague': 'venom', 'r-chainreaction': 'ember', 'r-twinsouls': 'arcane', 'r-kinetic': 'bolt', 'r-horizon': 'void', 'r-pyre': 'ember', 'r-leyline': 'rune',
    'r-whetstone': 'bone', 'r-conductor': 'bolt', 'r-sunder': 'blood', 'r-hydra': 'venom', 'r-overgrowth': 'venom', 'r-eye': 'arcane', 'r-bloodmoon': 'blood', 'r-glasscannon': 'ice', 'r-heartstone': 'blood', 'r-recursion': 'arcane',
    'a-singularity': 'void', 'a-tempest': 'bolt', 'a-zero': 'ice',
    'c-champion': 'goldc', 'c-shielded': 'ice', 'c-vampiric': 'blood', 'c-splitter': 'venom', 'c-hasted': 'bone', 'c-frozenSoul': 'ice', 'c-teleporter': 'arcane', 'c-molten': 'ember',
    's-beamsplitter': 'ice', 's-choir': 'arcane', 's-afterimage': 'void', 's-spectrumcrown': 'arcane', 's-whitelight': 'bone', 's-tempest': 'bolt', 's-cataclysm': 'ember', 's-ruin': 'ember', 's-barrage': 'steel',
    'road-ember': 'ember', 'road-bones': 'bone', 'road-forge': 'goldc', 'road-hollow': 'bolt', 'road-blood': 'blood', 'ev-altar': 'blood', 'ev-bounty': 'goldc', 'ev-tithe': 'ember',
    'gold': 'goldc', 'skull': 'bone', 'heart': 'blood', 'mana': 'ice', 'essence': 'ice', 'smelter': 'ember', 'palisade': 'wood', 'militia': 'steel', 'forge': 'ember',
    'close': 'bone', 'check': 'venom', 'lock': 'steel', 'overclock': 'ember', 'target': 'blood', 'reforge': 'ember', 'graft': 'venom', 'absorb': 'arcane', 'mutate': 'venom',
    'sell': 'goldc', 'level': 'venom', 'daily': 'goldc', 'codex': 'arcane', 'help': 'bone', 'foundry': 'ember', 'settings': 'steel', 'newrun': 'bone', 'star': 'goldc', 'evolution': 'goldc', 'spec': 'goldc', 'core': 'goldc',
    'shield': 'steel', 'treasure': 'goldc', 'power': 'ice', 'repair': 'blood', 'crown': 'goldc', 'warning': 'blood', 'greed': 'goldc', 'resonance': 'arcane', 'mutation': 'venom', 'wrecked': 'blood', 'achievement': 'goldc',
    'ascension': 'ember', 'rift': 'arcane', 'armour': 'steel', 'swords': 'steel', 'h-barrow': 'bone', 'h-anvilwrack': 'steel', 'h-tuskhold': 'blood', 'h-warrens': 'venom',
}
def ramp_of(k): return RAMP[STYLE.get(k) or next((v for p, v in STYLE.items() if p.endswith('-') and k.startswith(p)), 'bone')].split()

CUT = {  # "folder/name+cut" in icons.json: the glyph struck through, only its upper half over a line of ground, or cut round
    'strike': ('<path d="M472 40L40 472" stroke="#000" stroke-width="130"/>', '<path d="M456 56L56 456" stroke="#fff" stroke-width="54" stroke-linecap="round"/>'),
    'round': ('<path d="M0 0H512V512H0zM256 14A242 242 0 1 0 256 498A242 242 0 1 0 256 14z" fill-rule="evenodd" fill="#000"/>', ''),  # for a glyph that runs into the sides of its square
    'ground': ('<path d="M0 300H512V512H0z" fill="#000"/>', '<path d="M40 390H472" stroke="#fff" stroke-width="64" stroke-linecap="round"/>'),
}

def bake_icons(names=None):
    """ICONS=a,b bakes only those glyphs; the stylesheet and the name list always cover them all."""
    names = names or [x for x in os.environ.get('ICONS', '').split(',') if x]
    src = gameicons()
    every = json.load(open(os.path.join(ROOT, 'tools', 'ui', 'icons.json')))
    every = {k: v for k, v in every.items() if not k.startswith('_')}
    m = {k: v for k, v in every.items() if not names or k in names}
    S = 128; G = 104  # glyph box inside the tile, leaves room for outline + shadow
    jobs = []
    for k, v in m.items():
        v, _, cut = v.partition('+')
        svg = open(os.path.join(ROOT, 'tools', 'ui', v[4:] + '.svg') if v.startswith('own/') else os.path.join(src, v + '.svg')).read()  # own/: drawn for this game, beside this file
        svg = svg.replace('<path d="M0 0h512v512H0z"/>', '')
        if cut:
            hole, extra = CUT[cut]
            svg = re.sub(r'(<svg[^>]*>)(.*)</svg>', lambda q: f'{q[1]}<mask id="c" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><path d="M0 0H512V512H0z" fill="#fff"/>{hole}</mask><g mask="url(#c)">{q[2]}</g>{extra}</svg>', svg, flags=re.S)
        p = os.path.join(TMP, f'i-{k}')
        open(p + '.svg', 'w').write(svg)
        jobs.append({'in': p + '.svg', 'out': p + '.png', 'w': G, 'h': G})
    rasterize(jobs)
    for k in m:
        g = np.asarray(Image.open(os.path.join(TMP, f'i-{k}.png')).convert('RGBA'), np.float32)[..., 3] / 255
        A = np.zeros((S, S), np.float32); o = (S - G) // 2
        A[o - 3:o - 3 + G, o:o + G] = g  # nudge up a touch for the drop shadow
        ramp = ramp_of(k)
        rows = np.where(A.max(1) > 0.3)[0]; t0, t1 = rows[0], max(rows[-1], rows[0] + 1)
        y = np.clip((np.mgrid[0:S, 0:S][0].astype(np.float32) - t0) / (t1 - t0), 0, 1)
        base = grad(y, [(0, ramp[0]), (0.12, ramp[0]), (0.5, ramp[1]), (1, ramp[2])])
        n = normals(blur(A, 1.2) * 3 + bevel(A, 4) * 3, 1.3)
        col = base * (0.86 + 0.34 * np.clip(n @ LIGHT, 0, 1))[..., None]
        rim = np.clip(A - np.roll(np.roll(A, 3, 0), 2, 1), 0, 1)  # light catches the upper left edges
        col = lerp(col, np.ones_like(col), (rim * 0.75)[..., None])
        dil = np.clip(blur(A, 3) * 5, 0, 1)  # about 2 px of near-black at the size of a build slot
        shadow = np.clip(blur(np.roll(A, 5, 0), 3.5) * 1.6, 0, 1) * 0.75
        rgb, a = over(np.zeros((S, S, 3), np.float32), shadow, hexc('#05080d') * np.ones((S, S, 3), np.float32), dil)
        rgb, a = over(rgb, a, np.clip(col, 0, 1), A)
        save(k, rgb, a, q=90, sub='icons')
    open(os.path.join(ROOT, 'src', 'ui', 'icon-names.ts'), 'w').write(
        '// generated by tools/ui/bake.py: game-icons.net glyphs (CC BY 3.0), lit and tinted by meaning. ui.ts makes their .gi-* styles\nexport const ICON_NAMES = ' + json.dumps(sorted(every)) + ' as const;\n'
        'export type IconName = (typeof ICON_NAMES)[number];\n')

SIGN = {'fire': ('carl-olsen/flame.svg', 'ember'), 'frost': ('lorc/crystal-growth.svg', 'ice'), 'lightning': ('lorc/lightning-helix.svg', 'bolt'), 'gravity': ('lorc/vortex.svg', 'void'),
        'poison': ('lorc/poison-gas.svg', 'venom'), 'arcane': ('delapouite/sparkles.svg', 'arcane'), 'gold': ('lorc/crown-coin.svg', 'goldc')}  # element -> glyph and ramp
def cell_edge(cell, foot=0):
    """Nothing in the outer 2 px of a picture, or it shows a cut line and its neighbour in the sheet; `foot` px fade out at the bottom."""
    y, x = np.mgrid[0:cell, 0:cell].astype(np.float32); s = np.minimum(np.minimum(x, cell - 1 - x), y)
    b = np.clip((cell - 3 - y) / max(3, foot), 0, 1)
    return np.clip((s - 2) / 3, 0, 1) * b * b * (3 - 2 * b)

def bake_portraits(cell=128):
    """Tower pictures rendered by tools/ui/towers.mts (TOWERS=<its folder>), outlined and packed: one column a weapon, one row an element."""
    src = os.environ.get('TOWERS', '/tmp/towers')
    D = ['bolt', 'cannon', 'beam', 'arc', 'nova', 'mine', 'summon', 'meteor', 'prism', 'bolt-long', 'bolt-spin', 'harpoon', 'boulder', 'spring', 'wrecker']; E = ['fire', 'frost', 'lightning', 'gravity', 'poison', 'arcane', 'gold']
    W, H = cell * len(D), cell * len(E)
    rgb = np.zeros((H, W, 3), np.float32); al = np.zeros((H, W), np.float32); pad = 6
    for i, d in enumerate(D):
        for j, e in enumerate(E):
            im = Image.open(os.path.join(src, f'{d}-{e}.png')).convert('RGBA')
            a = np.asarray(im)[..., 3] > 60; a[:, :4] = a[:, -4:] = False
            ys, xs = np.where(a); keep = np.where(a.sum(0) > 5)[0]
            x0, x1, y0, y1 = keep[0], keep[-1] + 1, ys.min(), ys.max() + 1
            foot = 5 if d.startswith(('bolt', 'cannon', 'harpoon')) else 0  # guns stand on a whole mount, the others fade out below the weapon
            k = min((cell - 2 * pad) / (x1 - x0), (cell - pad - foot) / (y1 - y0))  # fills the cell
            g = im.crop((x0, y0, x1, y1)).convert('RGBa').resize((max(1, round((x1 - x0) * k)), max(1, round((y1 - y0) * k))), Image.LANCZOS).convert('RGBA')
            t = np.zeros((cell, cell, 4), np.float32); gx = (cell - g.width) // 2; gy = cell - foot - g.height
            t[gy:gy + g.height, gx:gx + g.width] = np.asarray(g, np.float32) / 255
            c, A = t[..., :3], t[..., 3]
            c = np.clip(c, 0, 1) ** (0.68 if d.startswith(('bolt', 'cannon', 'harpoon')) else 0.8); m = c.mean(-1, keepdims=True); c = np.clip(m + (c - m) * 1.4, 0, 1)  # lift the shadows, keep the colour
            rim = np.clip(A - np.roll(np.roll(A, 2, 0), 2, 1), 0, 1); c = lerp(c, np.ones_like(c), (rim * 0.5)[..., None])
            P = np.pad(A, ((0, 8), (0, 0)), mode='constant' if foot else 'edge')
            line = np.clip(blur(P, 2)[:cell] * 7, 0, 1)
            cc, aa = over(hexc('#05080d') * np.ones((cell, cell, 3), np.float32), line, c, A)
            gly, ramp_ = SIGN[e]; back, ba = np.zeros((cell, cell, 3), np.float32), np.zeros((cell, cell), np.float32)
            for sx, sz, gy in ((29, 50, 74), (98, 54, 68)):  # the element shows round the tower itself: flame, ice, sparks
                gl = np.zeros((cell, cell), np.float32); stamp(gl, glyph(gly, sz, sx > cell / 2, 0), sx, gy)
                if e == 'gravity': gl *= np.clip(sz / 2 - np.hypot(*(np.mgrid[0:cell, 0:cell] - np.array([gy, sx])[:, None, None])), 0, 1).astype(np.float32)  # this glyph is cut square
                rows = np.where(gl.max(1) > 0.3)[0]; yy = np.clip((np.mgrid[0:cell, 0:cell][0] - rows[0]) / max(1, rows[-1] - rows[0]), 0, 1).astype(np.float32); rp = RAMP[ramp_].split()
                back, ba = over(back, ba, hexc('#05080d') * np.ones_like(back), np.clip(blur(gl, 1.5) * 3, 0, 1) * 0.7)
                back, ba = over(back, ba, grad(yy, [(0, rp[0]), (0.35, rp[1]), (1, rp[2])]), gl)
            cc, aa = over(back, ba, cc, aa); aa = aa * cell_edge(cell, 0 if foot else 16)
            rgb[j * cell:(j + 1) * cell, i * cell:(i + 1) * cell] = cc; al[j * cell:(j + 1) * cell, i * cell:(i + 1) * cell] = aa
    save('towers', rgb, al, q=74)
    CSS.append(f'--towers: {css_url("towers")};')

def bake_foes(cell=176):
    """Foe heads rendered by tools/ui/foes.mts (FOES=<its folder>), cropped to the face, outlined and packed 5 x 2."""
    src = os.environ.get('FOES', '/tmp/foes')
    CROP = {'goblin': (35, 50, 170), 'orc': (28, 80, 150), 'skeleton': (34, 30, 168), 'imp': (30, 30, 190), 'ogre': (88, 108, 132),  # x, y, size on a 240 grid
            'burrower': (30, 20, 200), 'shaman': (35, 8, 195), 'boss': (50, 45, 180), 'wraith': (28, 42, 172), 'juggernaut': (55, 25, 180)}
    W, H = cell * 5, cell * 2; rgb = np.zeros((H, W, 3), np.float32); al = np.zeros((H, W), np.float32)
    for i, (k, (x, y, z)) in enumerate(CROP.items()):
        f = 320 / 240; im = Image.open(os.path.join(src, f'{k}.png')).convert('RGBa').crop(tuple(int(v * f) for v in (x, y, x + z, y + z))).resize((cell - 6, cell - 6), Image.LANCZOS).convert('RGBA')
        t = np.zeros((cell, cell, 4), np.float32); t[6:, 3:-3] = np.asarray(im, np.float32) / 255
        c, A = np.clip(t[..., :3], 0, 1) ** 0.85, t[..., 3]; m = c.mean(-1, keepdims=True); c = np.clip(m + (c - m) * 1.35, 0, 1)
        line = np.clip(blur(np.pad(A, ((0, 8), (0, 0)), mode='edge'), 2)[:cell] * 7, 0, 1)
        cc, aa = over(hexc('#05080d') * np.ones((cell, cell, 3), np.float32), line, c, A)
        r, q = divmod(i, 5); rgb[r * cell:(r + 1) * cell, q * cell:(q + 1) * cell] = cc; al[r * cell:(r + 1) * cell, q * cell:(q + 1) * cell] = aa
    save('foes', rgb, al, q=78)
    CSS.append(f'--foes: {css_url("foes")};')

def layer(path, w, box=None):
    im = Image.open(path).convert('RGBA')
    if box: im = im.crop(box)
    return im.convert('RGBa').resize((w, round(im.height * w / im.width)), Image.LANCZOS).convert('RGBA')

def bake_keyart(W=1600, H=900):
    """Title, defeat and victory pictures, put together from the game's own renders: the painted homelands, the foes' close-ups
    (SIZE=720 foes.mts -> FOES_BIG) and the towers (SIZE=640 towers.mts -> TOWERS_BIG)."""
    F = os.environ.get('FOES_BIG', '/tmp/foesL'); T = os.environ.get('TOWERS_BIG', '/tmp/towersL'); home = os.path.join(OUT, 'homelands')
    y, x = np.mgrid[0:H, 0:W].astype(np.float32); Z = lambda im: np.asarray(im, np.float32) / 255
    def bg(name, mid=True):
        b = Z(Image.open(os.path.join(home, f'{name}-bg.webp')).convert('RGB').resize((W, H), Image.LANCZOS))
        if mid: m = Z(Image.open(os.path.join(home, f'{name}-mid.webp')).convert('RGBA').resize((W, H), Image.LANCZOS)); b = lerp(b, m[..., :3], m[..., 3:])
        return b
    def put(c, im, cx, base, light=1.0, tint=None, rim='#ffb060', grey=0.0, fade=0.02):
        s = Z(im); a = s[..., 3].copy(); hh, ww = a.shape; ex = np.arange(ww, dtype=np.float32); ey = np.arange(hh, dtype=np.float32)
        a *= (np.clip(np.minimum(ex, ww - 1 - ex) / (ww * 0.1), 0, 1) ** 1.5)[None, :] * (np.clip((hh - 1 - ey) / (hh * fade), 0, 1) ** 1.3)[:, None]  # a close-up melts away at the edge of its frame
        rgb = np.clip(s[..., :3], 0, 1) ** 0.85; g = rgb.mean(-1, keepdims=True); rgb = lerp(np.clip(g + (rgb - g) * 1.3, 0, 1), g, grey) * light
        if tint: rgb = rgb * hexc(tint)
        r = np.clip(a - np.roll(np.roll(a, 3, 0), -3, 1), 0, 1); rgb = rgb + hexc(rim) * (blur(r, 1) * 0.9)[..., None]
        h, w = a.shape; x0, y0 = int(cx - w / 2), int(base - h); X0, Y0 = max(0, x0), max(0, y0); X1, Y1 = min(W, x0 + w), min(H, y0 + h)
        if X1 <= X0 or Y1 <= Y0: return c
        q = (slice(Y0 - y0, Y1 - y0), slice(X0 - x0, X1 - x0)); d = (slice(Y0, Y1), slice(X0, X1)); c[d] = c[d] * (1 - np.clip(blur(a, 7)[q] * 1.1, 0, 1) * 0.5)[..., None]; c[d] = lerp(c[d], np.clip(rgb[q], 0, 1), a[q][..., None]); return c
    glow = lambda c, cx, cy, r, col, k=1.0: c + hexc(col) * (np.exp(-(((x - cx) / r) ** 2 + ((y - cy) / r) ** 2)) * k)[..., None]
    def bolt(c, p, q, col, w=3.0, jag=0, seed=0):
        rng = np.random.default_rng(seed); n = 9 if jag else 1; pts = [np.array(p, float) + (np.array(q, float) - np.array(p, float)) * k / n + (rng.normal(0, jag, 2) if 0 < k < n else 0) for k in range(n + 1)]
        d = np.full((H, W), 1e9, np.float32)
        for a, b in zip(pts, pts[1:]):
            v = b - a; t = np.clip(((x - a[0]) * v[0] + (y - a[1]) * v[1]) / max(1e-6, v @ v), 0, 1); d = np.minimum(d, np.hypot(x - a[0] - t * v[0], y - a[1] - t * v[1]))
        return c + hexc(col) * (np.exp(-(d / (w * 5)) ** 2) * 0.55)[..., None] + (np.exp(-(d / w) ** 2))[..., None] * 0.95
    def sparks(c, n, col, seed, up=1.0):
        rng = np.random.default_rng(seed)
        for _ in range(n): c = glow(c, rng.uniform(0, W), H * (1 - rng.random() ** up), rng.uniform(1.5, 4.5), col, rng.uniform(0.4, 1.0))
        return c
    foe = lambda k, w: layer(os.path.join(F, f'{k}.png'), w); tow = lambda k, w: layer(os.path.join(T, f'{k}.png'), w)
    # title: the campaign map's own valley in daylight, the towers on the ridge and the horde at the front. The left third stays dark for the menu
    v = Image.open(os.path.join(OUT, 'campaign@2x.webp')).convert('RGB'); k = v.width / 1280
    c = Z(v.crop(tuple(int(q * k) for q in (430, 150, 1070, 510))).resize((W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(2.5)))
    c = c * lerp(hexc('#dfe9ff'), hexc('#fff2d0'), np.clip(y / H, 0, 1)[..., None]) * 0.85
    c = glow(c, 1180, 60, 520, '#ffe6a8', 0.14)  # low sun behind the towers
    for k, w, cx, base in (('arc-lightning', 420, 830, 580), ('cannon-fire', 440, 1120, 540), ('prism-frost', 430, 1420, 590)): c = put(c, tow(k, w), cx, base, 1.25, rim='#fff0c8', fade=0.3)
    c = bolt(c, (838, 210), (1010, 630), '#5f80ff', 3.2, 16, 3); c = bolt(c, (838, 210), (740, 660), '#5f80ff', 2.4, 14, 5); c = bolt(c, (1424, 270), (1230, 620), '#3fc0ff', 4); c = glow(c, 1190, 350, 60, '#ff9a2e', 0.8); c = glow(c, 1010, 650, 110, '#8aa0ff', 0.6)
    for k, w, cx, base, l in (('imp', 440, 640, 940, .95), ('wraith', 480, 1500, 960, .95), ('skeleton', 470, 830, 950, 1), ('orc', 600, 1400, 1010, 1.05), ('boss', 860, 1110, 1000, 1.15), ('goblin', 480, 880, 1040, 1.15)): c = put(c, foe(k, w), cx, base, l, rim='#ffe2a0')
    c = c * (1 - 0.9 * np.clip(1 - (x - 330) / 400, 0, 1))[..., None] * (1 - np.clip((y - 800) / 100, 0, 1) * 0.5)[..., None]
    save('art-title', np.clip(c, 0, 1), q=74)
    if 'title' in os.environ.get('ART', ''): return
    # defeat: cold ash, the Warlord over dead towers
    c = bg('hellgate', False); g = c.mean(-1, keepdims=True); c = lerp(g, c, 0.12) * hexc('#a8bdd6') * 0.95
    for k, w, cx, base in (('cannon-frost', 380, 330, 560), ('arc-frost', 360, 1290, 540)): c = put(c, tow(k, w).rotate(9 if cx < 800 else -12, Image.BICUBIC), cx, base, 0.8, '#9fb2c6', '#8fa4bc', 0.85, 0.3)
    c = put(c, foe('boss', 1040), 800, 700, 1.15, '#c8d2e0', '#ff5a2a', 0.4); c = sparks(c, 90, '#aebccb', 8, 0.8)
    c = c * (1 - np.clip((y - 330) / 330, 0, 1) * 0.93)[..., None]
    save('art-defeat', np.clip(c, 0, 1), q=74)
    # victory: the Heart ablaze
    c = bg('anvilwrack', False) * hexc('#ffd48a') * 0.75; ang = np.arctan2(y - 270, x - 800); ray = np.clip(np.sin(ang * 14) * 0.5 + 0.5, 0, 1) ** 2 * np.exp(-np.hypot(x - 800, y - 270) / 620)
    c = c + hexc('#ffc24a') * (ray * 0.8)[..., None]; c = glow(c, 800, 270, 330, '#ffb52e', 0.9)
    for k, w, cx, base in (('cannon-gold', 400, 330, 600), ('arc-gold', 370, 540, 570), ('prism-gold', 380, 1270, 600), ('meteor-gold', 370, 1060, 570)): c = put(c, tow(k, w), cx, base, 1.2, '#fff0cc', '#fff0b0', fade=0.3)
    orb = 300; liq = Z(Image.open(os.path.join(OUT, 'orb-liq-heart@2x.webp')).convert('RGBA').resize((orb, orb))); gl = Z(Image.open(os.path.join(OUT, 'orb-glass@2x.webp')).convert('RGBA').resize((orb, orb))); ho = Z(Image.open(os.path.join(OUT, 'orb-housing@2x.webp')).convert('RGBA').resize((414, 414)))
    for im, k in ((liq, 1.5), (gl, 1), (ho, 1.15)): h = im.shape[0]; d = (slice(270 - h // 2, 270 - h // 2 + h), slice(800 - h // 2, 800 - h // 2 + h)); c[d] = lerp(c[d], np.clip(im[..., :3] * k, 0, 1), im[..., 3:])
    c = sparks(c, 80, '#ffe08a', 12); c = c * (1 - np.clip((y - 330) / 330, 0, 1) * 0.93)[..., None]
    save('art-victory', np.clip(c, 0, 1), q=74)
    CSS.append(' '.join(f'--art-{k}: {css_url(f"art-{k}")};' for k in ('title', 'defeat', 'victory')))

def bake_medals(S=360, R0=90):
    """Goal medallions (src/ui/goals.css): the ring round a picture in the metal of its level, with more to it each time:
    0 iron, 1 bronze, 2 silver with laurels, 3 gold with laurels and a stone, 4 amethyst steel with wings, 5 the legendary one. Art hole: radius R0 of S."""
    sh = (S, S); c = S / 2
    y, x = np.mgrid[0:S, 0:S].astype(np.float32); ang = np.arctan2(y - c, x - c)
    circ = lambda r, cy=c: svgmask(f'<circle cx="{c}" cy="{cy}" r="{r}" fill="#fff"/>', S, S)
    hole = circ(R0)
    def lay(rgb, a, mask, h, tier, seed, strength=1.6, sh_r=6):
        if tier >= 1: return metal_layer(rgb, a, mask, h, tier, seed, strength, sh_r=sh_r)
        alb = mat_bronze(sh, seed) * hexc('#d99a78') * 1.05 if tier == 0 else mat_iron(S, seed)[0] * 1.5  # tier 0 = bronze, -1 = iron
        col = shade(alb, normals(h, strength), metal=0.9, rough=0.36 if tier == 0 else 0.55, ao=ao_of(h, 5, 0.35), env=0.65 if tier == 0 else 0.4)
        rgb, a = over(rgb, a, np.zeros(sh + (3,), np.float32) + hexc('#050304'), np.clip(blur(np.roll(mask, 6, 0), sh_r) * 1.1, 0, 1) * 0.75)
        return over(rgb, a, col, np.clip(mask, 0, 1))
    for lv in range(6):
        t = lv - 1 if lv < 5 else 3  # card tiers: bronze (own), silver 1, gold 3, amethyst 2, legendary gold 3
        t = [-1, 0, 1, 3, 2, 3][lv]
        rgb, a = np.zeros(sh + (3,), np.float32), np.zeros(sh, np.float32)
        back = np.zeros(sh, np.float32)
        if lv in (2, 3): stamp(back, glyph('lorc/laurels.svg', 318), c, c + 14)
        if lv == 4:
            for sx in (-1, 1): stamp(back, glyph('lorc/bat-wing.svg', 160, sx > 0), c + sx * 91, c - 38)
        if lv == 5:
            sun = svgmask(''.join(f'<path d="M{c-15} {c} L{c} {c-(172 if i % 2 else 146)} L{c+15} {c}Z" fill="#fff" transform="rotate({i * 360 / 24} {c} {c})"/>' for i in range(24)), S, S)
            rgb, a = lay(rgb, a, sun, bevel(sun, 6) * 6, 3, 951)
            for sx in (-1, 1): stamp(back, glyph('lorc/feathered-wing.svg', 166, sx > 0), c + sx * 85, c - 34)
        if back.any(): rgb, a = lay(rgb, a, back, bevel(back, 5) * 6, t, 960 + lv)
        ring = np.clip(circ(R0 + 24) - hole, 0, 1)
        lip = np.clip(circ(R0 + 7) - hole, 0, 1)
        h = bevel(ring, 9) * 7 + bevel(lip, 3) * 3
        beads = np.zeros(sh, np.float32); n = [0, 24, 36, 36, 24, 40][lv]
        for i in range(n):
            q = 2 * math.pi * i / n; beads = np.maximum(beads, dome(sh, c + math.cos(q) * (R0 + 15), c + math.sin(q) * (R0 + 15), 6))
        if lv == 0:
            for i in range(8):
                q = 2 * math.pi * (i + 0.5) / 8; beads = np.maximum(beads, dome(sh, c + math.cos(q) * (R0 + 14), c + math.sin(q) * (R0 + 14), 7))
        rgb, a = lay(rgb, a, ring, h + beads * 5, t, 970 + lv)
        if lv == 5:
            head = np.zeros(sh, np.float32)
            for sx in (-1, 1): stamp(head, glyph('lorc/dragon-head.svg', 92, sx < 0), c + sx * 44, c - 112)
            rgb, a = lay(rgb, a, head, bevel(head, 5) * 7, 3, 981)
        if lv >= 3:
            cy = c - R0 - 12; k = {3: 17, 4: 20, 5: 25}[lv]
            seat = svgmask(f'<circle cx="{c}" cy="{cy}" r="{k + 8}" fill="#fff"/>', S, S)
            rgb, a = lay(rgb, a, seat, bevel(seat, 7) * 7, t, 990 + lv)
            gc, gm = faceted(sh, c, cy, k, k * 1.08, {3: '#d8261a', 4: '#c04cff', 5: '#ff7a12'}[lv])
            rgb, a = over(rgb, a, gc, gm)
        keep = 1 - hole
        inner = np.clip(1 - np.abs(np.hypot(x - c, y - c) - R0 + 5) / 9, 0, 1) * hole * 0.75  # the picture sits below the ring
        a2 = a * keep; rgb, a2 = over(rgb, a2, np.zeros_like(rgb), inner)
        s = np.minimum(np.minimum(x, S - 1 - x), np.minimum(y, S - 1 - y)); a2 = a2 * np.clip((s - 2) / 9, 0, 1) ** 1.5  # the shadow fades before the border
        save(f'medal-{lv}', rgb, a2, q=88)
    CSS.append(' '.join(f'--medal-{i}: {css_url(f"medal-{i}")};' for i in range(6)))

def brim(sh, w=9):
    """1 inside, 0 at the border of the picture: a shadow ends before it."""
    y, x = np.mgrid[0:sh[0], 0:sh[1]].astype(np.float32); return np.clip((np.minimum(np.minimum(x, sh[1] - 1 - x), np.minimum(y, sh[0] - 1 - y)) - 1) / w, 0, 1)

def bake_levers():
    """The controls of the settings page: a brass knob with a milled edge and an ember in it, and a throw lever on an iron plate, off (left) and on (right, its lamp lit)."""
    S = 112; sh = (S, S); c = S / 2
    y, x = np.mgrid[0:S, 0:S].astype(np.float32); r = np.hypot(x - c + 0.5, y - c + 0.5); ang = np.arctan2(y - c, x - c)
    edge = 46 + 1.8 * np.cos(ang * 28); body = np.clip(edge - r, 0, 1); cup = np.clip(24 - r, 0, 1)
    h = bevel(body, 9) * 9 + np.clip(1 - np.abs(r - 33) / 5, 0, 1) * -3 - bevel(cup, 4) * 5 + hammered(S, 30, 5) * 0.8 * (1 - cup)
    col = shade(mat_bronze(sh, 71) * 1.12, normals(h, 1.5), metal=0.85, rough=0.34, ao=ao_of(h, 4, 0.35), env=0.65)
    gc, gm = faceted(sh, c, c, 19, 19, '#ff6a1c'); col = lerp(col, hexc('#160a05') * np.ones_like(col), cup[..., None]); col = lerp(col, gc, gm[..., None])
    fall = np.clip(blur(np.roll(body, 5, 0), 4), 0, 1) * 0.6 * brim(sh)
    rgb, a = over(np.zeros(sh + (3,), np.float32), fall, col, body); save('knob', np.clip(rgb, 0, 1), a, q=90)
    CSS.append(f'--knob: {css_url("knob")};')
    W, H = 208, 112; sh = (H, W); y, x = np.mgrid[0:H, 0:W].astype(np.float32); iron, hm = mat_iron(256, 91); iron = fit(iron, H, W); hm = fit(hm[..., None], H, W)[..., 0]
    k = 13; plate = svgmask(f'<path fill="#fff" d="M{k + 5} 14H{W - k - 5}L{W - 5} {14 + k}V{H - 14 - k}L{W - k - 5} {H - 14}H{k + 5}L5 {H - 14 - k}V{14 + k}Z"/>', W, H)
    inner = svgmask(f'<path fill="#fff" d="M{k + 11} 21H{W - k - 11}L{W - 12} {18 + k}V{H - 18 - k}L{W - k - 11} {H - 21}H{k + 11}L12 {H - 18 - k}V{18 + k}Z"/>', W, H)
    slot = svgmask(f'<rect x="48" y="{H / 2 - 9}" width="{W - 96}" height="18" rx="9" fill="#fff"/>', W, H)
    riv = np.zeros(sh, np.float32)
    for cx in (25, W - 25): riv = np.maximum(riv, dome(sh, cx, H / 2, 7.5))
    for on in (0, 1):
        s = 1 if on else -1; px, bx = W / 2, W / 2 + s * 44
        rod = svgmask(f'<path d="M{px} {H / 2}L{bx} {H / 2 - 5}" stroke="#fff" stroke-width="15" stroke-linecap="round"/>', W, H); by = H / 2 - 6; ball = dome(sh, bx, by, 27); bm = np.clip((27 - np.hypot(x - bx, y - by)), 0, 1)
        h = bevel(plate, 5) * 4 - bevel(inner, 4) * 1.5 + hm * 0.35 * inner - bevel(slot, 5) * 5 + riv * 6
        alb = lerp(iron, mat_bronze(sh, 73), np.clip(plate - inner + (riv > 0), 0, 1)[..., None]); alb = lerp(alb, hexc('#0b0705') * np.ones_like(alb), slot[..., None])
        col = shade(alb, normals(h, 1.5), metal=0.8, rough=0.4, ao=ao_of(h, 4, 0.4), env=0.6)
        if on:  # embers glow in the slot behind the lever
            g = np.exp(-(((x - px + 26) / 34) ** 2 + ((y - H / 2) / 9) ** 2)); col = col + hexc('#ff7a1e') * (g * slot * 1.2 + blur(g * slot, 7) * 0.5)[..., None]
        sh1 = np.clip(blur(np.roll(np.roll(np.maximum(rod, bm), 6, 0), 4, 1), 5), 0, 1) * 0.65; col = col * (1 - sh1)[..., None]
        rc = shade(mat_steel(sh, 75) * 1.05, normals(bevel(rod, 7) * 7, 1.4), metal=0.8, rough=0.3, env=0.7); col = lerp(col, rc, rod[..., None])
        ba = mat_bronze(sh, 77) * 1.15 if on else mat_steel(sh, 77) * 0.62
        bc = shade(ba, normals(ball * 24, 1.0), metal=0.85, rough=0.25, env=0.7); col = lerp(col, bc, bm[..., None])
        fall = np.clip(blur(np.roll(plate, 5, 0), 4), 0, 1) * 0.55 * brim(sh); body = np.maximum(plate, bm)
        rgb, a = over(np.zeros(sh + (3,), np.float32), fall, col, body); save('lever-on' if on else 'lever-off', np.clip(rgb, 0, 1), a, q=90)
    CSS.append(f'--lever-on: {css_url("lever-on")}; --lever-off: {css_url("lever-off")};')

# ----------------------------------------------------------------------------- main
STEPS = {'tiles': bake_tiles, 'frames': bake_frames, 'buttons': bake_buttons, 'stones': bake_stones, 'forge': bake_forge, 'plaques': bake_plaques, 'bars': bake_bars,
         'divider': bake_divider, 'sockets': bake_sockets, 'tileframes': bake_tileframes, 'orbs': bake_orbs, 'banner': bake_banner, 'console': bake_console,
         'gems': bake_gems, 'medals': bake_medals, 'smoke': bake_smoke, 'maps': bake_maps, 'cursor': bake_cursor, 'vignette': bake_vignette, 'icons': bake_icons,
         'cards': bake_cards, 'faces': bake_faces, 'scenes': card_scenes, 'portraits': bake_portraits, 'foes': bake_foes, 'keyart': bake_keyart, 'levers': bake_levers}

if __name__ == '__main__':
    for k, f in STEPS.items():
        if k not in ONLY if ONLY else k in ('faces', 'scenes', 'portraits', 'foes', 'maps', 'keyart'): continue  # the first two are part of 'cards'; the rest need towers.mts, foes.mts or maps.mts first
        print('bake', k); f()
    # merge into skin.css: an entry is keyed by its first custom property, so partial bakes keep the rest
    path = os.path.join(ROOT, 'src', 'ui', 'skin.css')
    old = [l.strip() for l in open(path).read().splitlines() if l.strip().startswith('--')] if os.path.exists(path) else []
    key = lambda l: l.split(':', 1)[0]
    entries = {key(l): l for l in old}
    entries.update({key(l): l for l in CSS})
    open(path, 'w').write('/* generated by tools/ui/bake.py: baked skin bitmaps (1x/2x) and their 9-slice insets */\n:root {\n  '
                          + '\n  '.join(entries.values()) + '\n}\n')
