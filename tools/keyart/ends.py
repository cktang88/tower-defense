"""The two endings. defeat: night, he stands in the burning ruin. victory: dawn, he lies before the gate that held."""
from title import *
SKY = {'defeat': ((.05, .075, .10), .5), 'victory': ((.30, .36, .42), .55)}
MIST = (5, 900)


def snag(seed, kept={}):
    """what fire and shells leave of a tree: a thick trunk, bent, broken off at some height, a few stumps of boughs"""
    if seed in kept: return kept[seed]
    q = np.random.default_rng(seed + 50); B = Build(); top = q.uniform(.30, .85); n = 7; bend = q.normal(0, .06, 2); at = lambda h: np.array([bend[0] * h * h * 2, bend[1] * h * h * 2, h]); R = lambda h: .030 * (1 - .75 * h)
    def limb(a, b, r0, r1, k=6): d = b - a; d = d / np.linalg.norm(d); s = np.cross(d, (.3, .9, .1)); s /= np.linalg.norm(s); t = np.cross(d, s); g = np.arange(k) / k * 6.2832; ring = lambda c, r_: [c + (s * math.cos(e) + t * math.sin(e)) * r_ for e in g]; B.put(ring(a, r0) + ring(b, r1), [(i, (i + 1) % k, k + (i + 1) % k, k + i) for i in range(k)], 0)
    hs = np.linspace(-.04, top, n)
    for a, b in zip(hs, hs[1:]): limb(at(a), at(b), R(max(a, 0)), R(b))
    for i in range(5): e = i / 5 * 6.2832; p = at(top) + np.array([math.cos(e), math.sin(e), 0]) * R(top) * .6; limb(p - (0, 0, .02), p + np.array([q.normal(0, .008), q.normal(0, .008), q.uniform(.02, .10)]), R(top) * .5, .0008, 4)
    for i in range(int(q.integers(4, 11))): h_ = q.uniform(.18, top * .97); e = q.uniform(0, 6.2832); l = q.uniform(.03, .17) * (1.15 - h_); p = at(h_); m = p + np.array([math.cos(e) * l * .6, math.sin(e) * l * .6, l * q.uniform(-.1, .35)]); limb(p, m, .0085, .006, 4); limb(m, m + np.array([math.cos(e + .5) * l * .5, math.sin(e + .5) * l * .5, l * q.uniform(-.3, .5)]), .006, .001, 4)
    kept[seed] = B.mesh('snag', [Nodes('char').bsdf((.016, .013, .011), .9)]); return kept[seed]


