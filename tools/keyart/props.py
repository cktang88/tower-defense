"""Things built for the paintings only: a farmhouse and a great tree in its last leaves, good enough to stand near the viewer."""
from lib import *


def farmhouse(seed=1, L=9.0, D=6.0, H=3.1, door=True):
    """timber frame on a stone foot, crooked and patched; thatch in thick ragged courses; small deep windows with bars. Its front looks to -y"""
    r = np.random.default_rng(seed); B = Build(); R = 4.3; o = .75
    N = Nodes('daub'); P = N.n('TexCoord', out=3); n, f = N.noise(P, .7, 8, .65), N.noise(P, 7, 8, .7); z = N.n('SeparateXYZ', {0: P}, out=2); c = N.mix(N.ramp(n, .36, .62), (.15, .125, .09), (.34, .29, .215)); c = N.mix(N.ramp(N.add(z, N.mul(f, 1.6)), 1.7, .7), c, (.055, .045, .032)); daub = N.bsdf(c, .95, bump=N.add(n, N.mul(f, .5)), bump_k=.9, dist=.08)
    N = Nodes('beam'); P = N.n('TexCoord', out=3); g = N.noise(N.n('VectorMath', {0: P, 1: (6, 6, .8)}, operation='MULTIPLY'), 2, 7, .65); beam = N.bsdf(N.mix(g, (.014, .010, .007), (.085, .056, .034)), .85, bump=g, bump_k=1, dist=.05)
    N = Nodes('straw'); P = N.n('TexCoord', out=3); g = N.noise(N.n('VectorMath', {0: P, 1: (9, .7, .7)}, operation='MULTIPLY'), 2.5, 8, .7); n = N.noise(P, .5, 6); straw = N.bsdf(N.mix(N.ramp(g, .3, .7), N.mix(n, (.032, .025, .015), (.07, .052, .026)), N.mix(n, (.14, .105, .05), (.27, .20, .10))), .95, bump=g, bump_k=1, dist=.10)
    stone = masonry_mat('footing', (.11, .105, .098), .45, .3); pane = Nodes('pane'); g = pane.noise(pane.n('TexCoord', out=3), 1.6, 6); pane.t.links.new(pane.n('Emission', {'Color': pane.mix(g, (1, .22, .035), (1, .52, .18)), 'Strength': pane.ramp(g, .35, .65, .5, 3.0)}), pane.out.inputs[0]); pane.m.cycles.emission_sampling = 'NONE'
    m = [daub, beam, straw, stone, pane.m]; X = L * .10; dw, dh = 1.55, 2.5 # the door
    walls = [(-L / 2, X - dw / 2), (X + dw / 2, L / 2)] if door else [(-L / 2, L / 2)]
    for a, b in walls: B.box((a + b) / 2, -D / 2, 0, b - a, .22, H, 0, 0); B.box((a + b) / 2, -D / 2 - .06, -1.5, b - a, .42, 2.05, 0, 3)
    if door: B.box(X, -D / 2, dh, dw, .22, H - dh, 0, 0); B.box(X, .3, -.2, dw * 3, .1, 3.2, 0, 4); [B.box(X + s * (dw / 2 + .09), -D / 2 - .07, -.2, .2, .34, dh + .3, r.normal(0, .02), 1) for s in (-1, 1)]; B.box(X, -D / 2 - .07, dh, dw + .5, .34, .22, 0, 1); B.box(X - dw / 2 - .62, -D / 2 - .62, 0, .09, 1.35, dh, -.55, 1); B.box(X, -D / 2 - .6, -.45, dw + .3, .8, .35, 0, 3)
    B.box(0, D / 2, -1.5, L, .3, H + 1.5, 0, 0); [B.box(s * L / 2, 0, -1.5, .25, D, H + 1.5, 0, 0) for s in (-1, 1)]
    for s in (-1, 1): # gables, planked
        for i in range(15): y = (i / 14 - .5) * D * .98; t = 1 - abs(y) / (D / 2); B.box(s * (L / 2 + .04), y, H - .1, .10, .37, max(.1, R * t * .93) + r.normal(0, .02), 0, 1)
    for x in (-L / 2 + .1, -L * .30, -L * .13, L * .30, L / 2 - .1): B.box(x, -D / 2 - .09, .45, .21, .16, H - .45, r.normal(0, .03), 1)
    for z in (.45, H * .56, H - .18): [B.box((a + b) / 2, -D / 2 - .10, z, b - a, .15, .19, r.normal(0, .004), 1) for a, b in walls]
    for x, w, h, z in ((-L * .215, .85, .95, 1.55), (L * .385, .80, .85, 1.55)): B.box(x, -D / 2 - .115, z - .02, w, .02, h, 0, 4); [B.box(x + q * w / 2, -D / 2 - .17, z - .1, .12, .16, h + .2, 0, 1) for q in (-1, 0, 1)]; [B.box(x, -D / 2 - .17, z + q * h - .05, w + .25, .16, .11, 0, 1) for q in (0, .5, 1)]; B.box(x - w * .98, -D / 2 - .2, z - .05, w * .8, .06, h + .1, .12, 1)
    parts = [obj(B.mesh('farmhouse', m))]
    for s in (-1, 1): # thatch: courses that overlap, sagging ridge, ragged eaves
        def roof(u, v, s=s): x = (u - .5) * (L + 2 * o); k = v * 7 - np.floor(v * 7); sag = -.35 * (1 - (2 * u - 1) ** 2) * v; y = (D / 2 + .85) * (1 - v); z = H - .55 + (R + .55) * v + sag + .16 * (1 - k) + .16 * (fbm(x * 1.1, v * 9, s, 6, seed) - .5) + .10 * (noise(x * 13, v * 2.2, s, seed + 4) - .5); return x, s * y, z - .30 * ss(.04, 0, v) * (.4 + 1.2 * noise(x * 9, 0, s, 8))
        parts.append(obj(grid(260, 150, roof, 'thatch', [straw])))
    C = Build(); [C.box(-L * .28 + r.normal(0, .02), .9, H + 1.8 + i * .42, 1.05, .95, .43, r.normal(0, .02), 0) for i in range(8)]; C.box(-L * .28, .9, H + 5.1, 1.25, 1.15, .22, 0, 0); parts.append(obj(C.mesh('chimney', [stone]))); return parts, (X, -D / 2, dh)


