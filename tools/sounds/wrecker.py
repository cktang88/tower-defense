#!/usr/bin/env python3
"""The sounds of the Wrecking Ball, from CC0 recordings (docs/research/assets.md): python3 tools/sounds/wrecker.py <raw>
<raw> holds wm/ (100 CC0 metal and wood SFX) and wi/ (Chain Winch Sounds), both from OpenGameArt. Needs numpy, scipy, ffmpeg.
Every take: file, pitch (0.6 plays it slower and lower), seconds it comes in, level, and below which frequency it is kept."""
import subprocess, sys
import numpy as np
from scipy.signal import butter, sosfilt
RAW, OUT, SR = sys.argv[1], 'public/assets/sounds', 32000
CLIPS = {
    # the ball meets bodies: cast iron, wood and armour, short
    'ball-hit': (0.5, [('wm/metal_slam_01.ogg', 0.8, 0, 1, 5200), ('wm/wood_slam_04.ogg', 0.7, 0.004, 0.8, 3000), ('wm/metal_hit_03.ogg', 0.62, 0.01, 0.16, 6000)]),
    # it meets somebody as heavy as itself: a toll of iron, and the chain jumps
    'ball-stop': (1.1, [('wm/metal_slam_01.ogg', 0.52, 0, 1, 4200), ('wm/wood_slam_03.ogg', 0.6, 0, 0.5, 2600), ('wm/metal_hit_03.ogg', 0.45, 0.006, 0.34, 5000), ('wm/metal_falling_02.ogg', 0.6, 0.12, 0.13, 5200)]),
    # the chain under load as the ball goes by
    'ball-swing': (0.95, [('WINCH', 0.72, 0, 1, 3600), ('wm/wood_squeak_01.ogg', 0.5, 0.18, 0.14, 1800)]),
}
WINCH = 'wi/winch - Marker #7.wav'

def take(f, pitch, low):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{RAW}/{f}', '-ac', '1', '-ar', str(int(SR / pitch)), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(r, '<f4').astype(float)
    x = sosfilt(butter(2, low, 'low', fs=SR, output='sos'), x)
    on = np.argmax(np.abs(x) > 0.04 * np.abs(x).max())
    x = x[max(0, on - 40):]
    return x / np.abs(x).max()

for name, (secs, takes) in CLIPS.items():
    n = int(secs * SR); y = np.zeros(n)
    for f, pitch, at, level, low in takes:
        x = take(WINCH if f == 'WINCH' else f, pitch, low); k = int(at * SR); x = x[:n - k]; y[k:k + len(x)] += x * level
    y = sosfilt(butter(2, 35, 'high', fs=SR, output='sos'), y)
    y *= np.minimum(1, np.linspace(0, secs / (0.12 if name == 'ball-swing' else 0.002), n)) * np.minimum(1, np.linspace(secs / 0.25, 0, n)) # in, and out
    y *= 0.8 / np.abs(y).max()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '64k', '-map_metadata', '-1', '-id3v2_version', '0', f'{OUT}/{name}.mp3'], input=y.astype('<f4').tobytes(), check=True)
