#!/usr/bin/env python3
"""Builds the army's horns and drums (public/assets/warcalls) from real recordings: python3 tools/warcalls/bank.py <raw> <out>
<raw> holds fs/ (Freesound), iowa/ (University of Iowa MIS), vsco/ (VSCO 2 CE) and vcsl/ (VCSL). Needs numpy, scipy, ffmpeg.
Which file, where from and under what licence: docs/research/assets.md. Every clip is several real takes at once, dry; distance and valley are added in the game."""
import subprocess, sys
import numpy as np
from scipy import signal
SR = 44100
RAW, OUT = sys.argv[1], sys.argv[2]
rng = np.random.default_rng(7)
_c = {}

def load(f):
    if f not in _c:
        r = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{RAW}/{f}', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
        _c[f] = np.frombuffer(r, '<f4').astype(np.float64)
    return _c[f]

def cut(f, a, b): return load(f)[int(a * SR):int(b * SR)]
def db(v): return 10 ** (v / 20)
def rms(x): return np.sqrt((x[np.abs(x) > np.abs(x).max() * 0.05] ** 2).mean())

def speed(x, ratio, bend=None):
    """like a tape: slower is lower. bend: cents over the time of the result, as [(s, cents)...]"""
    n = int(len(x) / ratio)
    r = np.full(n, ratio)
    if bend: r *= 2 ** (np.interp(np.arange(n) / SR, *zip(*bend)) / 1200)
    p = np.cumsum(r); p = p[p < len(x) - 2]
    return np.interp(p, np.arange(len(x)), x)

def hold(x, sec, a=0.55, b=0.3, f=0.35):
    """a player holds the note: the steady middle (from a s to b s before the end) is laid over itself with long equal-power crossfades"""
    n, A, B, F = int(sec * SR), int(a * SR), len(x) - int(b * SR), int(f * SR)
    if len(x) >= n: return x[:n]
    y = x[:B].copy(); mid = x[A:B]; w = np.sin(np.linspace(0, np.pi / 2, F))
    while len(y) < n:
        y[-F:] = y[-F:] * w[::-1] + mid[:F] * w; y = np.concatenate([y, mid[F:]])
    return y[:n]

def env(x, pts):
    t = np.arange(len(x)) / SR
    return x * np.interp(t, *zip(*pts))
def mix(parts, tail=0.0):
    n = max(int(t * SR) + len(x) for t, x, _ in parts) + int(tail * SR); y = np.zeros(n)
    for t, x, g in parts: i = int(t * SR); y[i:i + len(x)] += x * g
    return y
def filt(x, lo=None, hi=None, order=2):
    if lo: x = signal.sosfilt(signal.butter(order, lo, 'hp', fs=SR, output='sos'), x)
    if hi: x = signal.sosfilt(signal.butter(order, hi, 'lp', fs=SR, output='sos'), x)
    return x
def ends(x, a=0.004, r=0.08):
    x = x.copy(); A, R = int(a * SR), int(r * SR); x[:A] *= np.linspace(0, 1, A); x[-R:] *= np.cos(np.linspace(0, np.pi / 2, R)) ** 2; return x

HZ = {n: 440 * 2 ** ((m - 69) / 12) for n, m in dict(D1=26, Eb1=27, A1=33, Bb1=34, C2=36, Db2=37, D2=38, Eb2=39, E2=40, F2=41, G2=43, Ab2=44, A2=45, Bb2=46, Db3=49, D3=50, Eb3=51, F3=53, Ab3=56, A3=57, Bb3=58, D4=62, A4=69).items()}
def brass(inst, take, to, sec, cents=0.0):
    """one brass player: a fortissimo note of the Iowa samples, brought to the wanted pitch, held, scooped up to the note and let fall at its end"""
    x = load(f'iowa/{inst}.ff.{take}.stereo.aif'); x = x[np.argmax(np.abs(x) > np.abs(x).max() * 0.05):]
    r = HZ[to] / HZ[take] * 2 ** (cents / 1200)
    x = hold(x, sec * r + 0.05, 0.5, 0.45, 0.35)
    s = 25 + rng.random() * 35; L = len(x) / r / SR
    x = speed(x, r, [(0, -s), (0.12 + rng.random() * 0.1, 0), (L - 0.7, 0), (L, -70 - rng.random() * 50)])
    return x / rms(x) * 0.1

def section(players, sec, swell):
    p = []
    for inst, take, to, g in players:
        d = 0.0 if not p else rng.random() * 0.11
        x = brass(inst, take, to, sec - d, rng.normal() * 7)
        p.append((d, env(x, [(0, 0.0), (0.05, 0.75), (0.25, 0.62), (swell * sec, 1.0), (sec - d - 0.75, 0.95), (sec - d - 0.05, 0.0), (sec, 0)]), g))
    return mix(p)