def great_tree(k=1.0, seed=4, gold=True):
    """a giant: limbs that fork and taper, roots over the rock, the last leaves of autumn. Fifteen metres high at k=1"""
    q = np.random.default_rng(seed); B = Build(); tips = []
    def ring(a, b, w0, w1): d = (b - a) / np.linalg.norm(b - a); u = np.cross(d, (.3, .9, .2)); u /= np.linalg.norm(u); v = np.cross(d, u); m = 10; c = [math.cos(t) * u + math.sin(t) * v for t in np.arange(m) / m * 6.2832]; g = q.uniform(.86, 1.1, m); B.put([tuple(a + t * w0 * e) for t, e in zip(c, g)] + [tuple(b + d * w1 * .25 + t * w1 * e) for t, e in zip(c, g)], [(i, (i + 1) % m, m + (i + 1) % m, m + i) for i in range(m)], 0)
    def limb(p, d, l, w, n):
        s = 6
        for i in range(s):
            d = d + q.normal(0, .15, 3) + np.array([0, 0, .035]); d = d / np.linalg.norm(d); e = p + d * l / s; w1 = w * (.94 if n else .80); ring(p, e, w, w1); p, w = e, w1
            if n <= 2: tips.append(p)
        if n:
            for j in range(3 if n > 4 else 2): v = d + q.normal(0, .62, 3) * (1, 1, .7); limb(p, v / np.linalg.norm(v), l * q.uniform(.68, .88), w * (.76 if j == 0 else .58), n - 1)
    limb(np.array([0, 0, -.8]), np.array([.06, 0, 1.0]), 4.6, 1.0, 6)
    for t in np.arange(9) * .7:
        p, w, d = np.array([math.cos(t) * .35, math.sin(t) * .35, .9]), .50, np.array([math.cos(t), math.sin(t), -.55])
        for i in range(8): d = d + q.normal(0, .16, 3); d[2] = d[2] * .6 - .10; d /= np.linalg.norm(d); e = p + d * .62; ring(p, e, w, w * .80); p, w = e, w * .80
    N = Nodes('oldbark'); P = N.n('TexCoord', out=3); g = N.noise(N.n('VectorMath', {0: P, 1: (4, 4, .9)}, operation='MULTIPLY'), 2, 9, .68); up = N.n('SeparateXYZ', {0: N.n('NewGeometry', out=None).outputs['Normal']}, out=2); c = N.mix(N.ramp(g, .32, .66), (.012, .009, .007), (.105, .080, .056)); bark = N.bsdf(N.mix(N.mul(N.ramp(up, .4, .8), .6), c, (.035, .045, .016)), .92, bump=g, bump_k=1, dist=.14); out = [obj(B.mesh('greattree', [bark]))]
    if gold:
        T = np.array(tips); T = T[q.random(len(T)) < .8]; n = 26; c = np.repeat(T, n, 0) + q.normal(0, .42, (len(T) * n, 3)); a, b = q.normal(0, 1, c.shape), q.normal(0, 1, c.shape); a /= np.linalg.norm(a, axis=1)[:, None]; b /= np.linalg.norm(b, axis=1)[:, None]; s = q.uniform(.07, .15, (len(c), 1)); v = np.stack([c - a * s, c + b * s * .6, c + a * s, c - b * s * .6], 1).reshape(-1, 3)
        N = Nodes('leaf'); n_ = N.noise(N.n('TexCoord', out=3), .8, 5); col = N.mix(N.ramp(n_, .35, .65), (.30, .105, .012), (.62, .36, .045)); N.t.links.new(N.n('MixShader', {0: .5, 1: N.n('BsdfDiffuse', {'Color': col}), 2: N.n('BsdfTranslucent', {'Color': col})}), N.out.inputs[0]); out.append(obj(mesh('leaves', v, np.arange(len(v)).reshape(-1, 4), [N.m])))
    return out


