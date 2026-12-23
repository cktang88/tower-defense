"""The five homelands, each a place somebody lives in: homes.py <out-prefix> <name> <W> <H> <samples> [tiles nx ny]"""
from title import *
from places import CUTS, EYE
from fortress import spire
MIST = (2, 700); V = math.tan(math.radians(23))
#: sky or cave colours, sun: used by paint_homes.py as well
AMB = {'warrens': ((.10, .16, .12), .30), 'tuskhold': ((.16, .22, .32), .55), 'barrow': ((.10, .16, .26), .42), 'hellgate': ((.42, .30, .22), .45), 'anvilwrack': ((.20, .22, .26), .40)}


def ground(name, h, mat, near=2.2, far=600, wide=.85): return obj(grid(max(60, int(1500 * Q)), max(60, int(1300 * Q)), lambda u, v: (lambda y: ((u - .5) * 2 * wide * y, y, h((u - .5) * 2 * wide * y, y)))(near * (far / near) ** v), name, [mat]))
def mud(name, a, b, wet=.4, bump=.9, tex='Ground103_n.png', size=.45, snow=None):
    N = Nodes(name); P = N.n('NewGeometry', out=0); big, fine = N.noise(P, .35, 6), N.noise(P, 5, 9, .66); g = N.n('SeparateColor', {0: N.image(tex, False, N.scale(P, size), True)}, out=2); c = N.mix(fine, a, b)
    if snow: c = N.mix(N.ramp(N.add(big, N.mul(fine, .25)), .52, .60), c, snow)
    return N.bsdf(c, N.ramp(big, .42, .58, max(.06, 1 - wet * 1.6), .92), bump=N.add(N.mul(fine, .8), g), bump_k=bump, dist=.12, spec=.5)
def wood(): N = Nodes('wood'); P = N.n('TexCoord', out=3); s = N.n('VectorMath', {0: P, 1: (5, 5, .5)}, operation='MULTIPLY'); g = N.noise(s, 2.0, 7, .7); return N.bsdf(N.mix(g, (.012, .008, .005), (.10, .062, .036)), .9, bump=g, bump_k=.9, dist=.05)
def crowd(names, spots, face, size, z, seed=1, **kw):
    r = np.random.default_rng(seed)
    for i, (x, y) in enumerate(spots): q = names[int(r.integers(len(names)))]; obj(model(q, kit=(5 if r.random() < .06 else int(r.integers(4))) if q[:3] == 'gob' else None, **{'tint': .9, 'sat': .8, 'glow': 2.0, **kw}), (x, y, z(x, y) - .03), face(x, y) + r.normal(0, .25), size[q.split('-')[0]] * r.uniform(.92, 1.1))
def fire(x, y, z, k, seed=0, watts=500):
    for q in range(6): r = np.random.default_rng(seed * 9 + q); o = obj(flame(seed + q), (x + r.normal(0, .12 * k), y + r.normal(0, .12 * k), z), q * 2.1, k * r.uniform(.55, 1.1)); o.visible_shadow = o.visible_diffuse = False
    lamp((x, y - .1, z + .6 * k), (1, .42, .12), watts * k * k, .25 * k)
def shack(seed, w, d, h, lit=(1, .52, .18), k=9.0):
    """crooked planks, a sagging roof, a lit window"""
    r = np.random.default_rng(seed); B = Build(); n = int(w / .32)
    for side, L in ((0, w), (1, d), (2, w), (3, d)):
        for i in range(int(L / .32)): t = (i + .5) * .32 - L / 2; x, y = ((t, -d / 2), (w / 2, t), (t, d / 2), (-w / 2, t))[side]; B.box(x, y, -.5, .30 if side % 2 == 0 else .09, .09 if side % 2 == 0 else .30, h + .5 + r.normal(0, .10), r.normal(0, .03), 0)
    for i in range(n + 3):
        x = -w / 2 - .4 + i * .32
        for s in (-1, 1): a = r.normal(0, .02); B.put([(x, s * (d / 2 + .5), h - .25 + a), (x + .30, s * (d / 2 + .5), h - .25 + a), (x + .30, 0, h + d * .42 + a), (x, 0, h + d * .42 + a), (x, s * (d / 2 + .5), h - .17 + a), (x + .30, s * (d / 2 + .5), h - .17 + a), (x + .30, 0, h + d * .42 + .08 + a), (x, 0, h + d * .42 + .08 + a)], [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (0, 3, 7, 4)], 0)
    for x in np.linspace(-w * .28, w * .28, max(1, int(w / 2.2))): B.box(x, -d / 2 - .06, h * .48, .62, .05, .72, 0, 1); [B.box(x + a, -d / 2 - .10, h * .48 - .06, .07, .06, .84, 0, 0) for a in (-.36, 0, .36)]; B.box(x, -d / 2 - .10, h * .48 + .33, .7, .06, .06, 0, 0)
    B.box(w * .36, d * .2, h, .4, .4, d * .42 + .9, 0, 2); return B.mesh('shack', [wood(), emit_mat('pane', lit, k), masonry_mat('flue', (.05, .045, .04), .4)])


