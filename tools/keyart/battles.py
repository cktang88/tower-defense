"""The ten battles of the road, one picture each for their loading screens: battles.py <out-prefix> <level> <W> <H> <samples> [tiles nx ny]
One valley, seen from the road: the Foundry far off, the horde on it, the towers of that level at work. Every level has its own hour,
its own foes and one thing that happens. The middle stays quiet, for the forge's wheel turns there while the game loads."""
from title import *
import props
from paint_battles import EYE, RISE as RISES
HFOV, MIST = 46, (4, 900)
# sun: where it stands (x, y, z), colour, strength; sky: colour and strength of the light from above; land: grass or snow, how wet
SPEC = {
    'light': dict(sun=((.55, 1, .16), (1, .66, .36), 9), sky=((.30, .38, .46), .75), seed=3, snow=0),
    'wings': dict(sun=((-.5, 1, .30), (.62, .74, .86), 3), sky=((.17, .23, .30), .85), keep=None, seed=5, snow=0),
    'shelf': dict(sun=((-.6, 1, .10), (1, .44, .20), 6), sky=((.20, .26, .34), .70), seed=8, snow=0),
    'hand': dict(sun=((.7, .9, .35), (.60, .76, .86), 2.4), sky=((.14, .21, .27), .75), keep=None, seed=11, snow=0),
    'tide': dict(sun=((-.35, 1, .22), (1, .74, .44), 8), sky=((.30, .36, .40), .80), keep=None, seed=14, snow=0),
    'lean': dict(sun=((.45, 1, .12), (1, .58, .26), 8), sky=((.36, .33, .30), .70), keep=None, seed=17, snow=0),
    'winter': dict(sun=((-.5, 1, .18), (1, .80, .62), 5), sky=((.36, .46, .58), .95), seed=20, snow=1),
    'fronts': dict(sun=((-.8, .6, .7), (.44, .62, .84), 1.6), sky=((.10, .16, .23), .85), keep=None, seed=23, snow=0),
    'drop': dict(sun=((.35, 1, .20), (1, .70, .42), 8), sky=((.28, .36, .42), .75), seed=26, snow=0),
    'warlord': dict(sun=((.05, 1, .10), (1, .42, .16), 9), sky=((.18, .22, .28), .75), seed=29, snow=0),
}
TALL = {'orc': 2.7, 'goblin': 1.75, 'skeleton': 2.45, 'imp': 1.9, 'ogre': 5.0, 'juggernaut': 5.2, 'boss': 12, 'shaman': 2.4, 'wraith': 2.6}
WALK = {'goblin': [f'goblin-{i}' for i in (0, 1, 2, 3, 4)], 'orc': [f'orc-{i}' for i in (0, 1, 2, 3, 4, 15)], 'skeleton': [f'skeleton-{i}' for i in range(4)], 'ogre': ['ogre-0', 'ogre-1', 'ogre-2'], 'juggernaut': ['juggernaut-0', 'juggernaut-1'], 'imp': ['imp-0', 'imp-1']}


