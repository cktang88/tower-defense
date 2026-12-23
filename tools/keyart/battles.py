"""The ten battles of the road, one picture each for their loading screens: battles.py <out-prefix> <level> <W> <H> <samples> [tiles nx ny]
One valley, seen from the road: the Foundry far off, the horde on it, the towers of that level at work. Every level has its own hour,
its own foes and one thing that happens. The middle stays quiet, for the forge's wheel turns there while the game loads."""
from title import *
import map as campaign
HFOV, RISE, MIST = 46, .05, (4, 900)
# sun: where it stands (x, y, z), colour, strength; sky: colour and strength of the light from above; land: grass or snow, how wet
SPEC = {
    'light': dict(sun=((.55, 1, .16), (1, .66, .36), 9), sky=((.30, .38, .46), .75), seed=3, snow=0),
    'wings': dict(sun=((-.5, 1, .30), (.62, .74, .86), 3), sky=((.17, .23, .30), .85), keep=-120, seed=5, snow=0),
    'shelf': dict(sun=((-.6, 1, .10), (1, .44, .20), 6), sky=((.20, .26, .34), .70), seed=8, snow=0),
    'hand': dict(sun=((.7, .9, .35), (.60, .76, .86), 2.4), sky=((.14, .21, .27), .75), seed=11, snow=0),
    'tide': dict(sun=((-.35, 1, .22), (1, .74, .44), 8), sky=((.30, .36, .40), .80), eye=6.5, seed=14, snow=0),
    'lean': dict(sun=((.45, 1, .12), (1, .58, .26), 8), sky=((.36, .33, .30), .70), seed=17, snow=0),
    'winter': dict(sun=((-.5, 1, .18), (1, .80, .62), 5), sky=((.36, .46, .58), .95), seed=20, snow=1),
    'fronts': dict(sun=((-.8, .6, .7), (.44, .62, .84), 1.6), sky=((.10, .16, .23), .85), eye=6.5, keep=20, seed=23, snow=0),
    'drop': dict(sun=((.35, 1, .20), (1, .70, .42), 8), sky=((.28, .36, .42), .75), eye=8, seed=26, snow=0),
    'warlord': dict(sun=((.05, 1, .10), (1, .42, .16), 9), sky=((.18, .22, .28), .75), seed=29, snow=0),
}
TALL = {'orc': 2.7, 'goblin': 1.75, 'skeleton': 2.45, 'imp': 1.9, 'ogre': 5.0, 'juggernaut': 5.2, 'boss': 12, 'shaman': 2.4, 'wraith': 2.6}
WALK = {'goblin': [f'goblin-{i}' for i in (0, 1, 2, 3, 4)], 'orc': [f'orc-{i}' for i in (0, 1, 2, 3, 4, 15)], 'skeleton': [f'skeleton-{i}' for i in range(4)], 'ogre': ['ogre-0', 'ogre-1', 'ogre-2'], 'juggernaut': ['juggernaut-0', 'juggernaut-1'], 'imp': ['imp-0', 'imp-1']}