BT, TT, TU, HN = 'BassTrombone', 'TenorTrombone', 'Tuba', 'Horn'
def takes(parts, sec):
    """several takes of an old horn at once; parts: file, from, to, its pitch, wanted pitch, delay, gain"""
    out = []
    for f, a, b, hz, to, d, g in parts:
        x = cut(f, a, b); x = speed(x, to / hz); x = x[:int((sec - d) * SR)]; L = len(x) / SR
        out.append((d, env(x / rms(x) * 0.1, [(0, 0), (0.14, 0.8), (0.5, 1), (L - 0.8, 1), (L, 0)]), g))
    return mix(out)

D2, D3, D4, A2, A3 = (HZ[k] for k in ('D2', 'D3', 'D4', 'A2', 'A3'))
COW, RAM, HUNT = 'fs/479998.mp3', 'fs/479310.mp3', 'fs/882943.mp3'
LONG, ALP1, ALP2, ALP3 = 'fs/192680.mp3', 'fs/755817.mp3', 'fs/755354.mp3', 'fs/755422.mp3'
def hit(files, spread=0.012, rate=1.0, lo=28, hi=None, jit=0.0):
    """many hands, one stroke: several drums within a few hundredths of a second"""
    p = []
    for i, (f, r, g) in enumerate(files):
        x = load(f); x = x[max(0, np.argmax(np.abs(x) > np.abs(x).max() * 0.08) - 60):]
        p.append((0 if i == 0 else rng.random() * spread, speed(x / np.abs(x).max(), r * rate), g))
    return filt(mix(p), lo, hi)
GM1, GM2, GM3 = (f'vsco/EthnicLargeMallet_hit_{k}.wav' for k in ('ff_1', 'ff_2', 'f_1'))
GS = 'vsco/EthnicLargeSticks_hit_fff_1.wav'; GH = 'vsco/EthnicLargeHand_hit_ff_1.wav'
B1, B2, B3 = 'vsco/bdrum_fff_1.wav', 'vsco/bdrum_fff_2.wav', 'vsco/bdrum3_fff_1.wav'; N1, N2 = 'vcsl/BDrumNew_hit_v7_rr1_Sum.wav', 'vcsl/BDrumNew_hit_v7_rr2_Sum.wav'
TL1, TL2, TH1, TH2 = (f'vcsl/Tom{k}_Mid.wav' for k in ('L_HitM_v4_rr1', 'L_HitM_v4_rr2', 'H_HitM_v4_rr1', 'H_HitM_v4_rr2'))
R1, R2, R3, R4 = (f'vcsl/RopeSnare_low_{k}.wav' for k in ('tsn_Main_vl4_rr1', 'tsn_Main_vl4_rr4', 'ns_Main_vl3_rr1', 'ns_Main_vl3_rr2'))
F1, F2, F3 = 'vcsl/HDrumL_Hit_v3_rr1_Sum.wav', 'vcsl/HDrumL_Hit_v3_rr2_Sum.wav', 'vcsl/HDrumS_Hit_v3_rr2_Sum.wav'; FM = 'vcsl/HDrumL_HitMuted_v3_rr1_Sum.wav'
T = [f'vsco/tenor_fff_{i}.wav' for i in (1, 2, 3, 4)]

def fade(x, sec, r): return ends(x[:int(sec * SR)], 0.002, r)
def cresc(x, a, b, pts): return ends(env(x[int(a * SR):int(b * SR)], pts), 0.02, 0.1)

