"""How bright the front ranks are in the finished picture, over their own shape: measure.py <near.exr[,tiles...]> <picture.png>
Green skin should stand at 25-40 % and stay green; black belongs in the folds only."""
import sys
import numpy as np, OpenEXR
from PIL import Image
c = {k: v for p in OpenEXR.File(sys.argv[1], separate_channels=True).parts for k, v in p.channels.items()}; ix = np.asarray(next(v.pixels for k, v in c.items() if 'Index' in k)); im = np.asarray(Image.open(sys.argv[2]).convert('RGB').resize(ix.shape[::-1])) / 255.
R, G, B = im[..., 0], im[..., 1], im[..., 2]; y = .2126 * R + .7152 * G + .0722 * B
for i, n in ((1, 'orcs and goblins'), (2, 'skeletons'), (3, 'ogre')):
    m = np.abs(ix - i) < .01
    if m.sum() < 50: continue
    skin = m & (G > R * 1.08) & (G > B * 1.15); q = lambda k: ' '.join(f'{v * 100:.0f}' for v in np.percentile(y[k], (5, 25, 50, 75, 95))) if k.sum() else '-'
    print(f'{n}: all {q(m)} %   green skin {q(skin)} % ({skin.sum() / m.sum() * 100:.0f} % of the shape)   below 4 %: {(y[m] < .04).mean() * 100:.0f} %')