def warrens():
    sun((.05, .35, -.05), (.4, .8, .6), .02, 30)
    def h(x, y): d = np.abs(x + 1.8 * np.sin(y * .06)); return -.9 * ss(4.2, 2.2, d) + .5 * (fbm(x * .25, y * .25, 0, 6, 2) - .5) + .12 * fbm(x * 2, y * 2, 0, 4, 3) + 1.6 * ss(9, 16, np.abs(x)) + .012 * y
    z = lambda x, y: float(h(np.array(float(x)), np.array(float(y)))); ground('silt', h, mud('silt', (.014, .016, .010), (.052, .050, .032), .9)); water = Nodes('water'); P = water.n('NewGeometry', out=0); water.bsdf((.006, .014, .009), .06, bump=water.noise(P, 1.5, 4), bump_k=.10, dist=.05, spec=.8); obj(grid(2, 2, lambda u, v: ((u - .5) * 14, 2 + v * 200, u * 0 - .62), 'w', [water.m]))
    # the great drain: brick vaults one behind the other, broken, mouths of smaller drains in its walls
    st = masonry_mat('brick', (.058, .052, .042), .55, .7); dark = Nodes('hole').bsdf((.002, .003, .002), 1)
    def wallv(u, v): a = -0.12 + u * (math.pi + .24); y = 4 + v * 240; R = 17 + 1.1 * np.sin(y * .13) + 1.6 * (fbm(np.cos(a) * 3, y * .10, np.sin(a) * 3, 6, 5) - .5) + .35 * fbm(np.cos(a) * 20, y * .8, np.sin(a) * 20, 4, 6); return np.cos(a) * R, y, np.sin(a) * R * .98 - .5
    N = Nodes('vault'); P = N.n('NewGeometry', out=0); p = N.n('SeparateXYZ', {0: P}, out=None); br = N.n('TexBrick', {'Vector': N.n('CombineXYZ', {0: p.outputs[1], 1: N.add(p.outputs[2], N.mul(p.outputs[0], .35)), 2: 0.0}), 'Color1': (.6, .6, .6), 'Color2': (1.2, 1.2, 1.2), 'Mortar': (.2, .2, .2), 'Scale': 1.0, 'Mortar Size': .03, 'Brick Width': 1.1, 'Row Height': .42}, out=None); n = N.noise(P, .5, 8, .65); s = N.noise(N.n('VectorMath', {0: P, 1: (1, 1, .12)}, operation='MULTIPLY'), 1.2, 6)
    vm = N.bsdf(N.mix(N.ramp(s, .45, .62), N.mix(1.0, (.070, .062, .048), br.outputs[0], 'MULTIPLY'), (.012, .030, .012)), N.ramp(n, .4, .6, .35, .9), bump=N.add(N.mul(br.outputs[1], -1), n), bump_k=.9, dist=.14); obj(grid(max(80, int(900 * Q)), max(80, int(1400 * Q)), wallv, 'vault', [vm]))
    B = Build(); r = np.random.default_rng(2)
    for y in (16, 30, 46, 64, 86, 112, 144): # ribs of cut stone, some fallen
        for i in range(34):
            a = (i + .5) / 34 * math.pi
            if r.random() < .07: continue
            R = 15.8 + r.normal(0, .10); c, q = math.cos(a), math.sin(a); t = np.array([[-q, 0, c], [0, 1, 0], [c, 0, q]]); b = np.array([(X * .78, Y * .8, Z * .75) for Z in (-1, 1) for X, Y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]); B.put(b @ t + np.array([c * R, y, q * R - .5]), [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7), (3, 2, 1, 0)], 0)
    for x, y, Z, R in ((-14.6, 25, 6.4, 2.1), (14.9, 38, 5.5, 2.5), (-15, 54, 7.6, 2.3), (15.2, 74, 7, 2.6), (13.6, 22, 9.0, 1.4)):
        for i in range(22): a = i / 22 * 6.283; s_ = -1 if x > 0 else 1; B.box(x + s_ * .9, y + math.cos(a) * R, Z + math.sin(a) * R - .32, 1.9, .62, .66, 0, 0)
        B.prism(x, y, Z, R * .95, R * .95, .1, 20, 1); M = B.v[-1]; q = M - np.array([x, y, Z]); B.v[-1] = np.array([x, y, Z]) + np.stack([q[:, 2] + (.7 if x < 0 else -.7), q[:, 1], q[:, 0]], -1)
    obj(B.mesh('ribs', [st, dark])); r = np.random.default_rng(5)
    for i, (x, y, w, d, hh, up) in enumerate(((-9.6, 17, 3.6, 3, 2.6, 0), (-9.4, 17.6, 3.0, 2.8, 2.4, 3.2), (10.3, 21, 4, 3.4, 2.8, 0), (10.9, 21.5, 3, 3, 2.4, 3.6), (-9.8, 28, 4, 3.4, 3, 0), (-10.6, 29, 3, 3, 2.6, 3.6), (-10.4, 29, 2.4, 2.4, 2.2, 6.8), (9.6, 33, 3.6, 3.4, 2.6, 0), (10.4, 34, 3, 3, 2.4, 3.4), (-9.6, 41, 4, 4, 3, 0), (-10.2, 42, 3, 3, 3, 3.9), (9.8, 48, 4, 4, 3, 0), (10.4, 49, 3.4, 3, 2.6, 4), (-9, 58, 4, 4, 3, 0), (-9.8, 59, 3, 3, 3, 4), (9, 66, 4, 4, 3.4, 0), (-8.6, 80, 5, 4, 3.4, 0), (8.6, 92, 5, 4, 3.4, 0))): obj(shack(i, w, d, hh), (x, y, z(x, y) + up), (.55 if x < 0 else -.55) * (1 if up == 0 else .7) + r.normal(0, .12), 1, tilt=(0, r.normal(0, .035))); lamp((x * .84, y - d * .7, z(x, y) + up + 1.6), (1, .5, .18), 26, .2)
    rope = Build(); w_ = wood()
    for y in (24, 44, 70): # plank bridges from wall to wall, lanterns under them
        for i in range(60): u = i / 59 * 2 - 1; rope.box(u * 13, y + r.normal(0, .06), 8.2 - 1.9 * (1 - u * u) + y * .03, .38, 1.5, .07, r.normal(0, .05), 0)
        for u in np.linspace(-.8, .8, 7): Z = 8.2 - 1.9 * (1 - u * u) + y * .03; rope.box(u * 13, y - .5, Z - .95, .03, .03, .9, 0, 0); rope.box(u * 13, y - .5, Z - 1.25, .2, .2, .3, 0, 1); lamp((u * 13, y - .7, Z - 1.2), (1, .55, .2), 14, .12)
    obj(rope.mesh('bridges', [w_, emit_mat('lantern', (1, .55, .2), 25)]))
    for i in range(16): x, y = (-1) ** i * r.uniform(5, 12), r.uniform(9, 60); fungus(x, y, z(x, y), r.uniform(.3, 1.0), i)
    a = r.random((120, 2)); y = 11.5 + 70 * a[:, 0] ** 1.5; x = (a[:, 1] - .5) * 2 * np.minimum(6.8, y * .42); crowd(['goblin-0', 'goblin-1', 'goblin-2', 'goblin-3', 'goblin-4'], list(zip(x, y)), lambda x, y: r.normal(0, .3), {'goblin': 1.7}, z, 3, tint=1.0); fire(-3.6, 21, z(-3.6, 21), 1.3, 3); fire(4.6, 38, z(4.6, 38), 1.6, 4)
    s = bpy.data.objects.new('grate', bpy.data.lights.new('grate', 'SPOT')); s.data.color = (.72, .92, .86); s.data.spot_blend = .6; s.data.shadow_soft_size = .6; bpy.context.scene.collection.objects.link(s); s.location = (3, 52, 14.6); s.data.spot_size = .9; s.data.energy = 5200


