"""Contrast of a horde crowd against its ground from a tools/monsters/biome.mts two-frame strip.
Frame 0 is the empty ground, frame 1 the crowd. Unit pixels = pixels that changed. Reports WCAG contrast of the mean
unit luminance and of the brightest / darkest decile (silhouette edge values) against the local ground.
usage: python3 -I tools/monsters/contrast.py strip.png [kinds,comma] [crop_out.png]
"""
import sys
from PIL import Image


def lin(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def lum(p):
    return 0.2126 * lin(p[0]) + 0.7152 * lin(p[1]) + 0.0722 * lin(p[2])


def cr(a, b):
    return (max(a, b) + 0.05) / (min(a, b) + 0.05)


im = Image.open(sys.argv[1]).convert('RGB')
W, H = im.size
w = W // 2
g = im.crop((0, 0, w, H)).load()
u = im.crop((w, 0, W, H)).load()
mask = []
for y in range(H):
    for x in range(w):
        a, b = g[x, y], u[x, y]
        if abs(a[0] - b[0]) + abs(a[1] - b[1]) + abs(a[2] - b[2]) > 24:
            mask.append((x, y))
kinds = sys.argv[2].split(',') if len(sys.argv) > 2 else ['all']
xs = sorted(p[0] for p in mask)
if not xs:
    print('no unit pixels'); sys.exit(1)
# split unit pixels into one band per kind along x (clusters are laid out left to right)
bands = []
lo, hi = xs[0], xs[-1]
# find gaps between clusters
cols = sorted(set(xs))
groups = [[cols[0], cols[0]]]
for c in cols[1:]:
    if c - groups[-1][1] > 6:
        groups.append([c, c])
    else:
        groups[-1][1] = c
while len(groups) > len(kinds):  # merge the closest pair
    i = min(range(len(groups) - 1), key=lambda i: groups[i + 1][0] - groups[i][1])
    groups[i] = [groups[i][0], groups[i + 1][1]]
    del groups[i + 1]
for k, (a, b) in zip(kinds, groups):
    pts = [p for p in mask if a <= p[0] <= b]
    L = sorted(lum(u[x, y]) for x, y in pts)
    ys = [p[1] for p in pts]
    gl = sorted(lum(g[x, y]) for x, y in pts)
    G = gl[len(gl) // 2]
    mean = sum(L) / len(L)
    hi10 = L[int(len(L) * 0.9)]
    lo10 = L[int(len(L) * 0.1)]
    print(f'{k:11s} px={len(pts):6d} h~{(max(ys) - min(ys)) / max(1, len(groups) and 1):.0f}px  mean {cr(mean, G):.2f}  light10 {cr(hi10, G):.2f}  dark10 {cr(lo10, G):.2f}   (unit L {mean:.3f}, ground L {G:.3f})')
if len(sys.argv) > 3:
    bx = [p[0] for p in mask]; by = [p[1] for p in mask]
    x0, x1, y0, y1 = max(0, min(bx) - 30), min(w, max(bx) + 30), max(0, min(by) - 30), min(H, max(by) + 30)
    c = im.crop((w + x0, y0, w + x1, y1))
    c = c.resize((c.width * 3, c.height * 3), Image.NEAREST)
    c.save(sys.argv[3])
