# Pack ambientCG 1K-JPG sets into two WebPs each:
#   <Set>_c.webp : RGB = Color * AmbientOcclusion (AO baked into colour, per the art pipeline)
#   <Set>_n.webp : RGB = NormalGL.x, NormalGL.y, Displacement (height for height-blended splatting)
import sys, glob, os
from PIL import Image, ImageChops
src, out = sys.argv[1], sys.argv[2]
for s in sys.argv[3:]:
    d = os.path.join(src, s)
    g = lambda k: glob.glob(os.path.join(d, f'*_{k}.jpg'))
    c = Image.open(g('Color')[0]).convert('RGB').resize((1024, 1024), Image.LANCZOS)
    ao = g('AmbientOcclusion')
    if ao:
        a = Image.open(ao[0]).convert('L').resize((1024, 1024), Image.LANCZOS)
        a = a.point(lambda v: int(255 * (0.35 + 0.65 * v / 255)))  # soften: AO multiplies at most 0.35
        c = ImageChops.multiply(c, Image.merge('RGB', (a, a, a)))
    c.save(os.path.join(out, f'{s}_c.webp'), quality=82, method=6)
    n = Image.open(g('NormalGL')[0]).convert('RGB').resize((512, 512), Image.LANCZOS)
    hs = g('Displacement')
    h = Image.open(hs[0]).convert('L').resize((512, 512), Image.LANCZOS) if hs else Image.new('L', (512, 512), 128)
    nr, ng, _ = n.split()
    Image.merge('RGB', (nr, ng, h)).save(os.path.join(out, f'{s}_n.webp'), quality=80, method=6)
    print(s, os.path.getsize(os.path.join(out, f'{s}_c.webp')) // 1024, 'KB', os.path.getsize(os.path.join(out, f'{s}_n.webp')) // 1024, 'KB')
