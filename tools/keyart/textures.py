"""Unpacks the game's texture files into PNG for Blender: python textures.py"""
import glob, os
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(os.environ['KEYART'], 'tex'); A = os.path.join(HERE, '../../public/assets/'); os.makedirs(OUT, exist_ok=True)
for f in glob.glob(A + 'models/horde/hero/*.avif') + glob.glob(A + 'textures/*/*.webp'): Image.open(f).convert('RGB').save(os.path.join(OUT, os.path.basename(f).rsplit('.', 1)[0] + '.png'))
