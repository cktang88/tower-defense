"""Noise for ground, clouds and mist: numpy, any shape."""
import numpy as np


def _hash(x, y, z, seed):
    h = (x.astype(np.int64) * 374761393 + y.astype(np.int64) * 668265263 + z.astype(np.int64) * 2147483647 + seed * 1274126177) & 0xffffffff
    h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
    return ((h ^ (h >> 16)) & 0xffffff) / 16777215.0


def noise(x, y, z=0.0, seed=0):
    """value noise, 0..1, quintic"""
    x, y, z = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float), np.asarray(z, float))
    X, Y, Z = np.floor(x), np.floor(y), np.floor(z); f, g, h = x - X, y - Y, z - Z
    f, g, h = (t * t * t * (t * (t * 6 - 15) + 10) for t in (f, g, h)); o = 0
    for i in (0, 1):
        for j in (0, 1):
            for k in (0, 1):
                o = o + _hash(X + i, Y + j, Z + k, seed) * (f if i else 1 - f) * (g if j else 1 - g) * (h if k else 1 - h)
    return o


def fbm(x, y, z=0.0, octaves=5, seed=0, gain=0.5):
    a, s, t = 1.0, 0, 0
    for o in range(octaves):
        s = s + a * noise(x, y, z, seed + o * 17); t += a; a *= gain
        x, y, z = x * 2.03 + 11.7, y * 2.03 - 5.3, np.asarray(z) * 2.03 + 3.1
    return s / t


def ridged(x, y, z=0.0, octaves=6, seed=0, gain=0.5):
    a, s, t, w = 1.0, 0, 0, 1
    for o in range(octaves):
        n = (1 - np.abs(noise(x, y, z, seed + o * 13) * 2 - 1)) ** 2 * w; s = s + a * n; t += a; a *= gain; w = np.clip(n * 1.8, 0, 1)
        x, y, z = x * 2.07 + 5.3, y * 2.07 + 11.9, np.asarray(z) * 2.07 - 7.7
    return s / t


def ss(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