def make(which, W, H):
    s = reset(); r = np.random.default_rng(3); win = which == 'victory'; c, k = SKY[which]; bg = s.world.node_tree.nodes['Background'].inputs; bg[0].default_value = (*c, 1); bg[1].default_value = k
    camera((0, 0, 0), (0, 100, 0), 46, W, H, shift=(0, -.03 * H / W)); V = math.tan(math.radians(23)) # the horizon a good third down: the lower half belongs to the words
    if win: sun((-.09, 1, .215), (1, .62, .30), 6, 1.0); sun((-.8, -1, .55), (1, .74, .46), 4.2, 6); sun((-1, -.6, .8), (.5, .66, .85), .8, 15)
    else: sun((-.8, -.3, .8), (.40, .58, .80), .75, 15); sun((.7, .8, .35), (.45, .62, .85), 1.6, 6) # storm light on the edges
    FX, FY, FZ, FS = (-62, 600, 2, .82) if win else (-86, 340, -2, .92)
    def h(x, y):
        f = -4.6 + 1.7 * (fbm(x * .07, y * .07, 0, 6, 3) - .5) + .30 * (fbm(x * .8, y * .8, 0, 5, 4) - .5) + 9 * ridged(x * .012, y * .012, 0, 6, 8) * ss(60, 180, y) * ss(20, 90, np.abs(x - FX * y / FY)); d = np.hypot((x - FX) / 1.25, y - FY); f = f + (FZ - .4 - f) * ss(110 * FS, 78 * FS, d)
        if not win: f = f + 3.4 * ss(9, 1.5, np.hypot(x * .8, y - 31)) * (.75 + .5 * ridged(x * .25, y * .25, 0, 5, 9)) # the heap he stands on
        return f + ss(.38, .75, np.abs(x / y)) * ss(60, 260, y) * (60 if win else 40) * ridged(x * .006, y * .006, 3, 7, 12)
    z = lambda x, y: float(h(np.array(float(x)), np.array(float(y)))); gu = lambda n: max(60, int(n * Q)); N = Nodes('mud'); P = N.n('NewGeometry', out=0); wet, fine = N.noise(P, .30, 5), N.noise(P, 3, 9, .66); g1 = N.n('SeparateColor', {0: N.image('Ground103_n.png', False, N.scale(P, .25), True)}, out=2); a = .55 if not win else .62
    mud = N.bsdf(N.mix(fine, (.012, .010, .009), (.05, .039, .03)), N.ramp(wet, .45, .58, a * (.5 if not win else 1.05), .9), bump=N.mul(N.add(N.mul(fine, .8), g1), N.ramp(wet, .43, .57, .10, 1.0)), bump_k=1, dist=.25, spec=.5 if not win else .22)
    obj(grid(gu(1700), gu(1500), lambda u, v: (lambda y: ((u - .5) * 2 * .75 * y, y, h((u - .5) * 2 * .75 * y, y)))(6 * (900 / 6) ** v), 'land', [mud]))
    fortress.RUIN[0] = 0.0 if win else .62; obj(fortress.foundry(win=14 if win else 3, fire=20), (FX, FY, FZ), .06, FS); fortress.RUIN[0] = 0.0
    lamp((FX, FY - 26 * FS, FZ + 27 * FS), (1, .36, .09), 140000, 3)
    n = int(1500 * max(Q, .4)); y = 70 * (600 / 70) ** r.random(n); x = (r.random(n) * 2 - 1) * .55 * y; ok = (np.hypot(x - FX, y - FY) > 105 * FS) & (fbm(x * .02, y * .02, 0, 4, 15) > .47) & (np.abs(x / y) > .10)
    for q in np.where(ok)[0]: 
        if r.random() < (.62 if not win else .5): continue
        kind = r.random(); lean = (r.normal(0, .10), r.normal(0, .10)); at = (x[q], y[q], z(x[q], y[q]) - .3)
        if win and kind < .62: obj(pine(int(r.integers(6)), False, tiers=26, full=1.25), at, r.uniform(0, 6.28), r.uniform(6, 13))
        elif kind < .86: obj(snag(int(r.integers(7))), at, r.uniform(0, 6.28), r.uniform(5, 12), tilt=lean)
        else: obj(pine(int(r.integers(6)), True), at, r.uniform(0, 6.28), r.uniform(5, 12), tilt=lean)
    if win:
        L = obj(model('boss-7', tint=.9, glow=.6, sat=.9), (0, 0, 0), 0, 30); L.rotation_euler = (0, 0, .38); c_ = np.mean([v.co for v in L.data.vertices], 0) * 30; a_ = .38; lamp((-9, 38, 9), (1, .70, .40), 5200, 3); L.location = (3 - c_[0] * math.cos(a_) + c_[1] * math.sin(a_), 58 - c_[0] * math.sin(a_) - c_[1] * math.cos(a_), z(3, 58) - .8 - 30 * float(np.percentile([v.co.z for v in L.data.vertices], 22)))
        teal = (.012, .085, .095); [obj(g, (x, y, z_), .3 - .2 * i, k, tilt=(.03, .05 - .05 * i)) for i, (x, y, z_, k) in enumerate(((-9.5, 40, z(-9.5, 40), 1.5), (-3.5, 74, z(-3.5, 74), 1.7), (15.5, 46, z(15.5, 46), 1.4), (-17, 74, z(-17, 74), 1.6), (24, 90, z(24, 90), 1.6))) for g in banner(20 + i, color=teal)]
        for i in range(70): y = r.uniform(18, 95); x = r.uniform(-.44, .44) * y; q = ('orc-8', 'goblin-6', 'skeleton-5')[i % 3]; obj(model(q, kit=(5 if i % 24 == 4 else i // 3 % 4) if q[0] == 'g' else None, tint=.7, sat=.7, glow=.2), (x, y, z(x, y) - .05), r.uniform(0, 6.28), {'o': 2.6, 'g': 1.7, 's': 2.4}[q[0]])
    else:
        obj(model('boss-2', glow=2.0, jaw=.12), (0, 31, z(0, 31) - .3), .12, 7.6)
        tops = [(FX + a * FS, FY + b * FS, FZ + c_ * FS, w) for a, b, c_, w in ((-22, 20, 40, 26), (20, 26, 44, 30), (0, 36, 60, 34), (-46, -8, 14, 16), (40, -20, 12, 18), (50, 26, 12, 16), (-8, -8, 48, 22), (12, 4, 50, 24))]
        for i, (x, y, z_, w) in enumerate(tops):
            for q in range(5): o = obj(flame(i * 7 + q), (x + r.normal(0, w * .12), y + r.normal(0, 2), z_ - 4), r.uniform(0, 6), w * r.uniform(.5, 1.05)); o.visible_diffuse = o.visible_shadow = False
            lamp((x, y - 6, z_ + w * .3), (1, .36, .08), 26000 * (w / 24) ** 2, 4)
        lamp((3, 43, 5), (1, .38, .10), 9000, 1.5); lamp((-9, 60, 6), (1, .38, .10), 9000, 1.5) # the fire behind him that draws his edge
        for i in range(120):
            y = r.uniform(19, 80); f = r.uniform(.09, .48) * (1 if i % 2 else -1); x = f * 2 * V * y * .98; q = ('orc-6', 'orc-7', 'orc-0', 'goblin-5', 'skeleton-4', 'skeleton-3', 'goblin-1', 'orc-3')[i % 8]; obj(model(q, kit=(5 if i % 24 == 6 else i // 8 % 4) if q[0] == 'g' else None, tint=.7, sat=.65, glow=1.5), (x, y, z(x, y) - .05), math.atan2(31 - y, -x) + math.pi / 2 + r.normal(0, .3), {'o': 2.6, 'g': 1.7, 's': 2.45}[q[0]])
        for i, (x, y, k_) in enumerate(((-7.2, 30, 1.0), (7.6, 27, .95), (-13, 44, 1.3), (14.5, 47, 1.3), (-4.4, 60, 1.2), (22, 60, 1.4))): [obj(g, (x, y, z(x, y) - .2), .2 - .1 * i, k_, tilt=(.04, .06 * (-1) ** i)) for g in banner(30 + i)]
        for x, y in ((-5.4, 26), (9.5, 33), (-11, 35), (5.2, 40)): Z = z(x, y); [setattr(obj(flame(int(x * 9 + q) % 50), (x, y, Z + 2.5), q * 2, 1.0 - .2 * q), 'visible_shadow', False) for q in range(3)]; lamp((x, y - .2, Z + 3), (1, .4, .1), 260, .15)
    return s


if __name__ == '__main__': # ends.py <out-prefix> victory|defeat <W> <H> <samples> [tiles nx ny]
    p, l, W, H, n, *t = sys.argv[1:]; make(l, int(W), int(H)); f = f'{p}-{l}.exr'
    render_tiles(f, int(n), t[0], int(t[1]), int(t[2]), MIST) if t else render(f, int(n), mist=MIST)