def place(parts, at, yaw=0.0, k=1.0):
    for o in parts: o.location, o.rotation_euler, o.scale = tuple(at), (0, 0, yaw), (k, k, k)


def mine():
    """the mouth of an old mine: a rock spur, crooked props, dark behind them, a lamp, rails and a tipped cart"""
    r = np.random.default_rng(6); W_ = Nodes('prop'); P = W_.n('TexCoord', out=3); g = W_.noise(W_.n('VectorMath', {0: P, 1: (5, 5, .9)}, operation='MULTIPLY'), 2, 7, .65); W_.bsdf(W_.mix(g, (.018, .013, .009), (.105, .072, .044)), .9, bump=g, bump_k=1, dist=.05); iron = Nodes('rail').bsdf((.07, .055, .045), .5, .8); hole = Nodes('hole').bsdf((.003, .003, .003), 1); rock = rock_mat('spur', (.105, .10, .095), 1.2)
    def spur(u, v): a = u * 6.2832; b = v * 1.5708; X, Y, Z = np.cos(a) * np.cos(b), np.sin(a) * np.cos(b), np.sin(b); q = .62 + .62 * ridged(X * 1.1 + 4, Y * 1.1, Z * 1.1, 7, 21); front = ss(-.25, -.75, Y) * ss(.55, .20, np.abs(X)) * ss(.62, .45, Z); return X * 9.5 * q, Y * 6.5 * q * (1 - .42 * front) + 3.4, Z * 8.6 * q - .6
    out = [obj(grid(300, 160, spur, 'spur', [rock]))]; B = Build(); B.box(0, -.35, -.3, 3.1, .2, 3.7, 0, 1)
    for k, y in enumerate((-.7, -1.7, -2.8)):
        for s in (-1, 1): B.box(s * 1.65, y, -.4, .34, .34, 4.0, s * .06 + r.normal(0, .02), 0)
        B.box(r.normal(0, .06), y, 3.45 + r.normal(0, .05), 4.3, .36, .36, r.normal(0, .03), 0)
    for i in range(9): B.box(-1.75 + i * .44, -1.7, 3.82, .36, 2.9, .09, r.normal(0, .03), 0)
    for i in range(15): B.box(r.normal(0, .04), -1.0 - i * .62, -.12, 1.7, .22, .12, r.normal(0, .06), 0)
    for s in (-1, 1): B.box(s * .55, -5.2, 0, .07, 9.0, .12, 0, 2)
    C = [(-.75, 0), (.75, 0)]; [B.box(2.7 + x, -4.2, .1, .12, 1.7, .9, .3, 0) for x, _ in C]; B.box(2.7, -4.2, .1, 1.5, 1.7, .1, .3, 0); [B.box(2.7 + x, -4.2 + y, -.1, .1, .5, .5, .3, 2) for x in (-.6, .6) for y in (-.5, .5)]
    out.append(obj(B.mesh('mine', [W_.m, hole, iron]))); return out


