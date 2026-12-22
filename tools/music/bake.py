#!/usr/bin/env python3
"""Cuts the recordings in public/assets/music from the full pieces (docs/research/music.md, section 10).

  python3 tools/music/bake.py <folder with <page name>/a.mp3>  [file ...]        needs ffmpeg and numpy

Cuts lie on bar lines: the pieces keep one tempo from bar 1 at 0:00, so bar n begins at n * beats * 60 / tempo.
The MP3 has no bit reservoir: every frame stands alone, so the game can decode any stretch of it by itself and join
stretches without a gap (src/music/player.ts). Every file comes out at -16 LUFS.
"""
import subprocess, sys, os, re
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '../../public/assets/music'); SR = 44100
# file: page name, tempo, beats in a bar, first bar, last bar (None: the end), kbit/s, share of the slow loudness changes that is evened out
FILES = {
    'musica-immortalium': ('musica-immortalium', 105, 3, 0, 114, 96, 0),
    'these-forlorn-lands': ('these-forlorn-lands', 92, 4, 0, None, 112, 0),
    'the-ragged-coast': ('the-ragged-coast', 110, 4, 0, 80, 112, .4),
    'ancestries-origins': ('ancestries-origins', 92, 3, 0, None, 112, 0),
    'the-iron-vow': ('the-iron-vow', 136, 4, 0, None, 96, .5),
    'caravan': ('caravan', 88, 4, 0, 72, 96, 0),
    'ancient-monolith': ('ancient-monolith', 115, 4, 24, 109, 112, 0),
    'ancient-monolith-calm': ('ancient-monolith', 115, 4, 0, 23, 112, 0),
    'the-broken': ('the-broken', 140, 4, 9, 118, 96, 0),
    'false-overseer': ('false-overseer', 105, 4, 0, None, 112, 0),
    'betrayal': ('betrayal', 132, 4, 0, 73, 112, 0),
    'new-beginnings': ('new-beginnings', 115, 4, 0, None, 112, 0),
    'safe-haven': ('safe-haven', 120, 4, 72, None, 112, 0),
}
TITLE = {'ancestries-origins': 'Ancestries & Origins'}

def lufs(args):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', *args, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
    s = r[r.rindex('Summary'):]
    return float(re.search(r'I:\s+(-?[\d.]+)', s)[1]), float(re.search(r'Peak:\s+(-?[\d.]+)', s)[1])

def even(x, share, bar):
    """moves the slow changes of loudness (about four bars) towards their middle"""
    n = int(SR * bar); e = np.array([np.sqrt((x[i:i + n] ** 2).mean() + 1e-12) for i in range(0, len(x), n)])
    d = 20 * np.log10(e); mid = np.median(d); d = np.clip(d, mid - 15, None); d = np.convolve(np.pad(d, 2, 'edge'), np.ones(5) / 5, 'valid')
    g = np.interp(np.arange(len(x)), (np.arange(len(d)) + .5) * n, 10 ** ((mid - d) * share / 20))
    return x * g[:, None]

def bake(name, src):
    page, bpm, beats, a, b, rate, share = FILES[name]
    bar = 60 / bpm * beats; t0 = a * bar
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{src}/{page}/a.mp3', '-ar', str(SR), '-ac', '2', '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)
    x = x[round(t0 * SR):None if b is None else round((b * bar + .1) * SR)]
    if share: x = even(x, share, bar)
    if b is None: # nothing after the last sound
        last = np.where(np.abs(x).max(1) > 1e-3)[0][-1]; x = x[:last + SR // 5]
    if a: x[:220] *= np.linspace(0, 1, 220)[:, None]
    x[-2000:] *= np.linspace(1, 0, 2000)[:, None]
    tmp = f'/tmp/bake-{os.getpid()}.wav'; pcm = ['-f', 'f32le', '-ar', str(SR), '-ac', '2']
    subprocess.run(['ffmpeg', '-y', '-v', 'error', *pcm, '-i', '-', '-c:a', 'pcm_f32le', tmp], input=x.astype(np.float32).tobytes(), check=True)
    i, _ = lufs(['-i', tmp]); out = f'{OUT}/{name}.mp3'
    title = TITLE.get(page, page.replace('-', ' ').title())
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', tmp, '-af', f'volume={-16 - i}dB,alimiter=limit=0.8:level=false:attack=5:release=80', '-c:a', 'libmp3lame', '-b:a', f'{rate}k', '-reservoir', '0',
                    '-write_xing', '0', '-map_metadata', '-1', '-id3v2_version', '3', '-metadata', f'title={title}', '-metadata', 'artist=Lennart Hassels',
                    '-metadata', 'copyright=CC BY 4.0 https://creativecommons.org/licenses/by/4.0/ - shortened, levels adjusted', out], check=True)
    os.remove(tmp); j, p = lufs(['-i', out])
    print(f'{name:24}{len(x) / SR:7.1f} s {os.path.getsize(out) / 1e6:5.2f} MB  {i:6.1f} -> {j:5.1f} LUFS, peak {p:5.1f}', flush=True)

for n in sys.argv[2:] or FILES: bake(n, sys.argv[1])
