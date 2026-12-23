"""From finished renders to the files the page asks for: python publish.py title|map|victory|defeat|mist [nx ny]
Every width as AVIF, 1920 as WebP too for browsers without it, layers cut to the part they fill, and src/ui/paintings.ts."""
import json
from paint import *
from noise import noise
RAW = os.environ.get('RAW', 's/B') # where the renders lie: <KEYART>/<RAW>-<layer>[-<tile>].exr
OUT = os.path.join(HERE, '../../public/assets/ui/key'); TS = os.path.join(HERE, '../../src/ui/paintings.ts')
W = int(os.environ.get('SIZE', 3840)); H = W * 9 // 16; WIDTHS = (1280, 1920, 2560, 3840); Q = {1280: 58, 1920: 62, 2560: 58, 3840: 52}


def publish(name, layers, move, extra=''):
    boxes = []
    for i, a in enumerate(layers):
        top, bottom = 0, H
        if i and a.shape[2] > 3: rows = np.where((a[..., 3] > .006).mean(1) > .001)[0]; g = H // 10; top, bottom = int(rows[0]) // g * g, H
        im = to8(a[top:bottom, :, :3] if i == 0 else a[top:bottom], i); boxes.append([round(top / H * 100, 3), round((bottom - top) / H * 100, 3), move[i]]); size = []
        for w in (w for w in WIDTHS if w <= W):
            o = im if w == W else im.resize((w, round((bottom - top) * w / W)), Image.LANCZOS); f = f'{OUT}/{name}-{i}-{w}.avif'; o.save(f, quality=Q[w] + 6 * (i == 0) + 10 * (len(layers) == 1), speed=5 if W == 3840 else 8); size.append(os.path.getsize(f) // 1000)
            if w == 1920: o.save(f[:-4] + 'webp', quality=78, alpha_quality=70, method=4)
        print(name, i, boxes[-1], dict(zip(WIDTHS, size)), 'kB', flush=True)
    t = open(TS).read(); key = f"'{name}'" if '-' in name else name; line = f"  {key}: {{ {extra}widths: {[w for w in WIDTHS if 1280 < w <= W]}, layers: {json.dumps(boxes)} }},\n"; t = re.sub(rf"  {key}: .*\n", '', t).replace('} as const;', line + '} as const;'); open(TS, 'w').write(t)


def readme(a, name):
    """1280 wide for the README, 250 kB at most"""
    im = to8(a).resize((1280, 720), Image.LANCZOS); f = os.path.join(HERE, f'../../docs/art/{name}.webp'); os.makedirs(os.path.dirname(f), exist_ok=True)
    for q in (84, 78, 72, 66, 60):
        im.save(f, quality=q, method=6)
        if os.path.getsize(f) < 250e3: break


def tiny(a, q=30):
    import base64, io; b = io.BytesIO(); to8(a).resize((32, 18), Image.LANCZOS).resize((96, 54), Image.BICUBIC).save(b, 'WEBP', quality=q, method=6); return base64.b64encode(b.getvalue()).decode()


def blurred(a):
    """the loading picture's first moment: 40 pixels wide, inside index.html"""
    import base64, io; b = io.BytesIO(); to8(a).resize((40, 22), Image.LANCZOS).resize((160, 90), Image.BICUBIC).save(b, 'WEBP', quality=40, method=6); f = os.path.join(HERE, '../../index.html'); t = open(f).read()
    t = re.sub(r"(ld-art \{ position: absolute; inset: -4%; background: url\(')[^']*", lambda m: m[1] + 'data:image/webp;base64,' + base64.b64encode(b.getvalue()).decode(), t); t = re.sub(r'srcset="/assets/ui/key/title-0-1920[^"]*"', 'srcset="' + ', '.join(f'/assets/ui/key/title-0-{w}.avif {w}w' for w in WIDTHS if 1280 < w <= W) + '"', t); open(f, 'w').write(t); print('blurred', len(b.getvalue()), 'bytes')


def mist():
    """one sheet of mist that joins itself left to right and is nothing at its top and bottom"""
    w, h = 768, 256; x, y = np.meshgrid(np.arange(w) / w, np.arange(h) / h); o, a, t = 0, 1, 0
    for k in range(6): n = 3 * 2 ** k; X = x * n; o = o + a * (noise(X, y * n * 1.3 + k * 9, 0, k) * (1 - x) + noise(X - n, y * n * 1.3 + k * 9, 0, k) * x); t += a; a *= .55
    A = np.clip(ss(.42, .74, o / t) * ss(0, .35, y) * ss(1, .6, y), 0, 1); Image.fromarray((np.dstack([np.full((h, w), 214), np.full((h, w), 190), np.full((h, w), 168), A * 255 + np.random.default_rng(1).random((h, w))]).clip(0, 255)).astype(np.uint8), 'RGBA').save(f'{OUT}/mist.webp', quality=42, method=6)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); what, *t = sys.argv[1:]; t = tuple(map(int, t)) or None
    def show(a, n): to8(a).resize((min(W, 1920), min(W, 1920) * 9 // 16), Image.LANCZOS).save(f'{WORK}/{n}.png')
    if what == 'mist': mist()
    if what == 'title':
        import paint_title; st, m = paint_title.paint(f'{WORK}/{RAW}', W, H, t); publish('title', split(st, m), (4, 9, 16, 30)); blurred(st[0][..., :3]); to8(st[-1]).save(f'{WORK}/title.png'); readme(st[-1], 'title')
    if what == 'map':
        import paint_map; f = f'{WORK}/{RAW}-map.exr'; a, b = paint_map.paint(f, W, H, t), paint_map.paint(f, W, H, t, True); show(a, 'map'); show(b, 'map-veil'); readme(a, 'map'); publish('map', [a, b], (0, 0))
    if what in ('victory', 'defeat'):
        import paint_ends; a = paint_ends.paint(f'{WORK}/{RAW}', what, W, H, t); show(a, what); readme(a, what); publish(what, [a], (0,))
    if what.startswith('battle-'):
        import paint_battles; a = paint_battles.paint(f'{WORK}/{RAW}', what[7:], W, H, t); show(a, what); readme(a, what); publish(what, [a], (0,), f"blur: '{tiny(a)}', ")
    if what.startswith('home-'):
        import paint_homes; n = what[5:]; a, D = paint_homes.paint(f'{WORK}/{RAW}', n, W, H, t); show(a, what); to8(a).resize((960, 540), Image.LANCZOS).save(f'{OUT}/{what}-small.webp', quality=74, method=6); publish(what, paint_homes.peel(a, D, paint_homes.CUTS[n], W), (.35, .8, 1.7))
