#!/usr/bin/env python3
"""Bakes the reaction labels (src/render/elements/callouts.ts) into one small mask atlas.

  pip install pillow fonttools && python3 tools/pack-callouts.py

R = letters, G = letters grown by an outline, one 512 x 96 row per label. The font is Cinzel Bold (OFL, docs/CREDITS.md)
from @fontsource/cinzel, the game's title face.
"""
import io, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from fontTools.ttLib import TTFont

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
f = TTFont(os.path.join(root, 'node_modules/@fontsource/cinzel/files/cinzel-latin-700-normal.woff')); f.flavor = None
buf = io.BytesIO(); f.save(buf)
W, H, K = 512, 96, 3
rows = ['STEAM', 'FLASHFIRE', 'SHATTER', 'LIVE WIRE', 'GROUNDING']  # order: LABELS in callouts.ts
out = Image.new('RGB', (W, H * len(rows)))
font = ImageFont.truetype(io.BytesIO(buf.getvalue()), 62 * K)
for i, t in enumerate(rows):
    m = Image.new('L', (W * K, H * K)); d = ImageDraw.Draw(m)
    sp = 6 * K; w = sum(d.textlength(ch, font=font) for ch in t) + sp * (len(t) - 1); x = (W * K - w) / 2
    assert x > 8 * K, f'{t} is cut off by the side of the picture'
    for ch in t:
        d.text((x, H * K / 2), ch, font=font, fill=255, anchor='lm'); x += d.textlength(ch, font=font) + sp
    o = m.filter(ImageFilter.MaxFilter(6 * K + 1 | 1)).filter(ImageFilter.GaussianBlur(1.5 * K))
    s = (W, H)
    out.paste(Image.merge('RGB', (m.resize(s, Image.LANCZOS), o.resize(s, Image.LANCZOS), Image.new('L', s))), (0, i * H))
out.save(os.path.join(root, 'public/assets/ui/callouts.png'), optimize=True)