def make(which, W, H):
    S = SPEC[which]; s = reset(); r = np.random.default_rng(S['seed']); bg = s.world.node_tree.nodes['Background'].inputs; bg[0].default_value = (*S['sky'][0], 1); bg[1].default_value = S['sky'][1]; V = math.tan(math.radians(HFOV / 2))
    camera((0, 0, 0), (0, 100, 0), HFOV, W, H, shift=(0, RISE * H / W)); sun(*S['sun'], 1.5); sun((-.3, -1, .6), tuple(np.array(S['sky'][0]) / max(S['sky'][0])), 1.1, 60)
    snow = S['snow']; drop = which == 'drop'; FX, FY, FZ, FS = S.get('keep', 128), 560, 10, .74
    road = river({'hand': [(-2, 4, 0), (3, 40, 0), (-16, 110, 0), (30, 260, 0), (FX, 470, 0)], 'fronts': [(0, 4, 0), (0, 40, 0), (8, 120, 0), (60, 280, 0), (FX, 470, 0)]}.get(which, [(1, 4, 0), (-3, 34, 0), (12, 90, 0), (10, 170, 0), (64, 300, 0), (FX, 470, 0)]))
    more = [river(p) for p in ([(-6, 30, 0), (-32, 70, 0), (-70, 170, 0), (-80, 330, 0)], [(6, 30, 0), (30, 62, 0), (76, 130, 0), (150, 260, 0)])] if which == 'fronts' else []
    def h(x, y):
        o = off_line(x, y, road)
        for m in more: o = np.minimum(o, off_line(x, y, m))
        f = -S.get('eye', 3.3) + 2.6 * (fbm(x * .035, y * .035, 0, 6, S['seed']) - .5) * ss(3, 14, o) + .34 * (fbm(x * .8, y * .8, 0, 5, 4) - .5) + (5 + 9 * ss(40, 160, y)) * ridged(x * .014, y * .014, 0, 7, S['seed'] + 5) * ss(10, 46, o) - .25 * ss(3.4, 1.8, o)
        d = np.hypot((x - FX) / 1.25, y - FY); f = f + (FZ - .4 - f) * ss(125 * FS, 80 * FS, d); n = ridged(x * .006, y * .006, 3, 7, S['seed'] + 9)
        f = f + ss(.30, .62, np.abs(x / y + .04) + .16 * (n - .5)) * ss(70, 320, y) * (26 + 82 * n)
        if drop: f = f - 60 * ss(9, 5, np.abs(y - 42 - 3 * noise(x * .12, 0, 0, 4)) - 6) * (.8 + .4 * ridged(x * .06, y * .06, 0, 5, 3)) # the gorge
        return f
    z = lambda x, y: float(h(np.array(float(x)), np.array(float(y)))); gu = lambda n: max(60, int(n * Q)); at = lambda f, y: (f * 2 * V * y, y)
    # ground: grass and earth, the road trodden to mud, rock where it is steep
    N = Nodes('valley'); P = N.n('NewGeometry', out=0); up = N.n('SeparateXYZ', {0: N.n('NewGeometry', out=None).outputs['Normal']}, out=2); big, mid, fine = N.noise(P, .10, 6), N.noise(P, .9, 8, .62), N.noise(P, 6, 8, .66); tr = N.attr('road', 'Fac'); rk = N.image('Ground103_n.png', False, N.scale(P, .22), True); g1 = N.n('SeparateColor', {0: rk}, out=2)
    dry = which in ('lean', 'shelf'); a, b = ((.075, .058, .028), (.030, .026, .014)) if dry else ((.044, .052, .020), (.020, .026, .012)); c = N.mix(N.ramp(mid, .35, .65), b, a); c = N.mix(N.ramp(N.add(big, N.mul(fine, .3)), .55, .72), c, (.052, .040, .026)); mudc = N.mix(fine, (.018, .014, .010), (.066, .050, .036)); c = N.mix(N.ramp(N.add(tr, N.mul(N.math('SUBTRACT', mid, .5), .9)), .34, .66), c, mudc)
    c = N.mix(N.ramp(up, .80, .60), c, N.mix(mid, (.030, .029, .030), (.082, .078, .074)))
    if snow: c = N.mix(N.mul(N.ramp(up, .62, .84), N.math('SUBTRACT', 1.0, N.mul(tr, N.ramp(mid, .42, .60, .1, .9)))), c, N.mix(fine, (.62, .69, .80), (.80, .84, .90)))
    wet = N.mul(tr, N.ramp(big, .40, .58)); m = N.bsdf(c, N.math('SUBTRACT', .92, N.mul(wet, .74)), bump=N.add(N.mul(fine, .7), N.add(N.mul(mid, .8), N.mul(g1, .6))), bump_k=.9, dist=.22, spec=.45)
    def land(u, v): y = 5 * (900 / 5) ** v; x = (u - .5) * 2 * .80 * y; return x, y, h(x, y)
    nx, ny = gu(1700), gu(1500); L = grid(nx, ny, land, 'land', [m]); co = np.empty(len(L.vertices) * 3, np.float32); L.vertices.foreach_get('co', co); co = co.reshape(-1, 3); o = off_line(co[:, 0], co[:, 1], road)
    for q in more: o = np.minimum(o, off_line(co[:, 0], co[:, 1], q))
    L.attributes.new('road', 'FLOAT', 'POINT').data.foreach_set('value', ss(4.2, 1.6, o).astype(np.float32)); obj(L)
    far = lambda u, v: (lambda x, y: (x, y, -60 + 420 * ridged(x * .0016 + S['seed'], y * .0016, 0, 8, 31) ** 1.3 * ss(.0, .30, np.abs(u - .62)) * ss(0, .3, v)))((u - .5) * 1.3 * (1000 + 1900 * v), 1000 + 1900 * v)
    if which == 'hand': # the mountain with its broken crown
        base = far
        def far(u, v): x, y, q = base(u, v); a, b = x + 330, y - 1500; d = np.hypot(a, b); t = np.arctan2(b, a); rim = 300 + 75 * np.abs(np.sin(t * 4.5 + 1)) ** .6 - 46 * noise(np.cos(t) * 5, np.sin(t) * 5, 0, 3); peak = np.minimum(470 - d * .95 + 70 * (ridged(x * .006, y * .006, 0, 7, 9) - .5), np.where(d < 165, rim * ss(60, 150, d) + 200 * (1 - ss(60, 150, d)), 9e9)); return x, y, np.maximum(q * .5, peak)
    obj(grid(gu(900), gu(360), far, 'far', [rock_mat('farrock', (.09, .09, .10), 110, snow=.9 if snow else .55)]))
    obj(fortress.foundry(win=10, fire=20), (FX, FY, FZ), .16, FS); lamp((FX - 4, FY - 28 * FS, FZ + 27 * FS), (1, .36, .09), 90000, 3)
    n = int(2600 * max(Q, .4)); y = 34 * (640 / 34) ** r.random(n); x = (r.random(n) * 2 - 1) * .62 * y; o = off_line(x, y, road)
    for q in more: o = np.minimum(o, off_line(x, y, q))
    ok = (o > 11 + y * .03) & (np.hypot(x - FX, y - FY) > 112 * FS) & (fbm(x * .02, y * .02, 0, 4, 15) > (.52 if which != 'lean' else .60)) & ((np.abs(x / y) > .16) | (y > 150)) & ~(drop & (np.abs(y - 42) < 20))
    for q in np.where(ok)[0]: obj(pine(int(r.integers(6)), r.random() < (.5 if which == 'lean' else .10), snow=.9 * snow, tiers=38, full=1.3), (x[q], y[q], z(x[q], y[q]) - .3), r.uniform(0, 6.28), r.uniform(6, 14))
    if not snow: litter(h, r)

    put = lambda name, x, y, yaw=0.0, k=1.0, dz=0.0, **kw: obj(model(name, **{'tint': 1.2, 'sat': .74, 'dirt': 0 if name[:2] in ('sk', 'im', 'ju') else .7, **kw}), (x, y, z(x, y) - .05 + dz), yaw + (0 if kw.get('home') else 0), TALL[name.split('-')[0]] * k * r.uniform(.95, 1.06))
    def march(kinds, n, y0, y1, wide=3.2, line=None, away=False, skip=lambda x, y: False):
        """a column on the road, coming at us (or walking away): dense, nobody in step"""
        line = road if line is None else line
        for i in range(n):
            y = y0 * (y1 / y0) ** r.random(); p = line[np.argmin(np.abs(line[:, 1] - y))]; x = p[0] + r.normal(0, wide * .55)
            if skip(x, y): continue
            k = kinds[int(r.integers(len(kinds)))]; t = line[min(len(line) - 1, np.argmin(np.abs(line[:, 1] - y)) + 6)] - p; put(WALK[k][int(r.integers(len(WALK[k])))], x, y, (math.pi if away else 0) - math.atan2(t[0], t[1]) * .8 + r.normal(0, .22))
    def tower(kind, f, y, k=1.0, yaw=0.0, dz=0.0, glow=6): X, Y = at(f, y); Z = z(X, Y) + dz; B = Build(); B.prism(0, 0, -5, 3.9 * k, 3.1 * k, 5.05, 9, 0, .2); obj(B.mesh('foot', [masonry_mat('foot', (.075, .072, .070), .8, .4)]), (X, Y, Z)); obj(model('tower-' + kind, glow=glow, sat=.8), (X, Y, Z), yaw, k); return np.array([X, Y, Z]), k
    def tip(t, kind): v = np.array(max((q.co for q in model('tower-' + kind, glow=6).vertices), key=lambda c: c.z)); return t[0] + v * t[1]
    def standards(spots): [[obj(g, (*at(f, y), z(*at(f, y)) - .2), .3 - .2 * i, k, tilt=(.04, .06 * (-1) ** i)) for g in banner(40 + i)] for i, (f, y, k) in enumerate(spots)]
    def torches(spots):
        for i, (f, y) in enumerate(spots): x, y = at(f, y); Z = z(x, y); obj(torch(), (x, y, Z), 0, 2.3); [setattr(obj(flame(i * 3 + q, wind=.8), (x, y, Z + 2.6), q * .5, 1.15 - .25 * q), 'visible_shadow', False) for q in range(3)]; lamp((x, y - .2, Z + 3.0), (1, .42, .13), 150, .2)
    def shots(a, b, n, color=(1, .62, .22), k=26): # tracer rounds, each a streak
        a, b = np.asarray(a, float), np.asarray(b, float); d = b - a; m = emit_mat('tracer', color, k)
        for i in range(n): u = (i + r.random() * .5) / n; p = a + d * u + r.normal(0, .10, 3); B = Build(); B.prism(0, 0, 0, .035, .012, 1.5, 6, 0); q = frost.ghost(obj(B.mesh('tracer', [m]), tuple(p))); q.rotation_euler = frost.aim(a, b)
    def burst(f, y, R, seed=1): x, y = at(f, y); Z = z(x, y); frost.fireball((x, y, Z + R * .55), R, 1.2, seed); lamp((x, y - R * .4, Z + R), (1, .42, .12), 700 * R * R, .5 * R); [obj(model(q, tint=.35, sat=.5, glow=0), (x + dx * R, y - .3 * R, Z + dz * R), 0, 2.4, tilt=(a, a * 1.4)) for q, dx, dz, a in (('orc-21', -.9, 1.5, 1.0), ('goblin-13', .3, 2.1, -1.5), ('skeleton-4', 1.1, 1.3, .8))]; return x, y

    def mark(kind, f, y, k=1.0, yaw=0.0, dz=0.0): x, y = at(f, y); return obj(model('lm-' + kind, tint=.62, sat=.8, grain=1.6), (x, y, z(x, y) - .5 + dz), yaw, k)
    if which in ('light', 'winter', 'fronts', 'shelf'): f, y, k, yaw = {'light': (-.23, 150, 2.0, .45), 'winter': (-.36, 150, 2.0, .5), 'fronts': (-.12, 175, 2.4, .1), 'shelf': (.13, 190, 2.0, -.3)}[which]; mark('colossus', f, y, k, yaw) # the stone king of the Three Roads
    if which == 'tide': mark('skeleton', -.12, 120, 2.0, .25)
    if which == 'drop': mark('tree', -.21, 92, 2.0)
    if which == 'warlord': mark('sword', .17, 120, 2.0, .2)
    if which == 'light': # the first of them, and one gun
        march(['goblin'], 46, 17, 120, 3.4); put('goblin-3', *at(-.30, 13), .5); put('goblin-12', *at(.27, 15), -.4); put('goblin-2', *at(-.17, 19), .2)
        t = tower('bolt', .36, 34, 1.25, 2.2); shots(tip(t, 'bolt') + (-1.2, -1, -1.2), (*at(-.09, 40)[:2], z(*at(-.09, 40)) + 1), 9); lamp(tuple(tip(t, 'bolt') + (-1.6, -1.4, -1)), (1, .6, .25), 260, .2); standards([(-.40, 30, 1.0), (-.22, 62, 1.1)])
    if which == 'wings':
        for i in range(44): f, y = r.uniform(-.47, .47), 15 * (120 / 15) ** r.random(); x, y = at(f, y); Z = y * r.uniform(.02, .27); o = obj(model(WALK['imp'][i % 2], tint=1.2, glow=5), (x, y, Z), r.normal(0, .5), 2.2); o.rotation_euler.x = .5 + r.normal(0, .15)
        t = tower('arc', .37, 38, 1.35); p = tip(t, 'arc'); hit = [(*at(.20, 36), 5.6), (*at(.06, 33), 6.8), (*at(-.12, 30), 4.4), (*at(-.27, 28), 5.4)]; [setattr(obj(model('imp-0', tint=.9, glow=6), q, r.normal(0, .4), 2.8).rotation_euler, 'x', .5) for q in hit]; lightning([tuple(p), *[(a, b - 1.2, c + 1.4) for a, b, c in hit]], .075, 20, 9); [lamp((a, b - 2, c + 1.6), (.5, .55, 1), 500, .5) for a, b, c in hit]; lamp(tuple(p), (.5, .55, 1), 900, .5)
        march(['goblin'], 24, 26, 120, 3.0); tower('arc', -.40, 70, 1.35)
    if which == 'shelf':
        march(['skeleton'], 120, 25, 130, 3.6); X, Y = road[np.argmin(np.abs(road[:, 1] - 23))][:2]; B = Build(); w = Nodes('stake'); P = w.n('TexCoord', out=3); g = w.noise(w.n('VectorMath', {0: P, 1: (4, 4, .6)}, operation='MULTIPLY'), 2, 6, .65); w.bsdf(w.mix(g, (.018, .011, .007), (.105, .062, .034)), .85, bump=g, bump_k=.8, dist=.03)
        for i in range(26): u = (i / 25 - .5) * 11; e = Build(); e.prism(0, 0, 0, .13, .11, 2.6, 7, 0); e.prism(0, 0, 2.6, .11, .0, .5, 7, 0); q = obj(e.mesh('stake', [w.m]), (X + u, Y + r.normal(0, .25), z(X + u, Y) - .4), r.uniform(0, 6)); q.rotation_euler = (-.75 + r.normal(0, .12), r.normal(0, .14), 0)
        B.box(0, -.35, .55, 11.5, .26, .26, .02, 0); B.box(0, -.75, .15, 11.5, .26, .26, -.02, 0); obj(B.mesh('beams', [w.m]), (X, Y, z(X, Y))); tower('cannon', .38, 30, 1.35, 2.4); tower('cannon', -.42, 46, 1.35, .6); burst(-.13, 44, 4.2, 2); put('skeleton-4', X - 3.2, Y + 1.2, .2); put('skeleton-4', X + 2.6, Y + 1.4, -.2); torches([(-.27, 20), (.24, 19)])
    if which == 'hand':
        x, y = at(-.33, 60); obj(model('kit-mine', tint=.55, sat=.35, grain=2.0), (x, y, z(x, y) - .4), .5, 13); torches([(-.24, 50), (-.38, 46)]); kinds = ['orc-0', 'orc-17', 'orc-19', 'goblin-12', 'orc-2']; spots = [at(-.21, 40), at(-.10, 19), at(.13, 17), at(.03, 34), at(-.12, 60)]
        for (x, y), q in zip(spots[1:], kinds[1:]): put(q, x, y, r.normal(0, .3))
        a = at(.40, 40); I = (*spots[1], z(*spots[1]) + 1.4); c = frost.frost_tower((*a, z(*a) + .5), I, .72); I = np.array(I); d = (I - c) / np.linalg.norm(I - c); frost.ray(c + d * .7, I, .22, .38); frost.freeze('orc-17', (*spots[1], z(*spots[1])), .3, 2.8, 2); frost.spears((I[0], I[1] + .4, I[2] - 1.4), h, r, 18, .55)
        t = tower('arc', .27, 58, 1.35); lightning([tuple(tip(t, 'arc')), *[(X, Y - .8, z(X, Y) + 2.4) for X, Y in (spots[3], spots[1], spots[2])]], .06, 20, 4); [lamp((X, Y - 1.4, z(X, Y) + 2.8), (.5, .55, 1), 420, .4) for X, Y in spots[1:4]]
    if which == 'tide':
        march(['goblin'], 420, 13, 210, 9.5, skip=lambda x, y: abs(x) < 2 and y < 20); march(['orc'], 14, 40, 160, 6)
        for f, y, to in ((.40, 36, (.10, 40)), (-.41, 44, (-.14, 42)), (.27, 74, (.03, 66))): t = tower('bolt', f, y, 1.3, 2.4 if f > 0 else .7, 1.0); p = tip(t, 'bolt') + (0, -1, -1.2); [shots(p, (*at(to[0] + q, to[1]), z(*at(to[0] + q, to[1])) + .8), 8) for q in (-.07, 0, .07)]; lamp(tuple(p + (0, -1, 0)), (1, .6, .25), 320, .3)
        standards([(-.30, 26, 1.0), (.18, 40, 1.0), (-.10, 58, 1.1), (.30, 52, 1.1), (.05, 90, 1.3)])
    if which == 'lean':
        march(['skeleton', 'skeleton', 'skeleton', 'orc'], 60, 20, 140, 3.6); x, y = at(-.36, 44); [obj(campaign.house(i), (*at(q, w), z(*at(q, w)) - .2), a, k) for i, q, w, a, k in ((1, -.40, 40, .5, 9), (4, -.30, 62, -.4, 9), (7, -.45, 74, .2, 9), (3, .20, 92, .3, 9))]; lamp((*at(-.36, 34), z(*at(-.36, 34)) + 2.5), (1, .45, .14), 700, .6); mark('mill', -.20, 78, 1.35, -.35)
        tower('cannon', .39, 36, 1.35, 2.4); burst(.12, 58, 3.6, 4); t = tower('arc', .30, 66, 1.3); [obj(model('kit-fence_wood', tint=.45, sat=.5), (*at(-.45 + i * .035, 26 + i * .5), z(*at(-.45 + i * .035, 26 + i * .5))), 1.5 + r.normal(0, .1), 2.4) for i in range(7) if i != 4]
    if which == 'winter':
        X, Y = at(-.10, 30); I = np.array([X, Y, z(X, Y) + 2.6]); a = at(.38, 36); c = frost.frost_tower((*a, z(*a) + .5), I, .78); d = (I - c) / np.linalg.norm(I - c); frost.ray(c + d * .8, I, .24, .44); frost.freeze('ogre-3', (X, Y, z(X, Y) - .1), .35, 5.4, 3); frost.spears((X, Y + .5, z(X, Y)), h, r, 30, .8); s.frame_set(1); frost.splinters((X, Y, I[2]), r, None); s.render.use_motion_blur = True; s.render.motion_blur_shutter = .9
        put('ogre-1', *at(-.33, 27), .45, 1.05); put('ogre-0', *at(.14, 44), -.2); put('ogre-2', *at(-.24, 58), .2); march(['ogre'], 7, 70, 170, 5); march(['goblin'], 22, 34, 120, 5); tower('cannon', -.43, 46, 1.35, .7)
    if which == 'fronts':
        for q, l in enumerate((road, *more)): march([('orc', 'goblin'), ('skeleton',), ('goblin', 'orc')][q], 70, 24 if q == 0 else 40, 200, 3.0, l)
        for l in (road, *more):
            for i in range(9): y = 34 * (240 / 34) ** ((i + r.random() * .5) / 9); p = l[np.argmin(np.abs(l[:, 1] - y))]; x = p[0] + 3.4 * (-1) ** i; Z = z(x, p[1]); obj(torch(), (x, p[1], Z), 0, 2.4); [setattr(obj(flame(i * 5 + k, wind=.8), (x, p[1], Z + 2.7), k * .5, 1.25 - .25 * k), 'visible_shadow', False) for k in range(3)]; lamp((x, p[1] - .2, Z + 3.2), (1, .42, .13), 230, .25)
        t = tower('prism', .33, 40, 1.5, glow=1.4); p = tip(t, 'prism'); e = tower('arc', -.36, 40, 1.35); lightning([tuple(tip(e, 'arc')), tuple(p), (*more[1][np.argmin(np.abs(more[1][:, 1] - 78))][:2], 0.0)], .05, 20, 5); lamp(tuple(p + (0, -2, 0)), (.55, .5, 1), 1500, .6); tower('cannon', -.24, 72, 1.35, .8)
    if which == 'drop':
        B = Build(); X = float(road[np.argmin(np.abs(road[:, 1] - 42)), 0]); st = masonry_mat('bridge', (.085, .080, .074), .9, .3); deck = z(X, 22) + .2
        for i in range(46): y = 24 + i * .8; B.box(X, y, deck - 1.0 + r.normal(0, .03), 6.6, .78, 1.0, r.normal(0, .006), 0); [B.box(X + q * 3.1, y, deck, .5, .5, .95 if i % 3 else 1.5, 0, 0) for q in (-1, 1) if r.random() > .10]
        for y in (31, 42, 53): B.prism(X, y, deck - 60, 3.4, 2.5, 59.2, 8, 0, .39)
        for y0 in (24, 31, 42, 53):
            w = {24: 7, 31: 11, 42: 11, 53: 7}[y0]
            for i in range(17): a = (i + .5) / 17 * math.pi; B.box(X, y0 + w / 2 - math.cos(a) * w / 2, deck - 6.2 + math.sin(a) * 4.6, 6.0, .9, 1.1, 0, 0)
        obj(B.mesh('bridge', [st])); on = lambda n, x, y, yaw=0.0: obj(model(n, tint=1.15, sat=.8), (x, y, deck - .05), yaw, TALL[n.split('-')[0]])
        on('juggernaut-0', X - .3, 27, .1); on('juggernaut-1', X + .6, 38, -.1); on('juggernaut-0', X - .8, 50, .1); [on(WALK['orc'][i % 6], X + r.uniform(-2.3, 2.3), y, r.normal(0, .2)) for i, y in enumerate((31, 32.5, 34, 43, 44.5, 46, 54, 56))]; march(['juggernaut'], 4, 66, 150, 4); march(['orc'], 30, 62, 180, 5)
        t = tower('harpoon', .40, 25, 1.15, 2.3); p = tip(t, 'harpoon') + (-.6, -1, -1.2); shots(p, (X + 2, 36, deck + 2.5), 1); C = Build(); a, b = p, np.array([X + 1.2, 37.4, deck + 3]); [C.box(*(a + (b - a) * u - np.array([0, 0, 2.0 * u * (1 - u)])), .10, .34, .06, .5, 0) for u in np.linspace(0, 1, 90)]; obj(C.mesh('chain', [frost.iron_mat()])); tower('cannon', -.42, 25, 1.15, .8)
        o = obj(model('orc-21', tint=1), (X + 6.5, 36, deck - 3), 1, 2.7); o.rotation_euler = (1.0, .6, 1.2); o = obj(model('orc-22', tint=1), (X - 6, 40, deck - 7), 1, 2.7); o.rotation_euler = (-1.4, .3, 2)
    if which == 'warlord':
        x, y = at(-.12, 46); obj(model('boss-1', glow=3.0, jaw=.10), (x, y, z(x, y) - .3), .16, 17); march(['orc', 'goblin', 'skeleton'], 130, 15, 160, 8.5, skip=lambda a, b: np.hypot(a - x, b - y) < 6); lamp((x + 3, y + 9, 9), (1, .4, .12), 9000, 2)
        t = tower('arc', .36, 40, 1.4); lightning([tuple(tip(t, 'arc')), (x + 3.0, y - 3.5, 7.4)], .09, 22, 9, 6); lamp((x + 4, y - 6, 8), (.5, .55, 1), 1600, .8); tower('cannon', -.43, 40, 1.4, .7); tower('meteor', .27, 78, 1.4, 2.3); burst(.13, 54, 4.6, 5)
        for f, y, u, R in ((-.36, 90, .30, 1.8), (.03, 120, .36, 2.0), (.30, 105, .27, 1.7), (-.20, 160, .33, 2.2)): X, Y = at(f, y); Z = u * y; frost.fireball((X, Y, Z), R, 1.8, int(y)); B = Build(); B.prism(0, 0, 0, R * .55, .02, R * 9, 9, 0); q = frost.ghost(obj(B.mesh('tail', [frost.streak_mat('tail', (1, .34, .06, 1), 1.6 / R, 1, .5, R * .5)]), (X, Y, Z))); q.rotation_euler = frost.aim((0, 0, 0), (.42, .15, 1)); lamp((X, Y, Z), (1, .45, .14), 3000, 1)
        standards([(-.31, 24, 1.0), (.21, 32, 1.0), (-.24, 64, 1.2)]); torches([(-.42, 19), (.29, 20)])
    return s


if __name__ == '__main__':
    p, l, W, H, n, *t = sys.argv[1:]; make(l, int(W), int(H)); f = f'{p}-{l}.exr'
    render_tiles(f, int(n), t[0], int(t[1]), int(t[2]), MIST) if t else render(f, int(n), mist=MIST)
