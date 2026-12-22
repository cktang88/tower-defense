"""Size and contrast of one monster of each kind from a tools/monsters/realsize.mts strip (frame 0 is empty ground).
Height and width are of the largest connected body (gaps up to 2 px bridged), so a stray tail tip or spear point does not
count; `light` is the lightest third of the figure against the road, `dark` its darker half against sunlit snow or sand
(sunlit ground is the 90 % value of tools/lightrender/road-tone.mts): one of the two must hold wherever it stands. contrast is WCAG contrast of the mean unit luminance against the ground behind it. Mean of three walk frames.
usage: BIOME=frost python3 -I tools/monsters/realsize.py strip.png zoom [crop_out.png]
"""
import math
import os
import sys
from PIL import Image

KINDS = 'goblin orc skeleton shaman imp wraith burrower ogre juggernaut boss'.split()
XS = [-34, -29, -24, -19, -14, -9, -1.5, 9, 18.5, 30]  # unit positions in realsize.mts, metres at zoom 85

SUNLIT = {'barrows': 0.31, 'frost': 0.58, 'inferno': 0.54}[os.environ.get('BIOME', 'barrows')]


def lin(c):
    c /= 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def lum(p):
    return 0.2126 * lin(p[0]) + 0.7152 * lin(p[1]) + 0.0722 * lin(p[2])


def largest(pts):
    left, best = set(pts), []
    while left:
        todo = [left.pop()]; comp = []
        while todo:
            x, y = todo.pop(); comp.append((x, y))
            for i in range(-2, 3):
                for j in range(-2, 3):
                    q = (x + i, y + j)
                    if q in left:
                        left.remove(q); todo.append(q)
        if len(comp) > len(best):
            best = comp
    return best


im = Image.open(sys.argv[1]).convert('RGB')
W, H = im.size
w = W // 4
f = H / 2 / math.tan(math.radians(19))
c = [w / 2 + x * f / 85 for x in XS]
edge = [0] + [(c[i] + c[i + 1]) / 2 for i in range(9)] + [w]
ground = im.crop((0, 0, w, H)).load()
frames = [im.crop((w * k, 0, w * k + w, H)).load() for k in (1, 2, 3)]
for i, kind in enumerate(KINDS):
    rows = []
    for u in frames:
        pts = {(x, y) for x in range(int(edge[i]), int(edge[i + 1])) for y in range(H // 5, 4 * H // 5)
               if sum(abs(a - b) for a, b in zip(u[x, y], ground[x, y])) > 24}
        body = largest(pts)
        if not body:
            continue
        xs, ys = [p[0] for p in body], [p[1] for p in body]
        a, g = sum(lum(u[p]) for p in pts) / len(pts), sum(lum(ground[p]) for p in pts) / len(pts)
        ls = sorted(lum(u[p]) for p in pts); n = len(ls); top, low = ls[-(n // 3):], ls[:n // 2]
        light = (sum(top) / len(top) + 0.05) / (g + 0.05); dark = (SUNLIT + 0.05) / (sum(low) / len(low) + 0.05)
        rows.append((max(ys) - min(ys) + 1, max(xs) - min(xs) + 1, len(pts), len(body) / len(pts), (max(a, g) + 0.05) / (min(a, g) + 0.05), light, dark))
    m = [sum(r[k] for r in rows) / len(rows) for k in range(7)]
    print(f'{kind:11s} h {m[0]:4.0f}  w {m[1]:4.0f}  area {m[2]:6.0f}  joined {m[3] * 100:3.0f}%  light {m[5]:.2f}  dark {m[6]:.2f}  contrast {m[4]:.2f}')
if len(sys.argv) > 3:
    im.crop((w, H // 2 - 120, 2 * w, H // 2 + 120)).resize((w * 2, 480), 0).save(sys.argv[3])