CLIPS = {
    # ---- horns. Ten low brass players on an open fifth; the long horns of a Bhutanese festival; eight alphorns; single old horns
    'host': lambda: section([(TT, 'D3', 'D3', 1), (TT, 'Eb3', 'D3', .9), (TT, 'Db3', 'D3', .8), (TT, 'A2', 'A2', .8), (BT, 'A2', 'A2', .7), (BT, 'D2', 'D2', .7), (BT, 'Eb2', 'D2', .6), (TU, 'D2', 'D2', .6), (HN, 'D3', 'D3', .8), (HN, 'A2', 'A2', .7)], 4.8, .7),
    'iron': lambda: section([(BT, 'D2', 'D2', 1), (BT, 'Eb2', 'D2', .8), (BT, 'A2', 'A2', .8), (TT, 'A2', 'A2', .7), (TT, 'D3', 'D3', .7), (HN, 'D2', 'D2', .8), (HN, 'A2', 'A2', .8), (HN, 'D3', 'D3', .8), (TU, 'D2', 'D2', .8), (TU, 'A1', 'A1', .6)], 2.3, .45),
    'long': lambda: filt(takes([(LONG, 27.2, 33.1, 86.1, D2, 0, 1), (LONG, 8.25, 12.8, 86.1, D2 * 1.003, .12, .8)], 5.3), 40, 7000),
    'long2': lambda: filt(takes([(LONG, 145.5, 149.5, 89.6, D2, 0, .8), (LONG, 123.72, 128.25, 86.1, D2 * .998, .07, 1)], 4.9), 40, 7000),
    'alp': lambda: filt(takes([(ALP1, 81.0, 84.0, 279.0, HZ['G2'] * 2, 0, 1), (ALP2, 18.6, 21.9, 279.0, HZ['G2'] * 2.004, .12, .9), (ALP3, 52.0, 55.2, 279.0, HZ['G2'] * 1.997, .2, .9)], 4.2), 60, 6000),
    'dry': lambda: filt(takes([(COW, .55, 3.5, 499.0, A3, 0, 1), (HUNT, 1.3, 5.6, 412.5, A3, .1, .9), (RAM, 1.72, 3.95, 496.0, A3, .05, .7)], 4.2), 100, 7000),
    'shrill': lambda: filt(takes([(RAM, 1.72, 3.95, 496.0, A3 * 2, 0, .8), (HUNT, 1.3, 3.8, 412.5, A3 * 2, .03, 1)], 2.4), 150, 9000),
    'ram': lambda: filt(takes([(RAM, 1.72, 3.95, 496.0, D4, 0, 1), (RAM, 2.0, 3.95, 496.0, D4 * 1.004, .15, .6)], 3.7), 120, 8000),
    'far': lambda: filt(takes([(HUNT, 1.3, 6.2, 412.5, D4 * 2, 0, 1), (HUNT, 1.5, 5.4, 412.5, A3 * 2, .07, .8)], 3.6), 200, 9000),
    # ---- drums. Every stroke is three to six real drums
    'great': lambda: fade(hit([(B1, 1, 1), (GM1, .8, .9), (N1, 1, .8), (GM2, .72, .7), (B3, .9, .7)], .016), 2.6, 1.5),
    'great2': lambda: fade(hit([(B2, .97, 1), (GM2, .82, .9), (N2, 1, .8), (GM3, .75, .7), (GS, .7, .5)], .016), 2.4, 1.4),
    'war': lambda: fade(hit([(GM1, 1, 1), (TL1, .8, .7), (GM3, .92, .8), (T[0], .8, .5), (N2, 1.1, .5)], .014, lo=40), 1.2, .7),
    'war2': lambda: fade(hit([(GM2, 1.02, 1), (TL2, .82, .7), (GM1, .94, .7), (T[1], .82, .5)], .014, lo=40), 1.1, .6),
    'field': lambda: fade(hit([(R1, 1, 1), (R2, .97, .9), (R3, .9, .9), (R4, 1.03, .7), (T[2], .85, .6)], .013, lo=45), 1.1, .6),
    'field2': lambda: fade(hit([(R4, 1.02, 1), (R3, .95, .9), (T[3], .9, .6)], .013, lo=45), .8, .5),
    'light': lambda: fade(hit([(TH1, 1.15, 1), (T[1], 1.3, .8), (F3, 1.1, .6)], .01, lo=70), .55, .35),
    'light2': lambda: fade(hit([(TH2, 1.22, 1), (T[3], 1.4, .8), (T[0], 1.36, .5)], .01, lo=70), .5, .3),
    'frame': lambda: fade(hit([(F1, .9, 1), (F2, .94, 1), (F1, .8, .8), (F2, 1, .7)], .014, lo=45), 1.4, .8),
    'frame2': lambda: fade(hit([(FM, 1, 1), (F3, .9, .8), (FM, .92, .8)], .01, lo=60), .7, .4),
    'timp': lambda: fade(hit([('vsco/Timpani3_Hit_v4_rr1_Sum.wav', D2 / 71.6, 1), ('vsco/Timpani3_Hit_v4_rr2_Sum.wav', D2 / 71.3, .8), ('vsco/Timpani2_Hit_v4_rr1_Sum.wav', D2 / 59.2 / 1.3348, .5)], .008), 1.9, 1.1),
    'roll': lambda: cresc(speed(load('vsco/Timpani3_Roll_v5_rr1_Sum.wav'), D2 / 71.6), 1, 5.2, [(0, .04), (2.5, .3), (4.15, 1), (4.2, 1)]),
    'quake': lambda: cresc(mix([(0, load('vcsl/bassdrum_roll_ff.wav'), 1), (0, speed(load('vsco/bdrum_roll1.wav'), .8)[int(1 * SR):], .5)]), .5, 6.0, [(0, .05), (3.5, .5), (5.3, 1), (5.5, 1)]),
    'cym': lambda: ends(filt(load('vcsl/susCymb1_cresc_4s.wav'), 200)[int(.4 * SR):int(5.4 * SR)], .02, 1.6),
}
RATE = {'light': '56k', 'light2': '56k'}
only = sys.argv[3:]
total = 0
for name, make in CLIPS.items():
    if only and name not in only: continue
    x = ends(make()); x = x / np.abs(x).max() * 0.84
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', RATE.get(name, '64k'), '-map_metadata', '-1', '-id3v2_version', '0', f'{OUT}/{name}.mp3'], input=x.astype('<f4').tobytes(), check=True)
    n = len(open(f'{OUT}/{name}.mp3', 'rb').read()); total += n
    print(f'{name:8s} {len(x) / SR:5.2f} s {n / 1024:5.1f} kB')
print(f'{total / 1024:.0f} kB')