def fungus(x, y, z, k, seed):
    r = np.random.default_rng(seed); N = Nodes('cap'); P = N.n('TexCoord', out=3); m = N.bsdf(N.mix(N.noise(P, 6, 6), (.03, .06, .04), (.12, .16, .09)), .6, bump=N.noise(P, 12, 5), bump_k=.5, dist=.03, emit=(.18, .62, .34), emit_k=.35)
    for _ in range(4): a, b, q = r.normal(0, .5 * k), r.normal(0, .4 * k), k * r.uniform(.35, 1); obj(grid(30, 16, lambda u, v: (np.cos(u * 6.283) * q * (np.sin(v * 1.7) * .62 + .05) * (1 + .12 * noise(u * 9, v * 2, seed)), np.sin(u * 6.283) * q * (np.sin(v * 1.7) * .62 + .05), q * (.95 + .34 * np.cos(v * 1.7))), 'cap', [m]), (x + a, y + b, z)); B = Build(); B.prism(0, 0, -.2, .10 * q, .06 * q, q * 1.15, 7); obj(B.mesh('stem', [m]), (x + a, y + b, z))


def peaks(color, snow, k=1.0, at=150, seed=12, low=-3):
    def f(u, v): y = at + v * 480; x = (u - .5) * 2.2 * y; return x, y, low + (ridged(x * .0065, y * .0065, 3, 9, seed) ** 1.3 * 150 * k + 14 * fbm(x * .05, y * .05, 0, 6, seed)) * ss(0, .45, v) * (.45 + .55 * ss(.04, .34, np.abs(x / y + .05)))
    obj(grid(max(90, int(1500 * Q)), max(60, int(800 * Q)), f, 'peaks', [rock_mat('peak', color, 40, snow)]))