def make(which, W, H):
    S = SPEC[which]; s = reset(); r = np.random.default_rng(S['seed']); bg = s.world.node_tree.nodes['Background'].inputs; bg[0].default_value = (*S['sky'][0], 1); bg[1].default_value = S['sky'][1]; V = math.tan(math.radians(HFOV / 2))
    camera((0, 0, 0), (0, 100, 0), HFOV, W, H, shift=(0, RISES.get(which, .05) * H / W)); sun(*S['sun'], 1.5); sun((-.3, -1, .6), tuple(np.array(S['sky'][0]) / max(S['sky'][0])), 1.1, 60)
    snow = S['snow']; drop = which == 'drop'; FX, FY, FZ, FS = S.get('keep', 128) or 128, 560, 10, .74; keep = S.get('keep', 1)
    road = river({'hand': [(-2, 4, 0), (3, 40, 0), (-16, 110, 0), (30, 260, 0), (FX, 470, 0)], 'fronts': [(0, 30, 0), (0, 58, 0), (7, 120, 0), (-6, 220, 0), (30, 420, 0)],
                  'drop': [(120, 70, 0), (40, 56, 0), (14, 47, 0), (-4, 46, 0), (-24, 47, 0), (-44, 66, 0), (-62, 120, 0), (-150, 260, 0)]}.get(which, [(1, 4, 0), (-3, 34, 0), (12, 90, 0), (10, 170, 0), (64, 300, 0), (FX, 470, 0)]))
    more = [river(p) for p in ([(0, 56, 0), (-26, 86, 0), (-62, 150, 0), (-112, 250, 0), (-150, 400, 0)], [(0, 56, 0), (30, 82, 0), (78, 140, 0), (128, 240, 0), (210, 400, 0)])] if which == 'fronts' else []
    rift = lambda y: -12 + .16 * y + 5 * np.sin(y * .045 - 1.6) # where the gorge of "The Drop" runs: away from us, under the bridge
    def h(x, y):
        o = off_line(x, y, road)
        for m in more: o = np.minimum(o, off_line(x, y, m))
        f = -EYE.get(which, 3.3) + 2.6 * (fbm(x * .035, y * .035, 0, 6, S['seed']) - .5) * ss(3, 14, o) + .34 * (fbm(x * .8, y * .8, 0, 5, 4) - .5) + (5 + 9 * ss(40, 160, y)) * ridged(x * .014, y * .014, 0, 7, S['seed'] + 5) * ss(10, 46, o) - .25 * ss(3.4, 1.8, o)
        d = np.hypot((x - FX) / 1.25, y - FY); f = f + (FZ - .4 - f) * ss(125 * FS, 80 * FS, d) * bool(keep); n = ridged(x * .006, y * .006, 3, 7, S['seed'] + 9)
        f = f + ss(.30, .62, np.abs(x / y + .04) + .16 * (n - .5)) * ss(70, 320, y) * (26 + 82 * n)
        if drop: w = np.abs(x - rift(y)) + 5 * (ridged(x * .07, y * .07, 0, 6, 3) - .5); f = f - (64 * ss(15, 11.5, w) + 26 * ss(12, 7, w)) * ss(330, 200, y)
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
    if keep: obj(fortress.foundry(win=10, fire=20), (FX, FY, FZ), .16, FS); lamp((FX - 4, FY - 28 * FS, FZ + 27 * FS), (1, .36, .09), 90000, 3)
    n = int(2600 * max(Q, .4)); y = 34 * (640 / 34) ** r.random(n); x = (r.random(n) * 2 - 1) * .62 * y; o = off_line(x, y, road)
    for q in more: o = np.minimum(o, off_line(x, y, q))
    ok = (o > 11 + y * .03) & (np.hypot(x - FX, y - FY) > 112 * FS) & (fbm(x * .02, y * .02, 0, 4, 15) > (.52 if which != 'lean' else .60)) & ((np.abs(x / y) > .16) | (y > 150)) & ~(drop & ((np.abs(x - rift(y)) < 20) | (y < 40))) & ~((which == 'fronts') & (y < 72)) & ~((which == 'lean') & (y < 60) & (x < 0))
    for q in np.where(ok)[0]: obj(pine(int(r.integers(6)) if y[q] > 75 else q % 3, r.random() < (.5 if which == 'lean' else .10), snow=.9 * snow, tiers=38 if y[q] > 75 else 30, full=1.3, fine=y[q] < 75), (x[q], y[q], z(x[q], y[q]) - .3), r.uniform(0, 6.28), r.uniform(6, 14))
    if not snow: litter(h, r)

    put = lambda name, x, y, yaw=0.0, k=1.0, dz=0.0, **kw: obj(model(name, kit=(5 if r.random() < .06 else int(r.integers(4))) if name[:3] == 'gob' else None, **{'tint': 1.2, 'sat': .74, 'dirt': 0 if name[:2] in ('sk', 'im', 'ju') else .7, **kw}), (x, y, z(x, y) - .05 + dz), yaw, TALL[name.split('-')[0]] * k * r.uniform(.95, 1.06))
    def march(kinds, n, y0, y1, wide=3.2, line=None, away=False, skip=lambda x, y: False):
        """a column on the road, coming at us (or walking away): dense, nobody in step"""
        line = road if line is None else line
        for i in range(n):
            y = y0 * (y1 / y0) ** r.random(); p = line[np.argmin(np.abs(line[:, 1] - y))]; x = p[0] + r.normal(0, wide * .55)
            if skip(x, y): continue
            k = kinds[int(r.integers(len(kinds)))]; t = line[min(len(line) - 1, np.argmin(np.abs(line[:, 1] - y)) + 6)] - p; put(WALK[k][int(r.integers(len(WALK[k])))], x, y, (math.pi if away else 0) - math.atan2(t[0], t[1]) * .8 + r.normal(0, .22))
    def clear(X, Y, w): # no fir between us and what we should see
        for q in [q for q in bpy.data.objects if q.name.startswith('pine')]:
            a, b, _ = q.location; size = 3.2 * q.scale[0] / 10
            if b < Y + 5 and abs(a / b - X / Y) < w / Y + size / b: bpy.data.objects.remove(q)
    def torchlit(x, y, seed): # a goblin's torch: a real flame on a stick, held up
        Z = z(x, y); obj(torch(lit=False), (x + .42, y - .25, Z + .55), 0, .62); setattr(obj(flame(seed, wind=-1), (x + .42, y - .25, Z + 1.34), seed, .55), 'visible_shadow', False); lamp((x + .42, y - .5, Z + 1.7), (1, .42, .13), 16, .1)
    def ice_at(p, k): # what the title's ray does: spears of clear ice, splinters flying off, cold rolling away
        frost.spears((p[0], p[1] + .3, p[2]), h, r, 60, .85 * k, .62 * k); frost.splinters((p[0], p[1] + .2, p[2] + 2.0 * k), r, None); lamp((p[0], p[1] - 1.2, p[2] + 2.4 * k), frost.ICE, 170 * k * k, .4); s.render.use_motion_blur = True; s.render.motion_blur_shutter = .9
    def tower(kind, f, y, k=1.0, yaw=0.0, dz=0.0, glow=6): X, Y = at(f, y); Z = z(X, Y) + dz; B = Build(); B.prism(0, 0, -5, 3.9 * k, 3.1 * k, 5.05, 9, 0, .2); clear(X, Y, 4.6 * k); obj(B.mesh('foot', [masonry_mat('foot', (.075, .072, .070), .8, .4)]), (X, Y, Z)); obj(model('tower-' + kind, glow=glow, sat=.8), (X, Y, Z), yaw, k); return np.array([X, Y, Z]), k
    def tip(t, kind): v = np.array(max((q.co for q in model('tower-' + kind, glow=6).vertices), key=lambda c: c.z)); return t[0] + v * t[1]
    def standards(spots): [[obj(g, (*at(f, y), z(*at(f, y)) - .2), .3 - .2 * i, k, tilt=(.04, .06 * (-1) ** i)) for g in banner(40 + i)] for i, (f, y, k) in enumerate(spots)]
    def torches(spots):
        for i, (f, y) in enumerate(spots): x, y = at(f, y); Z = z(x, y); obj(torch(lit=False), (x, y, Z), 0, 2.3); setattr(obj(flame(i * 3, wind=-1), (x, y, Z + 2.55), i * 2.0, 1.25), 'visible_shadow', False); lamp((x, y - .2, Z + 3.0), (1, .42, .13), 150, .2)
    def shots(a, b, n, color=(1, .62, .22), k=26): # tracer rounds, each a streak
        a, b = np.asarray(a, float), np.asarray(b, float); d = b - a; m = emit_mat('tracer', color, k)
        for i in range(n): u = (i + r.random() * .5) / n; p = a + d * u + r.normal(0, .10, 3); B = Build(); B.prism(0, 0, 0, .035, .012, 1.5, 6, 0); q = frost.ghost(obj(B.mesh('tracer', [m]), tuple(p))); q.rotation_euler = frost.aim(a, b)
    def burst(f, y, R, seed=1): x, y = at(f, y); Z = z(x, y); frost.fireball((x, y, Z + R * .55), R, 1.2, seed); lamp((x, y - R * .4, Z + R), (1, .42, .12), 700 * R * R, .5 * R); [obj(model(q, tint=.35, sat=.5, glow=0), (x + dx * R, y - .3 * R, Z + dz * R), 0, 2.4, tilt=(a, a * 1.4)) for q, dx, dz, a in (('orc-21', -.9, 1.5, 1.0), ('goblin-13', .3, 2.1, -1.5), ('skeleton-4', 1.1, 1.3, .8))]; return x, y

    def mark(kind, f, y, k=1.0, yaw=0.0, dz=0.0): x, y = at(f, y); clear(x, y, 7 * k); return obj(model('lm-' + kind, tint=.75, sat=.85, grain=2.2), (x, y, z(x, y) - .5 + dz), yaw, k)
    if which in ('light', 'winter', 'fronts', 'shelf'): f, y, k, yaw = {'light': (-.22, 170, 1.2, .45), 'winter': (-.33, 190, 1.3, .5), 'fronts': (.05, 330, 1.65, 0), 'shelf': (.13, 220, 1.35, -.3)}[which]; mark('colossus', f, y, k, yaw, 8 * k) # the stone king of the Three Roads
    if which == 'tide': mark('skeleton', -.10, 130, 2.3, .15, 2)
    if which == 'drop': x, y = at(-.33, 78); clear(x, y, 14); props.place(props.great_tree(), (x, y, z(x, y)), .5, 1.7)
    if which == 'warlord': mark('sword', .15, 170, 2.6, .15, 22)
    if which == 'light': # the first of them, and one gun
        march(['goblin'], 46, 17, 120, 3.4); [torchlit(*at(f, y), i) for i, (f, y) in enumerate(((-.27, 14), (-.12, 21), (.05, 25), (.17, 18), (-.21, 30), (-.02, 36), (.03, 48), (-.10, 60), (.01, 75)))]; put('goblin-3', *at(-.30, 13), .5); put('goblin-12', *at(.27, 15), -.4); put('goblin-2', *at(-.17, 19), .2)
        t = tower('bolt', .36, 34, 1.25, 2.2); shots(tip(t, 'bolt') + (-1.2, -1, -1.2), (*at(-.09, 40)[:2], z(*at(-.09, 40)) + 1), 9); lamp(tuple(tip(t, 'bolt') + (-1.6, -1.4, -1)), (1, .6, .25), 260, .2); standards([(-.40, 30, 1.0), (-.22, 62, 1.1)])
    if which == 'wings': # we stand under them
        t = tower('arc', .15, 66, 1.7); p = tip(t, 'arc'); near = [(-.35, 6.0, 1.55, .5, 2.6), (.40, 6.6, 1.95, -.55, 2.6), (-.06, 13, 4.3, .1, 2.4), (.20, 17, 4.6, -.25, 2.3), (-.24, 20, 3.4, .3, 2.3), (.02, 26, 5.2, -.1, 2.3), (.34, 25, 4.4, -.3, 2.3), (-.40, 29, 8.6, .4, 2.3), (.12, 33, 10.6, .1, 2.3)]
        hit = [(*at(.12, 50), 10.5), (*at(.02, 26), 5.2), (*at(-.24, 20), 3.4)]
        for i, (f, y, Z, yaw, k) in enumerate(near): o = obj(model(WALK['imp'][i % 2], tint=1.15, glow=5), (*at(f, y), Z), yaw, k); o.rotation_euler.x = r.uniform(.15, .75); o.rotation_euler.y = r.normal(0, .22)
        for i in range(60): f, y = r.uniform(-.5, .5), 34 * (170 / 34) ** r.random(); o = obj(model(WALK['imp'][i % 2], tint=1.15, glow=5), (*at(f, y), y * r.uniform(.05, .37)), r.normal(0, .5), 2.2); o.rotation_euler.x = .5 + r.normal(0, .2); o.rotation_euler.y = r.normal(0, .25)
        obj(model('imp-0', tint=.9, glow=6), hit[0], .2, 2.4); lightning([tuple(p), *[(a, b - .3, c + 1.1) for a, b, c in hit]], .05, 20, 9); [lamp((a, b - 1.6, c + .4), (.5, .55, 1), 260, .4) for a, b, c in hit]; lamp(tuple(p), (.5, .55, 1), 1200, .5); march(['goblin'], 16, 40, 120, 3.0); standards([(-.2, 46, 1.1)])
    if which == 'shelf':
        march(['skeleton'], 120, 25, 130, 3.6); X, Y = road[np.argmin(np.abs(road[:, 1] - 23))][:2]; B = Build(); w = Nodes('stake'); P = w.n('TexCoord', out=3); g = w.noise(w.n('VectorMath', {0: P, 1: (4, 4, .6)}, operation='MULTIPLY'), 2, 6, .65); w.bsdf(w.mix(g, (.018, .011, .007), (.105, .062, .034)), .85, bump=g, bump_k=.8, dist=.03)
        for i in range(26): u = (i / 25 - .5) * 11; e = Build(); e.prism(0, 0, 0, .13, .11, 2.6, 7, 0); e.prism(0, 0, 2.6, .11, .0, .5, 7, 0); q = obj(e.mesh('stake', [w.m]), (X + u, Y + r.normal(0, .25), z(X + u, Y) - .4), r.uniform(0, 6)); q.rotation_euler = (-.75 + r.normal(0, .12), r.normal(0, .14), 0)
        B.box(0, -.35, .55, 11.5, .26, .26, .02, 0); B.box(0, -.75, .15, 11.5, .26, .26, -.02, 0); obj(B.mesh('beams', [w.m]), (X, Y, z(X, Y))); tower('cannon', .38, 30, 1.35, 2.4); tower('cannon', -.42, 46, 1.35, .6); burst(-.13, 44, 4.2, 2); put('skeleton-4', X - 3.2, Y + 1.2, .2); put('skeleton-4', X + 2.6, Y + 1.4, -.2); torches([(-.27, 20), (.24, 19)])
    if which == 'hand':
        x, y = at(-.30, 46); props.place(props.mine(), (x, y, z(x, y) - .3), .5, 1.35); lamp((x + 1.0, y - .5, z(x, y) + 2.2), (1, .42, .13), 500, .5); torches([(-.19, 42), (-.40, 38)]); X, Y = at(.03, 66); clear(X, Y, 6); obj(props.pit_head(), (X, Y, z(X, Y) - .3), .35, 1.35); lamp((X - 1.5, Y - 4, z(X, Y) + 3), (1, .42, .13), 900, .6)
        u = np.linspace(0, 1, 60); a, b = np.array([x + 1.4, y - 5.0]), np.array(at(-.30, 13)); L = np.stack([a[0] + (b[0] - a[0]) * u - 1.6 * np.sin(u * math.pi), a[1] + (b[1] - a[1]) * u], 1); obj(props.rails(L, z)); q = L[46]; d = L[47] - L[45]; obj(props.cart(), (q[0], q[1], z(*q) + .16), math.atan2(-d[0], d[1]) + math.pi, 1.0); kinds = ['orc-0', 'orc-17', 'orc-19', 'goblin-12', 'orc-2']; spots = [at(-.21, 40), at(-.10, 19), at(.13, 17), at(.03, 34), at(-.12, 60)]
        for (x, y), q in zip(spots[1:], kinds[1:]): put(q, x, y, r.normal(0, .3))
        a = at(.40, 40); clear(*a, 4); I = (*spots[1], z(*spots[1]) + 1.4); c = frost.frost_tower((*a, z(*a) + .5), I, .72); I = np.array(I); d = (I - c) / np.linalg.norm(I - c); frost.ray(c + d * .7, I, .22, .38); frost.freeze('orc-17', (*spots[1], z(*spots[1])), .3, 2.8, 2); s.frame_set(1); ice_at((I[0], I[1], z(I[0], I[1])), .62)
        t = tower('arc', .27, 58, 1.35); lightning([tuple(tip(t, 'arc')), *[(X, Y - .8, z(X, Y) + 2.4) for X, Y in (spots[3], spots[1], spots[2])]], .06, 20, 4); [lamp((X, Y - 1.4, z(X, Y) + 2.8), (.5, .55, 1), 420, .4) for X, Y in spots[1:4]]
    if which == 'tide': # at a goblin's height, in the middle of them
        march(['goblin'], 700, 9, 210, 11, skip=lambda x, y: abs(x / y) < .06 and y < 11); march(['orc'], 12, 46, 160, 6)
        for f, y, q, yaw in ((-.36, 3.7, 0, .5), (.35, 4.0, 3, -.45), (-.17, 5.6, 2, .25), (.20, 6.0, 12, -.2), (-.45, 6.2, 1, .5), (.47, 6.6, 4, -.5), (.04, 8.2, 3, 0), (-.29, 8.0, 12, .2), (.31, 8.6, 2, -.3)): put(f'goblin-{q}', *at(f, y), yaw)
        [torchlit(*at(f, y), i) for i, (f, y) in enumerate(((-.33, 4.6), (.42, 5.2), (.12, 9), (-.10, 12), (.27, 13), (-.36, 13), (.02, 18), (-.21, 20), (.20, 24), (-.05, 30), (.33, 28), (.10, 40), (-.16, 44)))]
        for f, y, to in ((.40, 44, (.08, 40)), (-.41, 52, (-.12, 42)), (.25, 90, (.03, 70))): t = tower('bolt', f, y, 1.6, 2.4 if f > 0 else .7, 1.0); p = tip(t, 'bolt') + (0, -1, -1.2); [shots(p, (*at(to[0] + q, to[1]), z(*at(to[0] + q, to[1])) + .8), 8) for q in (-.07, 0, .07)]; lamp(tuple(p + (0, -1, 0)), (1, .6, .25), 320, .3)
        standards([(-.24, 17, .9), (.15, 27, 1.0), (-.10, 44, 1.1), (.29, 40, 1.1), (.03, 80, 1.3)])
    if which == 'lean': # one farm, one light in the door, and who has come for it
        x, y = at(-.27, 30); P, d = props.farmhouse(3); a = .42; props.place(P, (x, y, z(x, y) + .2), a, 1.15); D = np.array([x, y, z(x, y) + .2]) + 1.15 * np.array([d[0] * math.cos(a) - d[1] * math.sin(a), d[0] * math.sin(a) + d[1] * math.cos(a), 1.3]); out = np.array([math.sin(a), -math.cos(a), 0]); lamp(tuple(D + out * .9), (1, .46, .15), 650, .7); lamp(tuple(D + out * 3 + (0, 0, .8)), (1, .46, .15), 260, .8)
        q = D + out * 5.4 + (1.6, 0, 0); put('ogre-3', q[0], q[1], -2.35, 1.08); put('goblin-12', *at(.07, 17), .9); put('goblin-2', *at(-.33, 14.5), 2.6); put('orc-4', *at(.16, 24), .7); torchlit(*at(.10, 19), 3)
        march(['skeleton', 'skeleton', 'orc'], 26, 48, 170, 3.2); mark('mill', .09, 96, 1.6, -.35); t = tower('bolt', .38, 40, 1.35, 2.4); shots(tip(t, 'bolt') + (-1.2, -1, -1.2), tuple(q + (1.6, 0, 2.2)), 9); lamp(tuple(tip(t, 'bolt') + (-1.6, -1.4, -1)), (1, .6, .25), 260, .2)
        w = Nodes('rail'); g = w.noise(w.n('TexCoord', out=3), 5, 7, .7); w.bsdf(w.mix(g, (.02, .015, .010), (.12, .085, .055)), .9, bump=g, bump_k=1, dist=.03)
        for i in range(9): # what is left of the fence
            X, Y = at(-.47 + i * .045, 13.5 + i * .35 + r.normal(0, .15)); B = Build(); [B.box(e, 0, 0, .09, .09, 1.25 + r.normal(0, .1), r.normal(0, .1), 0) for e in (-.55, .55)]; [B.box(0, -.05, c, 1.3, .05, .11, r.normal(0, .02), 0) for c in (.45, .9)]
            if i != 5: o = obj(B.mesh('fence', [w.m]), (X, Y, z(X, Y) - .1), r.normal(.1, .12)); o.rotation_euler.x = r.normal(0, .12)
    if which == 'winter':
        X, Y = at(-.10, 30); I = np.array([X, Y, z(X, Y) + 2.6]); a = at(.38, 36); clear(*a, 4); c = frost.frost_tower((*a, z(*a) + .5), I, .78); d = (I - c) / np.linalg.norm(I - c); frost.ray(c + d * .8, I, .24, .44); frost.freeze('ogre-3', (X, Y, z(X, Y) - .1), .35, 5.4, 3); s.frame_set(1); ice_at((X, Y, z(X, Y)), .95)
        put('ogre-1', *at(-.33, 27), .45, 1.05); put('ogre-0', *at(.14, 44), -.2); put('ogre-2', *at(-.24, 58), .2); march(['ogre'], 7, 70, 170, 5); march(['goblin'], 22, 34, 120, 5); tower('cannon', -.43, 46, 1.35, .7)
    if which == 'fronts': # from the hill: three streams of torches run together
        for q, l in enumerate((road, *more)):
            march([('orc', 'goblin'), ('skeleton', 'goblin'), ('goblin', 'orc')][q], 210, 60, 330, 4.0, l)
            for i in range(34): y = 58 * (380 / 58) ** ((i + r.random()) / 34); p = l[np.argmin(np.abs(l[:, 1] - y))]; x = p[0] + r.normal(0, 3.2); Z = z(x, p[1]); obj(torch(lit=False), (x, p[1], Z), 0, 1.5); setattr(obj(flame(i % 7, wind=-1), (x, p[1], Z + 1.75), i * 2.0, 1.1 + p[1] * .004), 'visible_shadow', False); lamp((x, p[1] - .2, Z + 2.6), (1, .42, .13), 150 + p[1] * 1.5, .3)
        t = tower('prism', .30, 62, 1.9, glow=1.4); p = tip(t, 'prism'); e = tower('arc', -.32, 62, 1.8); X, Y = more[1][np.argmin(np.abs(more[1][:, 1] - 92))][:2]; lightning([tuple(tip(e, 'arc')), tuple(p), (X, Y, z(X, Y) + 2)], .045, 20, 5, 4); lamp(tuple(p + (0, -2, 0)), (.55, .5, 1), 2600, .6); lamp((X, Y - 2, z(X, Y) + 4), (.55, .55, 1), 2600, .6); tower('cannon', -.17, 92, 1.6, .8); burst(-.30, 104, 4.4, 3)
    if which == 'drop': # from the tower over the gorge: the harpoon drags them off the bridge
        c0 = float(rift(46.)); st = masonry_mat('bridge', (.105, .098, .090), .9, .3); deck = z(c0 + 19, 46) + .15; B = Build(); X0, X1 = c0 - 17.5, c0 + 17.5; n = 44
        for i in range(n): x = X0 + (X1 - X0) * (i + .5) / n; B.box(x, 46, deck - .9 + r.normal(0, .02), (X1 - X0) / n * .97, 6.4, .9, 0, 0); [B.box(x, 46 + q * 3.05, deck, .42, .42, .9 if i % 4 else 1.5, 0, 0) for q in (-1, 1) if not (q < 0 and .40 < i / n < .62) and r.random() > .08]
        for x in (c0 - 6.2, c0 + 6.2): B.prism(x, 46, deck - 70, 3.4, 1.9, 66, 8, 0, .39); B.prism(x, 46, deck - 4.2, 1.9, 2.5, 3.4, 8, 0, .39)
        for a_, w in ((c0 - 17.6, 9.6), (c0 - 4.6, 9.2), (c0 + 8.0, 9.6)):
            for i in range(19): a = (i + .5) / 19 * math.pi; B.box(a_ + w / 2 - math.cos(a) * w / 2, 46, deck - 5.4 + math.sin(a) * 4.4, w * .11, 5.8, .9, 0, 0)
        obj(B.mesh('bridge', [st])); on = lambda n_, x, y, yaw=0.0: obj(model(n_, tint=1.15, sat=.8), (x, y, deck - .05), yaw, TALL[n_.split('-')[0]])
        on('juggernaut-1', c0 - 13, 46.4, 1.35); on('juggernaut-0', c0 + 10, 46.6, 1.5); [on(WALK['orc'][i % 6], c0 + q, 46 + r.uniform(-1.6, 2.2), 1.5 + r.normal(0, .2)) for i, q in enumerate((-9.5, -8, -6.2, -4.8, 4.8, 6.4, 14, 15.5))]
        o = obj(model('juggernaut-0', tint=1.15, sat=.8), (c0 + .6, 41.8, deck - 2.4), .7, TALL['juggernaut']); o.rotation_euler = (.55, .75, .5); hook = np.array([c0 + 2.2, 40.6, deck + .6]) # over the edge
        for q, x, y, Z, e in (('orc-21', -2.6, 41, -5.6, (1.0, .6, 1.2)), ('orc-22', -11.0, 41, -4.2, (-1.4, .3, 2)), ('goblin-13', 1.4, 40, -7.6, (2.2, .5, .4)), ('orc-21', -.6, 41, -9.8, (.4, 2.1, 1)), ('goblin-14', -9.4, 40, -8.8, (1.6, 1.2, 0)), ('skeleton-4', -3.0, 40.4, -1.6, (.8, .5, 2)), ('orc-4', 9.6, 41.5, -5.0, (2.5, .4, 1))): o = obj(model(q, tint=1.2), (c0 + x, y, deck + Z), 0, TALL[q.split('-')[0]] * 1.05); o.rotation_euler = e
        for q in range(40): e = Build(); e.box(0, 0, 0, *r.uniform(.15, .6, 3)); o = obj(e.mesh('stone', [st]), (c0 + r.normal(-.5, 3), 41.5 + r.normal(0, 1.4), deck - 26 * r.random() ** 1.3)); o.rotation_euler = r.uniform(0, 3, 3)
        march(['juggernaut'], 5, 70, 170, 4); march(['orc'], 36, 62, 200, 4.5)
        x, y = at(.37, 17); Z = z(x, y); hm = model('tower-harpoon', glow=6, sat=.8); obj(hm, (x, y, Z), 2.6, 1.0); p = np.array(max((q.co for q in hm.vertices), key=lambda c: c.z)) + (x - .8, y + .6, Z - .9); C = Build(); [C.box(*(p + (hook - p) * u - np.array([0, 0, 2.6 * u * (1 - u)])), .10, .30, .06, .9 * (i % 2), 0) for i, u in enumerate(np.linspace(0, 1, 110))]; obj(C.mesh('chain', [frost.iron_mat()])); lamp(tuple(p + (0, 1, .5)), (1, .6, .25), 160, .3)
        tower('cannon', .36, 68, 1.3, 2.2)
    if which == 'warlord':
        x, y = at(-.12, 46); obj(model('boss-1', glow=3.0, jaw=.10), (x, y, z(x, y) - .3), .16, 17); march(['orc', 'goblin', 'skeleton'], 130, 15, 160, 8.5, skip=lambda a, b: np.hypot(a - x, b - y) < 6); lamp((x + 3, y + 9, 9), (1, .4, .12), 9000, 2)
        t = tower('arc', .36, 40, 1.4); lightning([tuple(tip(t, 'arc')), (x + 3.0, y - 3.5, 7.4)], .028, 18, 9, 4); lamp((x + 4.4, y - 4.6, 9.4), (.52, .58, 1), 4200, .5); tower('cannon', -.43, 40, 1.4, .7); tower('meteor', .27, 78, 1.4, 2.3); burst(.13, 54, 4.6, 5)
        for f, y, u, R in ((-.36, 90, .30, 1.8), (.03, 120, .36, 2.0), (.30, 105, .27, 1.7), (-.20, 160, .33, 2.2)): X, Y = at(f, y); Z = u * y; frost.fireball((X, Y, Z), R, 1.8, int(y)); B = Build(); B.prism(0, 0, 0, R * .55, .02, R * 9, 9, 0); q = frost.ghost(obj(B.mesh('tail', [frost.streak_mat('tail', (1, .34, .06, 1), 1.6 / R, 1, .5, R * .5)]), (X, Y, Z))); q.rotation_euler = frost.aim((0, 0, 0), (.42, .15, 1)); lamp((X, Y, Z), (1, .45, .14), 3000, 1)
        standards([(-.31, 24, 1.0), (.21, 32, 1.0), (-.24, 64, 1.2)]); torches([(-.42, 19), (.29, 20)])
    return s


if __name__ == '__main__':
    p, l, W, H, n, *t = sys.argv[1:]; make(l, int(W), int(H)); f = f'{p}-{l}.exr'
    render_tiles(f, int(n), t[0], int(t[1]), int(t[2]), MIST) if t else render(f, int(n), mist=MIST)