def pit_head():
    """the winding tower over a shaft: four raking legs, two spoked wheels, the rope into the ground, a plank house beside it"""
    r = np.random.default_rng(12); W_ = Nodes('prop'); P = W_.n('TexCoord', out=3); g = W_.noise(W_.n('VectorMath', {0: P, 1: (5, 5, .9)}, operation='MULTIPLY'), 2, 7, .65); W_.bsdf(W_.mix(g, (.018, .013, .009), (.115, .080, .050)), .9, bump=g, bump_k=1, dist=.05); iron = Nodes('rail').bsdf((.07, .055, .045), .5, .8); lit = emit_mat('pane', (1, .5, .16), 11); B = Build()
    def beam(a, b, w, m=0): a, b = np.array(a, float), np.array(b, float); d = (b - a) / np.linalg.norm(b - a); s = np.cross(d, (0, 1, .01)); s /= np.linalg.norm(s); t = np.cross(d, s); s, t = s * w / 2, t * w / 2; B.put([a - s - t, a + s - t, a + s + t, a - s + t, b - s - t, b + s - t, b + s + t, b - s + t], [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m)
    top = 9.4; legs = [((-3.4, -2.2), (-1.0, -1.0)), ((3.0, -2.2), (1.0, -1.0)), ((-3.4, 2.2), (-1.0, 1.0)), ((3.0, 2.2), (1.0, 1.0))]; at = lambda q, h: np.array([*(np.array(q[0]) + (np.array(q[1]) - q[0]) * h / top), h])
    for q in legs: beam(at(q, 0), at(q, top), .42)
    for h0, h1 in ((0.4, 3.2), (3.2, 6.2), (6.2, 9.0)):
        for a, b in ((0, 1), (1, 3), (3, 2), (2, 0)): beam(at(legs[a], h1), at(legs[b], h1), .26); beam(at(legs[a], h0), at(legs[b], h1), .18)
    beam((6.8, 0, 0), (.6, 0, top - .3), .40); B.box(0, 0, top, 3.4, 3.0, .28, 0, 0)
    for y in (-.6, .6):
        ring = [np.array([math.cos(t) * 1.55, y, top + 1.9 + math.sin(t) * 1.55]) for t in np.linspace(0, 6.2832, 25)]
        for a, b in zip(ring, ring[1:]): beam(a, b, .17, 1)
        for i in range(8): beam((0, y, top + 1.9), ring[i * 3], .08, 1)
        for x in (-1.1, 1.1): beam((x, y + .25, top + .2), (0, y + .25, top + 2.0), .22)
        beam((-1.5, y, top + 1.9), (-1.5, y, 0), .05, 1); beam((1.0, y, top + 3.0), (8.6, y, 1.4), .05, 1)
    for i in range(16): x = 7.2 + i * .30; B.box(x, -1.8, -.4, .28, .10, 3.6 + r.normal(0, .05), r.normal(0, .02), 0); B.box(x, 1.8, -.4, .28, .10, 3.6, 0, 0); B.box(x, -1.0, 3.7, .30, 2.4, .10, r.normal(0, .03), 0); B.box(x, 1.0, 3.7, .30, 2.4, .10, 0, 0)
    B.box(8.7, -1.90, 1.3, .8, .06, .9, 0, 2); B.box(10.6, -1.90, 1.3, .8, .06, .9, 0, 2); B.box(0, 0, -.2, 5.0, 3.8, .5, 0, 0)
    return B.mesh('pithead', [W_.m, iron, lit])


def rails(L, z):
    """mine track along the points: sleepers askew, two rails"""
    r = np.random.default_rng(13); wood = Nodes('sleeper').bsdf((.045, .032, .021), .95); iron = Nodes('track').bsdf((.16, .12, .095), .38, .85); B = Build(); s = np.r_[0, np.cumsum(np.hypot(*np.diff(L, axis=0).T))]; n = int(s[-1] / .55)
    at = lambda t: np.array([np.interp(t, s, L[:, 0]), np.interp(t, s, L[:, 1])]); yaw = lambda t: math.atan2(*(at(t + .2) - at(t - .2))[::-1]) - math.pi / 2
    for i in range(n): t = (i + .5) * .55; x, y = at(t); B.box(x, y, z(x, y) - .06, 1.5, .24, .16, yaw(t) + r.normal(0, .05), 0)
    for i in range(n * 2):
        t = (i + .5) * .275; x, y = at(t); a = yaw(t)
        for e in (-.45, .45): B.box(x + math.cos(a) * e, y + math.sin(a) * e, z(x, y) + .09, .07, .30, .12, a, 1)
    return B.mesh('track', [wood, iron])


def cart():
    """a tub of ore on four wheels"""
    r = np.random.default_rng(14); wood = Nodes('tub').bsdf((.060, .042, .027), .9); iron = Nodes('band').bsdf((.06, .05, .045), .45, .8); ore = Nodes('ore').bsdf((.10, .13, .16), .4, .3); B = Build()
    for x in (-.55, .55): B.box(x, 0, .42, .09, 1.7, .85, 0, 0); [B.box(x * 1.08, y, .40, .05, .09, .92, 0, 1) for y in (-.7, 0, .7)]
    for y in (-.85, .85): B.box(0, y, .42, 1.15, .09, .85, 0, 0)
    B.box(0, 0, .36, 1.2, 1.7, .1, 0, 1); [B.box(x, y, .02, .10, .40, .40, 0, 1) for x in (-.46, .46) for y in (-.5, .5)]
    for i in range(34): B.box(r.uniform(-.42, .42), r.uniform(-.7, .7), 1.0 + r.uniform(0, .32), *r.uniform(.16, .34, 3), r.uniform(0, 3), 2)
    return B.mesh('cart', [wood, iron, ore])