def tuskhold():
    sun((-.75, .8, .16), (1, .56, .30), 5.0, 1.2)
    def h(x, y): return .9 * (fbm(x * .10, y * .10, 0, 6, 2) - .5) + .10 * fbm(x * 1.6, y * 1.6, 0, 5, 3) + 5 * ss(16, 34, np.abs(x)) * ss(8, 30, y) + .03 * y
    z = lambda x, y: float(h(np.array(float(x)), np.array(float(y)))); ground('snow', h, mud('trod', (.030, .020, .013), (.085, .058, .038), .5, snow=(.62, .68, .76))); peaks((.085, .080, .085), .72, 1.0, 120); w = wood(); r = np.random.default_rng(4)
    L = Build()
    for i in range(170): # the palisade: whole trunks, sharpened, never two alike
        x = (i / 169 - .5) * 78; y = 58 - .012 * x * x + r.normal(0, .15); 
        if abs(x - 1) < 4.2: continue
        H = r.uniform(5.2, 7.2); R = r.uniform(.2, .3); L.prism(x, y, z(x, y) - .5, R, R * .85, H, 7, 0, r.uniform(0, 1)); L.prism(x, y, z(x, y) - .5 + H, R * .85, .02, r.uniform(.8, 1.4), 7, 0, 0, False)
    def log(a, b, R=.17, k=8): # one round timber from a to b, a little thinner at the top
        a, b = np.array(a, float), np.array(b, float); d = (b - a) / np.linalg.norm(b - a); s = np.cross(d, (.31, .9, .2)); s /= np.linalg.norm(s); t = np.cross(d, s); g = np.arange(k) / k * 6.2832; v = [c + (s * math.cos(e) + t * math.sin(e)) * R * q for c, q in ((a, 1), (b, .88)) for e in g]
        L.put(v, [(m, (m + 1) % k, k + (m + 1) % k, k + m) for m in range(k)] + [(o, o + q + 2, o + q + 1) if o == 0 else (o, o + q + 1, o + q + 2) for o in (0, k) for q in range(k - 2)], 0)
    TOWERS = [(1 + s * 6.4, 58) for s in (-1, 1)]; e = lambda a=.09: r.normal(0, a)
    for X_, Y_ in TOWERS: # gate towers: lashed trunks, a breastwork of logs, a roof of hides over a fire
        c = [(X_ + a, Y_ + b) for a, b in ((-1.5, -1.5), (1.5, -1.5), (1.5, 1.5), (-1.5, 1.5))]
        for q, (a, b) in enumerate(c):
            log((a * 1.0 + (a - X_) * .35, b + (b - Y_) * .35, 0), (a + e(), b + e(), 13.6 + r.uniform(-.2, .5)), .27); a2, b2 = c[(q + 1) % 4]
            for lo, hi in ((1.5, 5.4), (5.4, 9.4)): log((a + (a - X_) * .2, b + (b - Y_) * .2, lo), (a2, b2, hi), .12); log((a + e(), b, hi + e()), (a2 + e(), b2, hi + e()), .15)
        for q in range(15): log((X_ - 2.3 + q * .33, Y_ - 2.5 + e(), 9.75 + e(.03)), (X_ - 2.3 + q * .33, Y_ + 2.4 + e(), 9.75), .17)
        for q in range(4): log((X_ - 2.4 + e(.15), Y_ - 2.2, 10.05 + q * .31), (X_ + 2.4 + e(.15), Y_ - 2.2 + e(.04), 10.05 + q * .31 + e(.03)), .17); [log((X_ + s * 2.1, Y_ - 2.4, 10.1 + q * .31), (X_ + s * 2.1, Y_ + 2.3, 10.1 + q * .31 + e(.03)), .16) for s in (-1, 1)]
        for q in range(13): L.prism(X_ - 2.2 + q * .37 + e(.05), Y_ - 2.5, 9.9, .13, .02, 1.9 + r.uniform(-.3, .8), 6, 0, 0, False)
        fire(X_, Y_ - 1.2, 11.2, 1.3, int(X_) + 9, 900); L.prism(X_, Y_ - 1.2, 10.4, .3, .8, .8, 9)
    for x, y, H in ((-7.6, 17, 7.8), (8.2, 23, 8.6)): # carved trunks with a skull and a fire bowl
        for q in range(7): R = .62 - .035 * q; L.prism(x, y, z(x, y) - .4 + q * H / 7, R * (1.0 if q % 2 else 1.18), R * 1.05, H / 7 * .86, 9, 0, q * .5); L.prism(x, y, z(x, y) - .4 + (q + .86) * H / 7, R * .8, R * .8, H / 7 * .14, 9)
        for s in (-1, 1): [L.box(x + s * (.8 + j * .26), y, z(x, y) + H * .72 - j * .05 + abs(j - 3) * -.03, .22, .06, 1.2 - j * .11, 0) for j in range(7)]
        L.box(x, y - .06, z(x, y) + H * .72 + .62, 5.3, .16, .2); L.box(x, y - .06, z(x, y) + H * .72 + .3, 4.2, .12, .14)
        L.prism(x, y, z(x, y) + H - .4, .5, 1.0, .55, 9); fire(x, y, z(x, y) + H, 1.9, int(y), 700)
    for i in range(46): x = (i / 45 - .5) * 40; y = 39 + 5 * math.sin(i * .5) + r.normal(0, .4); L.prism(x, y, z(x, y) - .3, .07, .02, r.uniform(1.4, 2.2), 5, 0, 0, False) if i % 3 else None
    obj(L.mesh('camp', [w]))
    hide = Nodes('hide'); P = hide.n('TexCoord', out=3); n = hide.noise(P, 1.3, 8, .62); hide.bsdf(hide.mix(hide.ramp(n, .35, .65), (.035, .022, .014), (.22, .155, .10)), .85, bump=n, bump_k=.8, dist=.12)
    for i, (x, y, R, H) in enumerate(((-15, 24, 3.4, 6.0), (14.5, 30, 3.8, 6.6), (-9.5, 36, 3.2, 5.6), (6.5, 42, 3, 5.4), (-20, 42, 3.8, 6.4), (21, 44, 3.6, 6.2), (-2.5, 48, 2.8, 5.0), (15, 17, 3.0, 5.4))):
        def tent(u, v, i=i, R=R, H=H): a = u * 6.283; k = (1 - v) ** 1.15; q = np.abs(np.sin(a * 4.5 + i)); rr = R * (k * (.86 + .14 * q) + .06) * (1 + .10 * (fbm(np.cos(a) * 2 + i, np.sin(a) * 2, v * 3, 5, i) - .5)); return np.cos(a) * rr, np.sin(a) * rr, v * H * (1 - .04 * q)
        obj(grid(180, 60, tent, 'tent', [hide.m]), (x, y, z(x, y) - .2)); B = Build()
        for q in range(8): a = q / 8 * 6.283; B.put([(math.cos(a) * R * .3 + dx, math.sin(a) * R * .3 + dy, H * .68) for dx, dy in ((-.06, 0), (.06, 0), (0, .06))] + [(-math.cos(a) * .7 + dx * .6, -math.sin(a) * .7 + dy * .6, H * 1.22) for dx, dy in ((-.06, 0), (.06, 0), (0, .06))], [(0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)], 0)
        B.box(0, -R * .99, .1, 1.1, .16, 1.7, 0, 1); obj(B.mesh('poles', [w, emit_mat('door', (1, .42, .12), 5)]), (x, y, z(x, y) - .2), -.25 * np.sign(x)); lamp((x * .93, y - R - .5, z(x, y) + 1), (1, .45, .15), 60, .3)
    for k, (X_, Y_) in enumerate(TOWERS):
        def roof(u, v, k=k): a = u * 6.2832; q = np.abs(np.sin(a * 3 + k)); R = 3.5 * (1 - v) ** .85 * (.80 + .20 * q) + .05; edge = ss(.12, 0, v) * .55 * fbm(np.cos(a) * 3 + k, np.sin(a) * 3, v, 5, k); return np.cos(a) * R, np.sin(a) * R, 3.2 * v - edge - .25 * q * (1 - v) + .5 * np.sin(v * 3.1)
        obj(grid(150, 40, roof, 'roof', [hide.m]), (X_, Y_, 13.5), .4 * k)
    for x, y, k in ((-1.5, 22, 2.4), (10.5, 14, 1.0), (-13, 13.5, .9), (3, 36, 1.6)): fire(x, y, z(x, y) - .1, k, int(x * 3) % 30, 420)
    for i in range(90): x = (-1) ** i * r.uniform(19, 80); y = r.uniform(18, 130) if abs(x) > 26 else r.uniform(60, 130); obj(pine(i % 6, False, (.016, .024, .018), .7, 26, 1.25), (x, y, z(min(max(x, -40), 40), min(y, 60)) - .5), r.uniform(0, 6), r.uniform(7, 15))
    a = r.random((60, 2)); y = 10.5 + 42 * a[:, 0]; x = (a[:, 1] - .5) * 2 * np.minimum(13, y * .5); crowd(['orc-0', 'orc-1', 'orc-2', 'orc-3', 'orc-4', 'orc-5', 'orc-6'], [(p, q) for p, q in zip(x, y) if math.hypot(p + 1.5, q - 22) > 3 and not (abs(p) < 4.2 and q < 17) and math.hypot(p + 3.7, q - 11) > 2.8], lambda x, y: r.normal(0, .35) - .02 * x if r.random() < .42 else math.atan2(22 - y, -1.5 - x) + math.pi / 2, {'orc': 2.7}, z, 5)
    for x, y, a in ((12.5, 27, -.6), (-12, 30, .5), (4, 52, 0), (-3.7, 10.8, .36)): obj(model('ogre-0', tint=.9, sat=.8, glow=1), (x, y, z(x, y) - .1), a, 5.2)
    crowd(['shaman-0'], [(-5.6, 14.5), (5.0, 17)], lambda x, y: math.atan2(22 - y, -x) + math.pi / 2, {'shaman': 2.6}, z, 6)


