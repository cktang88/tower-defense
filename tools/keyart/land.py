"""The shape of the campaign land, shared by the Blender half (map.py) and the painter (paint_map.py). Map units, x east, y north."""
import numpy as np
from noise import fbm, noise, ridged, ss

# where the places lie: x, y (the old picture's z is -y); the pins on the page are these points seen by the camera
STOPS = {'light': (-45, -15), 'wings': (-37, 7), 'shelf': (-20, -9), 'hand': (-9, 13), 'siege': (6, -7.2), 'tide': (14.9, 9.4), 'lean': (29.1, 7.8), 'winter': (20.9, 27), 'fronts': (43.3, 19.3), 'drop': (51.9, 5.3), 'warlord': (60.8, 22.5)}
WAY = [(-66, -25), *[STOPS[k] for k in ('light', 'wings', 'shelf', 'hand', 'siege', 'tide', 'lean', 'winter', 'fronts', 'drop')], (62, 8.5), STOPS['warlord']]


def line(P, n=900):
    P = np.asarray(P, float); d = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; t = np.linspace(0, d[-1], n); m = np.gradient(P, d, axis=0) * .8; i = np.clip(np.searchsorted(d, t) - 1, 0, len(P) - 2); h = (d[i + 1] - d[i])[:, None]; u = (t - d[i])[:, None] / h
    q = (2 * u**3 - 3 * u**2 + 1) * P[i] + (u**3 - 2 * u**2 + u) * h * m[i] + (-2 * u**3 + 3 * u**2) * P[i + 1] + (u**3 - u**2) * h * m[i + 1]
    k = ss(0, 4, np.minimum.reduce([np.hypot(q[:, 0] - a, q[:, 1] - b) for a, b in P])); w = np.linspace(0, 60, n); return q + k[:, None] * 1.1 * np.stack([noise(w, 3.0) - .5, noise(w, 9.0) - .5], -1) * 2 # it winds, it is no compass curve


ROAD = line(WAY)


def off(x, y, L=ROAD, step=2):
    from_ = np.full(np.shape(x), 1e9, np.float32)
    for a, b in L[::step]: from_ = np.minimum(from_, (x - a) ** 2 + (y - b) ** 2)
    return np.sqrt(from_)


rift = lambda y: 56.8 - .14 * y + np.sin(-y * .09 + 1) * 1.5 + np.sin(-y * .31) * .7 + 1.6 * (fbm(y * .35, 4.0, 0, 4, 5) - .5)
snow = lambda x, y: ss(-.24, .26, 1 + 1.5 * ss(30, 62, y) * ss(52, 40, x) - np.hypot((x - 6) / 43, (np.minimum(y, 62) - 62) / 46) + (fbm(x * .06, y * .06, 0, 5, 2) - .5) * .95 + (fbm(x * .24, y * .24, 0, 5, 13) - .5) * .5) # one tongue of winter with a frayed edge
ash = lambda x, y: ss(50, 57, x + (fbm(x * .1, y * .1, 0, 5, 3) - .5) * 9)


def eroded(x, y, octaves=8, seed=0):
    """mountains with side valleys: every finer layer is held back where the slope is already steep"""
    a, s, t, dx, dy, e = 1.0, 0, 0, 0, 0, .06
    for o in range(octaves):
        n = noise(x, y, 0, seed + o); gx, gy = (noise(x + e, y, 0, seed + o) - n) / e, (noise(x, y + e, 0, seed + o) - n) / e; dx, dy = dx + gx * a, dy + gy * a
        s = s + a * (1 - np.abs(n * 2 - 1) * .9) / (1 + 1.5 * (dx * dx + dy * dy)); t += a; a *= .52; x, y = 1.62 * x + 1.18 * y + 5.3, -1.18 * x + 1.62 * y - 8.1
    return s / t


def height(x, y):
    """-> height, distance to the road, distance to the middle of the gorge"""
    d = off(x, y); g = np.abs(x - rift(y)); flat = ss(1.2, 8, d); places = np.minimum.reduce([np.hypot(x - a, y - b) for a, b in STOPS.values()])
    edge = np.maximum(np.maximum(ss(27, 62, y), ss(54, 92, np.abs(x + (x > 0) * -12)) * .75), ss(-27, -44, y) * .3); m = eroded(x * .055 + 3, y * .055, 9, 11) * .55 + .6 * ridged(x * .042, y * .042, 2, 8, 23) ** 1.25
    hills = 5.6 * np.clip(eroded(x * .055 + 9, y * .055 + 4, 8, 4) - .30, 0, 1) * 2.2 + 1.3 * (fbm(x * .16, y * .16, 0, 6, 6) - .5); h = (edge * (1 + 30 * m) + ss(2, 13, d) * hills) * flat * ss(1.5, 7, places + 1.5) + .35 * fbm(x * .3, y * .3, 0, 5, 7)
    h = h + ss(8, 30, y) * snow(x, y) * 1.5 * fbm(x * .1, y * .1, 0, 5, 12) - .10 * ss(1.0, .35, d)
    wall = (g + 1.3 * (ridged(x * .32, y * .32, 0, 5, 9) - .45)) * .66; depth = ss(4.6, 1.9, wall); h = h * (1 - .8 * depth) - depth * (6.2 + 1.0 * np.floor(np.clip((3.6 - wall) * 1.5, 0, 3)) * .5) # stepped walls down to the water
    return h, d, g
