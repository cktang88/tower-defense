#!/usr/bin/env python3
"""Pack CC0 Poly Haven PBR scans into the structure detail atlas.

    python3 tools/structures-textures.py [--cache .cache/polyhaven]

Output: public/assets/textures/structures/detail.webp, 1536 x 512, three 512^2 cells
(stone | wood | metal). Per cell: R = albedo luminance detail (mean 0.5), G/B = OpenGL normal x/y.
The structure material samples it triplanar in object space (src/render/structures/materials.ts) on
top of the per-vertex albedo, so the merged procedural + kit geometry gets real surface relief.
Sources (all CC0, polyhaven.com): rock_wall_08, worn_planks, rusty_metal_02.
"""
import json, os, sys, urllib.request
from PIL import Image, ImageOps, ImageStat

SETS = [('stone', 'rock_wall_08', 0.16), ('wood', 'worn_planks', 0.14), ('metal', 'rusty_metal_02', 0.12)]
CELL = 512
args = sys.argv[1:]
cache = args[args.index('--cache') + 1] if '--cache' in args else '.cache/polyhaven'
os.makedirs(cache, exist_ok=True)
out_dir = 'public/assets/textures/structures'
os.makedirs(out_dir, exist_ok=True)


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'structures-textures/1.0'}))


def fetch(asset, kind):
    path = os.path.join(cache, f'{asset}_{kind}_1k.jpg')
    if not os.path.exists(path):
        files = json.load(get(f'https://api.polyhaven.com/files/{asset}'))
        with open(path, 'wb') as f:
            f.write(get(files[kind]['1k']['jpg']['url']).read())
    return Image.open(path)


atlas = Image.new('RGB', (CELL * 3, CELL))
for i, (name, asset, contrast) in enumerate(SETS):
    diff = ImageOps.grayscale(fetch(asset, 'Diffuse')).resize((CELL, CELL), Image.LANCZOS)
    st = ImageStat.Stat(diff)
    mean, sd = st.mean[0], max(st.stddev[0], 1)
    # normalise luminance: mean 0.5, fixed contrast so every set modulates the base albedo equally
    lum = diff.point(lambda v: max(0, min(255, int(round(127.5 + (v - mean) / sd * contrast * 255)))))
    nor = fetch(asset, 'nor_gl').convert('RGB').resize((CELL, CELL), Image.LANCZOS)
    r, g, _ = nor.split()
    cell = Image.merge('RGB', (lum, r, g))
    atlas.paste(cell, (i * CELL, 0))
    print(f'{name:6s} <- {asset} (lum mean {mean:.1f} sd {sd:.1f})')
atlas.save(os.path.join(out_dir, 'detail.webp'), 'WEBP', quality=86, method=6)
print('wrote', os.path.join(out_dir, 'detail.webp'))