def barrow():
    sun((-.35, 1, .42), (.62, .78, 1), 1.5, .8)
    def h(x, y): m = np.exp(-(((x - 0) / 34) ** 2 + ((y - 84) / 24) ** 2) ** 1.6); return .5 * (fbm(x * .12, y * .12, 0, 6, 2) - .5) + .05 * fbm(x * 2.4, y * 2.4, 0, 5, 3) + 15 * m * (1 - ss(5.5, 3.5, np.abs(x)) * ss(80, 72, y)) + 6 * ss(20, 50, np.abs(x)) * ss(14, 60, y)
    z = lambda x, y: float(h(np.array(float(x)), np.array(float(y)))); N = Nodes('frost'); P = N.n('NewGeometry', out=0); nz = N.n('SeparateXYZ', {0: N.n('NewGeometry', out=1)}, out=2); n, f = N.noise(P, .5, 8, .6), N.noise(P, 9, 8, .65); k = N.ramp(N.add(nz, N.mul(n, .3)), .98, 1.10); ground('frost', h, N.bsdf(N.mix(k, (.035, .036, .04), (.70, .78, .88)), N.ramp(f, .3, .7, .35, .8), bump=N.add(f, n), bump_k=.7, dist=.10, spec=.6)); peaks((.07, .08, .10), .8, .8, 150, 31)
    st = masonry_mat('grave', (.075, .078, .085), 1.3, .5); B = Build(); r = np.random.default_rng(3); G = 58
    for s in (-1, 1): # the door: great uprights, a lintel, the light of unpaid men behind it
        for q in range(6): B.box(s * 4.4 + r.normal(0, .08), G + r.normal(0, .1), q * 1.55 - .3, 2.2 + r.normal(0, .1), 3, 1.52, r.normal(0, .02))
        for q in range(5): B.box(s * (8 + q * 3.2), G + 1.2 + q * .9, -.5, 3.1, 2.4, 7.6 - q * 1.1 + r.normal(0, .2), r.normal(0, .04)); B.box(s * (8 + q * 3.2), G + 1.2 + q * .9, 7.1 - q * 1.1, 3.5, 2.9, .5, r.normal(0, .03))
    B.box(0, G, 9.0, 12.6, 3.4, 1.9); B.box(0, G - .1, 10.9, 14, 3.8, .6); B.box(0, G + .2, 11.5, 9, 3, 1.4, 0, 0, .7); B.box(0, G + 6, 0, 6.8, .3, 9.2, 0, 1)
    for i in range(9): B.prism(-3 + i * .75, G + .6, 0, .10, .10, 9, 6, 2)
    for i in range(3): B.box(0, G + .6, 2 + i * 2.8, 6.6, .16, .22, 0, 2)
    obj(B.mesh('door', [st, emit_mat('beyond', (.30, .75, 1), 5.0), Nodes('iron').bsdf((.02, .02, .022), .5, .8)])); lamp((0, G - 2.5, 4), (.35, .75, 1), 9000, 2)
    S = rock_mat('menhir', (.11, .115, .125), 3.0, .34, bump=.8)
    for i, (x, y, H, t) in enumerate(((-8.8, 15, 5.6, .10), (9.4, 17, 6.2, -.08), (-11, 27, 6.4, -.06), (11.4, 30, 5.4, .13), (-10.5, 40, 6, .05), (11, 44, 6.6, -.10), (-17, 23, 4.4, .2), (18, 26, 4.8, -.17), (-20, 38, 5, -.1), (21, 42, 5.6, .1))): obj(grid(70, 110, lambda u, v, i=i, H=H: ((lambda a, w: (np.cos(a) * w * 1.0, np.sin(a) * w * .55, v * H - .6 + .5 * noise(np.cos(a) * 1.3 + i, np.sin(a), v)))(u * 6.283, (.95 * (1 - v) ** .16 * (1 - .25 * v)) * (.8 + .4 * fbm(np.cos(u * 6.283) * 1.2 + i * 5, np.sin(u * 6.283) * 1.2, v * 2.4, 5, i)))), 'menhir', [S]), (x, y, z(x, y)), r.uniform(-.3, .3), 1, tilt=(0, t)); lamp((x * .93, y - 1.3, z(x, y) + .5), (.35, .75, 1), 22, .3)
    T = Build()
    for i in range(150): x, y = (-1) ** i * r.uniform(5.6, 34), r.uniform(8, 60); H = r.uniform(.7, 1.5); Z = z(x, y) - .25; a = r.normal(0, .15); T.box(x, y, Z, .8, .2, H, a); T.prism(x, y, Z + H, .40, .22, .22, 8, 0, 0, True, 1, .28)
    obj(T.mesh('graves', [rock_mat('slab', (.10, .105, .11), 1.2, .4, bump=.6)]))
    for row in range(17): # the column, in step
        for c in range(6): x, y = (c - 2.5) * 1.25 + r.normal(0, .06), 10.5 + row * 2.6 + r.normal(0, .08); obj(model(f'skeleton-{(row + c) % 2}', tint=1.0, sat=.7, glow=3), (x, y, z(x, y) - .02), r.normal(0, .06), 2.4)
    for x, y, Z, a in ((-6.4, 20, 4.2, .4), (7.0, 26, 5.4, -.4), (-13, 33, 6, .2), (14, 38, 7, -.3), (3, 46, 8, 0)): obj(model('wraith-0', tint=1.2, glow=4), (x, y, Z), a, 3.2); lamp((x, y - .6, Z + 1.4), (.45, .85, 1), 70, .5)
    for i in range(50): x = (-1) ** i * r.uniform(16, 70); y = r.uniform(24, 120); obj(pine(i % 6, True, (.016, .024, .018), .5), (x, y, z(max(-50, min(50, x)), min(y, 80)) - .4), r.uniform(0, 6), r.uniform(7, 13))
    for x, y in ((-4.9, 13), (5.0, 21), (-5.0, 31), (5.2, 41)): Z = z(x, y); L = Build(); L.prism(0, 0, -.3, .07, .05, 3.4, 6); L.box(.3, 0, 3.0, .8, .07, .07); L.box(.6, 0, 2.3, .34, .34, .5, 0, 1); [L.box(.6 + a, b, 2.25, .05, .05, .6) for a in (-.19, .19) for b in (-.19, .19)]; L.prism(.6, 0, 2.85, .33, .05, .25, 4, 0, .785); obj(L.mesh('lantern', [wood(), emit_mat('cold', (.55, .88, 1), 16)]), (x, y, Z), 0 if x < 0 else math.pi); lamp((x + (.6 if x < 0 else -.6), y - .5, Z + 2.4), (.55, .85, 1), 110, .2)


def hellgate():
    sun((-.5, .75, .5), (1, .80, .56), 4.2, 2)
    def h(x, y): return .35 * (fbm(x * .10, y * .10, 0, 6, 2) - .5) + .9 * ss(7, 26, np.abs(x)) * ridged(x * .11, y * .11, 0, 6, 5) + .02 * y
    z = lambda x, y: float(h(np.array(float(x)), np.array(float(y)))); N = Nodes('glass'); P = N.n('NewGeometry', out=0); W = N.n('VectorMath', {0: P, 1: N.scale(N.noise(P, .5, 5, out=1), 2.6)}, operation='ADD'); cr = N.n('TexVoronoi', {'Vector': W, 'Scale': .26}, out=0, feature='DISTANCE_TO_EDGE'); f = N.noise(P, 4, 8, .62); live = N.ramp(N.noise(P, .09, 4), .47, .58); glow_ = N.mul(N.ramp(cr, .012, .0), live)
    ground('glass', h, N.bsdf(N.mix(f, (.014, .013, .014), (.055, .050, .049)), N.ramp(N.noise(P, .4, 6), .42, .58, .55, .92), bump=N.add(N.ramp(cr, 0, .12), N.mul(f, .4)), bump_k=.8, dist=.2, spec=.3, emit=(1, .30, .05), emit_k=N.mul(glow_, 14))); peaks((.12, .10, .095), .0, .7, 190, 41)
    st = masonry_mat('cathedral', (.17, .15, .135), 1.4, .2); B = Build(); r = np.random.default_rng(7)
    for s in (-1, 1): # what is left of a cathedral: piers and pointed arches marching to the gate, spires around it
        for i in range(6):
            x, y = s * (10.5 + .5 * i), 14 + i * 11; H = 12 + r.uniform(-2, 3) if i not in (1, 4) else r.uniform(5, 8); Z = z(x, y) - .5
            for a, b in ((0, 0), (.95, 0), (-.95, 0), (0, .95), (0, -.95)): B.prism(x + a, y + b, Z, .75, .7, H, 10)
            B.box(x, y, Z, 3.4, 3.4, 1.2); B.box(x, y, Z + 1.2, 3, 3, .4); B.box(x, y, Z + H, 3.2, 3.2, .7)
            if H > 9 and i < 5:
                for t in np.linspace(0, 1 if i % 2 == 0 else .42, 24 if i % 2 == 0 else 10): B.box(x, y + 11 * t, Z + H + .5 + 5.2 * (1 - abs(2 * t - 1) ** 1.7) , 1.5, 1.05, 1.0, r.normal(0, .02))
            if i % 2 == 0: spire(B, x + s * 4, y + 3, Z + 3, 1.8, 17 + 3 * r.random(), 8); B.prism(x + s * 4, y + 3, Z, 2.3, 2.1, 3.2, 8)
    for k in range(9): a = (k - 4) * .33; x, y = math.sin(a) * 40, 112 + 14 * math.cos(a) * -.6; H = 30 + 14 * math.cos(a * 1.6) + r.uniform(-4, 4); B.prism(x, y, -1, 4.2, 3.6, H * .5, 8); spire(B, x, y, H * .5 - 1, 3.6, H * .75, 8)
    for i in range(130): x, y = (-1) ** i * r.uniform(6, 22), r.uniform(8, 90); B.box(x, y, z(x, y) - .4, *r.uniform(.3, 1.7, 3), r.uniform(0, 3), 0, r.uniform(.6, 1))
    obj(B.mesh('ruin', [st, st, st, st, st]))
    N = Nodes('wound'); P = N.n('TexCoord', out=3); s = N.n('SeparateXYZ', {0: P}, out=None); e = N.n('CombineXYZ', {0: N.mul(s.outputs[0], .105), 1: N.mul(s.outputs[2], .078), 2: 0.0}); warp = N.math('SUBTRACT', N.noise(P, .16, 9, .66), .5); rad = N.add(N.n('VectorMath', {0: e}, out=1, operation='LENGTH'), N.mul(warp, .62)); q = N.noise(N.n('VectorMath', {0: P, 1: (.30, .3, .07)}, operation='MULTIPLY'), 1.0, 9, .68); body = N.ramp(rad, 1.0, .82); c = N.mix(N.ramp(rad, .95, .25), (1, .26, .04), (1, .66, .28)); N.t.links.new(N.n('MixShader', {0: body, 1: N.n('BsdfTransparent'), 2: N.n('Emission', {'Color': c, 'Strength': N.mul(N.ramp(q, .30, .68, 1.0, 4.6), N.ramp(rad, 1.0, .55, .7, 1.2))})}), N.out.inputs[0]); obj(grid(2, 2, lambda u, v: ((u - .5) * 40, u * 0, (v - .5) * 64), 'wound', [N.m]), (0, 98, 5)); lamp((0, 86, 7), (1, .55, .22), 90000, 9); lamp((-7, 20, 11), (1, .86, .70), 5200, 3)
    if not os.environ.get('EMPTY'): obj(model('boss-0', glow=2, jaw=.15), (0, 40, z(0, 40) - .1), .08, 11.5)
    for i in range(34): x, y, Z = r.uniform(-20, 20), r.uniform(14, 90), r.uniform(4, 26); obj(model('imp-0', tint=1.0, glow=2), (x, y, max(Z, 5)), r.normal(0, .7), 2.0, tilt=(.2, r.normal(0, .3)))
    a = r.random((26, 2)); y = 12 + 60 * a[:, 0]; x = (a[:, 1] - .5) * 16; [obj(model('imp-0', tint=1.0, glow=2), (p, q, z(p, q) + r.uniform(.4, 2.5)), r.normal(0, .3), 1.8) for p, q in zip(x, y) if abs(p) > 4 or q < 30]


def anvilwrack():
    sun((.75, .7, .30), (1, .66, .38), 3.6, 1.0)
    def h(x, y): c = 2.6 * np.sin(y * .05) + 5.5; return .4 * (fbm(x * .12, y * .12, 0, 6, 2) - .5) + .10 * fbm(x * 2, y * 2, 0, 5, 3) - .9 * ss(2.7, 1.9, np.abs(x - c)) + .015 * y
    z = lambda x, y: float(h(np.array(float(x)), np.array(float(y)))); ground('slag', h, mud('slag', (.018, .017, .017), (.075, .062, .052), .7)); peaks((.10, .095, .095), .2, .55, 260, 51); r = np.random.default_rng(8)
    N = Nodes('metal'); P = N.n('NewGeometry', out=0); n = N.noise(N.n('VectorMath', {0: P, 1: (1, .5, 1)}, operation='MULTIPLY'), 1.1, 8, .6); W = N.n('VectorMath', {0: P, 1: N.scale(N.noise(P, .9, 5, out=1), 1.3)}, operation='ADD'); cr = N.n('TexVoronoi', {'Vector': W, 'Scale': .46}, out=0, feature='DISTANCE_TO_EDGE'); heat = N.add(N.mul(N.ramp(cr, .12, .02), N.ramp(n, .62, .38, .35, 1)), N.mul(N.ramp(n, .47, .36), .8)); N.bsdf((.016, .013, .012), .85, bump=N.add(N.ramp(cr, 0, .2), N.mul(N.noise(P, 5, 8), .4)), bump_k=1, dist=.2, emit=N.mix(N.ramp(heat, .25, 1.0), (.75, .045, .006), (1, .50, .15)), emit_k=N.ramp(heat, .08, 1.0, .05, 10)); obj(grid(24, 500, lambda u, v: (2.6 * np.sin((5 + v * 105) * .05) + 5.5 + (u - .5) * 5, 5 + v * 105, u * 0 - .42 + .015 * (5 + v * 105)), 'run', [N.m]))
    for y in range(8, 105, 8): lamp((2.6 * math.sin(y * .05) + 5.5, y, .6), (1, .42, .12), 260, .8)
    st, iron = masonry_mat('works', (.11, .098, .088), 1.1, .4), Nodes('iron'); P = iron.n('TexCoord', out=3); q = iron.noise(P, 1.4, 9, .66); iron.bsdf(iron.mix(iron.ramp(q, .42, .62), (.045, .046, .05), (.12, .05, .022)), iron.ramp(q, .4, .6, .38, .85), iron.ramp(q, .5, .62, .9, .1), bump=q, bump_k=.6, dist=.05); hot = emit_mat('mouth', (1, .45, .12), 14); mats = [st, iron.m, wood(), hot, emit_mat('w', (1, .6, .25), 7)]
    B = Build()
    def rivets(x, y, Z, w, h_): [B.box(x + a, y, Z + b, .12, .08, .12, 0, 1) for a in np.arange(-w / 2 + .25, w / 2, .6) for b in (.15, h_ - .25)]
    # the great hammer in its frame
    X, Y = -8.5, 34
    for s in (-1, 1): B.box(X + s * 6.2, Y, -.5, 2.0, 2.6, 21, 0, 0); [B.box(X + s * 6.2, Y - 1.35, 2 + j * 3.4, 2.3, .22, .6, 0, 1) for j in range(6)]; B.box(X + s * 4.6, Y, 0, .5, .8, 20, 0, 1)
    B.box(X, Y, 19.5, 15.5, 3, 2.2, 0, 1); rivets(X, Y - 1.55, 19.5, 15, 2.2); B.box(X, Y, 8.4, 5.4, 3.4, 5.2, 0, 1); rivets(X, Y - 1.75, 8.4, 5.2, 5.2); B.box(X, Y, 7.4, 4.4, 3.0, 1.0, 0, 1); B.box(X, Y, 13.6, 1.2, 1.2, 6, 0, 1); B.box(X, Y, -.4, 7.6, 5.4, 1.6, 0, 0); B.box(X, Y, 1.2, 4.6, 3.2, 1.3, 0, 1); B.box(X, Y, 2.5, 3.0, 1.0, .5, 0, 3); lamp((X, Y - 2.6, 4.2), (1, .45, .13), 2600, .8)
    for s, R in ((-1, 3.0), (1, 2.3)): # wheels that lift it
        for j in range(28): a = j / 28 * 6.283; B.box(X + s * 5.6 + math.cos(a) * R, Y - 2.4, 21.5 + math.sin(a) * R - .2, .55, .5, .45, 0, 1)
        for j in range(6): a = j / 6 * 3.1416; [B.box(X + s * 5.6 + math.cos(a) * R * t, Y - 2.4, 21.5 + math.sin(a) * R * t - .15, .32, .3, .32, 0, 1) for t in np.linspace(-1, 1, 21)]
    for i, (x, y, R, H) in enumerate(((-24, 62, 3.2, 44), (-15, 78, 3.6, 52), (-3, 92, 3.8, 58), (16, 82, 3.4, 50), (26, 64, 3.0, 40), (37, 86, 3.4, 46), (-38, 84, 3.4, 42))): B.prism(x, y, -1, R * 1.5, R, H * .55, 12, 0); B.prism(x, y, H * .55 - 1, R, R * .78, H * .45, 12, 0); [B.prism(x, y, H * t, R * (1.36 - .62 * t), R * (1.36 - .62 * t), .6, 12, 1) for t in (.2, .4, .6, .8, .985)]
    for i, (x, y, w, H) in enumerate(((-26, 44, 13, 11), (-20, 60, 22, 14), (0, 70, 18, 16), (22, 50, 14, 12), (30, 40, 12, 9), (20, 72, 18, 15))): # halls with furnace mouths
        B.box(x, y, -.6, w, 12, H, 0, 0); [B.box(x - w / 2 + (j + .5) * w / 6, y - 3, H - .6, w / 6 * .92, 6.5, 2.4, 0, 1, .55) for j in range(6)]
        for j in range(int(w / 3.6)): X_ = x - w / 2 + (j + .7) * 3.6; B.box(X_, y - 6.05, H * .55, 1.1, .1, 1.9, 0, 4); [B.box(X_ + d, y - 6.12, H * .55, .08, .1, 1.9, 0, 1) for d in (-.3, 0, .3)]
        B.box(x, y - 6.1, 0, 3.4, .3, 3.6, 0, 3); [B.box(x + d, y - 6.4, 0, .22, .2, 3.8, 0, 1) for d in np.linspace(-1.6, 1.6, 6)]; B.box(x, y - 6.4, 3.6, 4.6, .9, .8, 0, 0); lamp((x, y - 8.5, 2.2), (1, .45, .13), 2400, 1.2)
    B.box(17, 33, 13.6, 30, .7, .9, 0, 1); [B.box(x, 33, -.5, .8, .8, 14.4, 0, 1) for x in (3.2, 15, 30)]; [B.box(13 , 33, 7.4 + j * .34, .16 if j % 2 else .3, .3 if j % 2 else .16, .32, 0, 1) for j in range(19)]; B.prism(13, 33, 4.6, 1.3, 1.9, 2.8, 14, 1); B.prism(13, 33, 7.0, 1.7, 1.7, .42, 14, 3)
    for i in range(90): x, y = (-1) ** i * r.uniform(9.5, 26), r.uniform(9, 40); B.box(x - 3, y, z(x, y) - .2, *r.uniform(.2, 1.4, 3), r.uniform(0, 3), int(r.integers(0, 3)), r.uniform(.6, 1))
    obj(B.mesh('works', mats))
    for i, (x, y, a) in enumerate(((-3.0, 19, .15), (-12, 23, .5), (11.5, 24, -.4), (1, 44, 0), (-15, 40, .3))): obj(model(f'juggernaut-{i % 2}', tint=1.0, sat=.8, glow=2), (x, y, z(x, y) - .1), a, 6.2)
    a = r.random((50, 2)); y = 9 + 40 * a[:, 0]; x = -13 + 15 * a[:, 1]; crowd(['goblin-0', 'goblin-2', 'goblin-3', 'goblin-4'], [(p, q) for p, q in zip(x, y) if math.hypot(p + 3, q - 19) > 3.4 and math.hypot(p + 12, q - 23) > 3.4 and abs(p) < q * .43], lambda x, y: r.uniform(-1, 1), {'goblin': 1.7}, z, 3)


if __name__ == '__main__':
    p, l, W, H, n, *t = sys.argv[1:]; W, H = int(W), int(H); s = reset(); bg = s.world.node_tree.nodes['Background'].inputs; bg[0].default_value = (*AMB[l][0], 1); bg[1].default_value = AMB[l][1]; camera((0, 0, EYE), (0, 100, EYE), 46, W, H, shift=(0, .07 * H / W), near=.1); globals()[l](); f = f'{p}-{l}.exr'
    render_tiles(f, int(n), t[0], int(t[1]), int(t[2]), MIST) if t else render(f, int(n), mist=MIST)
