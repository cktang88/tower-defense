"""The campaign map: the whole land from the sky at first light. paint_map.py lays mist, smoke and tone over it."""
from lib import *
from land import *
import fortress
Q = float(os.environ.get('Q', 1))


def house(seed, B=None):
    """a timbered house with a steep thatched roof, one unit long"""
    r = np.random.default_rng(seed); B = Build(); L, W, H, R = r.uniform(.8, 1.2), .55, .34, r.uniform(.42, .56); B.box(0, 0, -.2, L, W, H + .2); e = .09
    B.put([(-L / 2 - e, -W / 2 - e, H - .05), (L / 2 + e, -W / 2 - e, H - .05), (L / 2 + e, 0, H + R), (-L / 2 - e, 0, H + R), (-L / 2 - e, W / 2 + e, H - .05), (L / 2 + e, W / 2 + e, H - .05)], [(0, 1, 2, 3), (3, 2, 5, 4)], 1); B.put([(-L / 2, -W / 2, H), (-L / 2, W / 2, H), (-L / 2, 0, H + R - .04), (L / 2, -W / 2, H), (L / 2, W / 2, H), (L / 2, 0, H + R - .04)], [(1, 0, 2), (3, 4, 5)], 0)
    B.box(L * .28, .06, H, .12, .12, R + .16, 0, 2)
    for x in (-.28, 0, .28): B.box(x * L, -W / 2 - .008, .10, .09, .02, .13, 0, 3)
    for x in (-.5, -.17, .17, .5): B.box(x * L, -W / 2 - .01, -.1, .035, .03, H + .1, 0, 4)
    return B.mesh('house', HOUSE())


_h = []
def HOUSE():
    if not _h:
        N = Nodes('thatch'); P = N.n('TexCoord', out=3); st = N.noise(N.n('VectorMath', {0: P, 1: (22, 3, 3)}, operation='MULTIPLY'), 2, 5); _h.extend([Nodes('plaster').bsdf((.30, .24, .17)), N.bsdf(N.mix(st, (.045, .030, .018), (.17, .115, .06)), .95, bump=st, bump_k=.8, dist=.03), Nodes('chim').bsdf((.10, .09, .08)), emit_mat('lit', (1, .50, .16), 14), Nodes('beam').bsdf((.05, .03, .018))])
    return _h


def ground_mat():
    N = Nodes('land'); P = N.n('NewGeometry', out=None).outputs['Position']; m1 = N.n('SeparateXYZ', {0: N.attr('m1')}, out=None).outputs; m2 = N.n('SeparateXYZ', {0: N.attr('m2')}, out=None).outputs; snow_, ash_, road_ = m1; rock_, wet_, field_ = m2
    img = lambda f, k, box=False: N.image(f, True, N.scale(P, k), box); gray = lambda c: N.n('RGBToBW', {0: c}); warp = N.noise(P, .8, 6); n1, n2, n3 = N.noise(P, .22, 7), N.noise(P, 1.6, 7, .62), N.noise(P, 9.0, 7, .66)
    grass = N.mix(N.ramp(n1, .38, .62), (.030, .040, .011), (.078, .072, .022)); grass = N.mix(N.ramp(n2, .45, .7), grass, (.022, .030, .010)); grass = N.mix(.55, grass, N.mix(1.0, img('Grass004_c.png', .5), (.42, .42, .22), 'MULTIPLY')); grass = N.mix(N.mul(N.ramp(n3, .5, .75), .6), grass, (.13, .115, .05))
    rk = gray(img('Rock023_c.png', .16, True)); rk2 = gray(img('Rock023_c.png', .7, True)); rl = N.mul(N.ramp(rk, .02, .35, .35, 1.5), N.ramp(rk2, .03, .35, .5, 1.35)); rock = N.mix(1.0, N.mix(ash_, (.125, .112, .098), (.12, .082, .056)), N.n('CombineColor', {0: rl, 1: rl, 2: rl}), 'MULTIPLY')
    dirt = N.mix(n3, (.15, .112, .070), (.36, .275, .175)); burnt = N.mix(n2, (.040, .032, .026), (.135, .095, .064)); rowsx = N.n('TexWave', {'Vector': N.n('Mapping', {'Vector': P, 'Rotation': (0, 0, .5)}), 'Scale': 1.5, 'Distortion': .6}, out=1); field = N.mix(rowsx, (.085, .07, .02), (.21, .16, .055))
    c = N.mix(field_, grass, field); c = N.mix(ash_, c, burnt); k = lambda a, w=.5: N.ramp(N.add(a, N.mul(N.math('SUBTRACT', n3, .5), w)), .38, .62); c = N.mix(k(rock_), c, rock); snowc = N.mix(n2, (.66, .72, .82), (.82, .85, .89)); c = N.mix(k(snow_, .22), c, snowc); c = N.mix(k(road_, .7), c, dirt)
    crack = N.n('TexVoronoi', {'Vector': N.n('VectorMath', {0: P, 1: N.n('CombineXYZ', {0: warp, 1: n1, 2: 0.0})}, operation='ADD'), 'Scale': .30}, out=0, feature='DISTANCE_TO_EDGE'); hot = N.mul(N.mul(N.ramp(crack, .022, .0), N.ramp(ash_, .6, .95)), N.mul(N.ramp(N.noise(P, .10, 5), .52, .66), N.math('SUBTRACT', 1.0, k(road_, .7)))); crust = N.mul(N.ramp(crack, .10, .02), N.ramp(N.noise(P, .10, 5), .46, .60))
    c = N.mix(N.mul(crust, ash_), c, (.012, .009, .008)); rough = N.mix(k(snow_, .22), (.92, .92, .92), (.42, .42, .42)); h = N.mul(N.add(N.add(N.mul(n2, .5), N.mul(n3, .35)), N.mul(N.mul(rk, 1.6), rock_)), N.math('SUBTRACT', 1.0, N.mul(k(snow_, .22), .8)))
    return N.bsdf(c, N.n('RGBToBW', {0: rough}), bump=h, bump_k=.8, dist=.16, emit=(1, .23, .04), emit_k=N.mul(hot, 9.0), spec=.3)


def make(W, H):
    s = reset(); r = np.random.default_rng(5); camera((0, -62, 74), (0, 5, -1), 2 * math.degrees(math.atan(math.tan(math.radians(21)) * W / H)), W, H, near=1, far=400)
    s.world.node_tree.nodes['Background'].inputs[0].default_value = (.24, .34, .47, 1); s.world.node_tree.nodes['Background'].inputs[1].default_value = .55; sun((-.80, .40, .42), (1, .70, .42), 6.5, .8)
    z = lambda x, y: float(height(np.array(x, float), np.array(y, float))[0])
    # ground, cut finer towards the viewer
    nx, ny = int(1900 * Q), int(1500 * Q); u, v = np.meshgrid(np.linspace(-1, 1, nx), np.linspace(0, 1, ny)); y = -46 + 150 * v ** 1.25; x = u * (52 + (y + 46) * .62); h, d, g = height(x, y); sn, a = snow(x, y), ash(x, y)
    def soft(q, n): # a broad brush, some units wide
        for ax in (0, 1):
            for _ in range(2): p = np.cumsum(np.concatenate([np.repeat(np.take(q, [0], ax), n + 1, ax), q, np.repeat(np.take(q, [-1], ax), n, ax)], ax), ax); L = q.shape[ax]; q = (np.take(p, np.arange(2 * n + 1, 2 * n + 1 + L), ax) - np.take(p, np.arange(L), ax)) / (2 * n + 1)
        return q
    calm = ss(.25, .8, sn) * ss(1.5, 5, d) * .55; h = h + (soft(h, max(2, int(11 * Q))) - h) * calm # winter lies thick: large quiet faces, no crumbs
    gy, gx = np.gradient(h); sl = np.hypot(gx / np.gradient(x, axis=1), gy / np.gradient(y, axis=0))
    rut = .5 + .5 * np.cos(np.clip(d / .30, 0, 1) * 2 * np.pi); road = ss(1.12, .62, d + .7 * (fbm(x * .9, y * .9, 0, 5, 40) - .5)) * (.80 + .2 * rut); places = np.minimum.reduce([np.hypot(x - p, y - q) for p, q in STOPS.values()]); road = np.maximum(road, ss(2.7, 1.2, places + 1.8 * (fbm(x * .6, y * .6, 0, 5, 41) - .5)) * .9)
    cell = noise(np.floor((x * .88 + y * .48) / 2.6) * 7.1, np.floor((y * .88 - x * .48) / 1.7) * 3.3, 0, 60); farm = sum(ss(12, 7, np.hypot(x - p, y - q)) for p, q in ((-46, -18), (29, 3), (-24, -16))) * (cell > .45) * ss(1.2, 1.8, d) * ss(.35, .15, sl)
    rock = np.clip(ss(.55, 1.05, sl) + ss(8, 15, h) * .5 + ss(8.0, 5.5, g), 0, 1); m1 = np.stack([sn * np.maximum(ss(2.6, 1.6, soft(sl, max(2, int(9 * Q)))), ss(9, 16, h) * .97), a, road], -1); m2 = np.stack([rock * (1 - .95 * ss(.5, .9, m1[..., 0])), ss(3, 1, g), np.clip(farm, 0, 1)], -1)
    i = np.arange(nx * ny).reshape(ny, nx); f = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4); obj(mesh('land', np.stack([x, y, h], -1).reshape(-1, 3), f, [ground_mat()], smooth=True, attrs={'m1': m1.reshape(-1, 3), 'm2': m2.reshape(-1, 3)}))
    # the river at the bottom of the gorge: sky in it, white where it breaks
    N = Nodes('river'); P = N.n('NewGeometry', out=0); flow = N.n('VectorMath', {0: P, 1: (1.8, .55, 1)}, operation='MULTIPLY'); n, foam = N.noise(flow, 1.5, 8, .6), N.noise(flow, 2.2, 9, .7); near = N.attr('bank', 'Fac'); k = N.ramp(N.add(foam, N.mul(near, .26)), .60, .74); m = N.bsdf(N.mix(k, (.010, .050, .062), (.75, .80, .82)), N.mul(N.add(k, .12), .6), bump=n, bump_k=.5, dist=.12, spec=.8)
    yy = np.linspace(-46, 104, 500); ww = np.linspace(-1, 1, 24); Y, U = np.meshgrid(yy, ww, indexing='ij'); X = rift(Y) + U * 8; hh = height(X, Y)[0]; obj(mesh('river', np.stack([X, Y, np.full(X.shape, -5.7)], -1).reshape(-1, 3), (lambda i: np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4))(np.arange(X.size).reshape(X.shape)), [m], smooth=True, attrs={'bank': np.clip(ss(-7.4, -5.6, hh), 0, 1).ravel()}))
    # woods
    n = int(60000 * min(1, Q * 1.6)); X, Y = r.uniform(-80, 76, n), r.uniform(-42, 62, n); h, d, g = height(X, Y); e = .4; sl = np.hypot(height(X + e, Y)[0] - h, height(X, Y + e)[0] - h) / e; pl = np.minimum.reduce([np.hypot(X - a, Y - b) for a, b in STOPS.values()]); wood = fbm(X * .10 + 5, Y * .10, 0, 5, 70); A, S = ash(X, Y), snow(X, Y)
    ok = (d > 1.5) & (pl > 3.4) & (g > 8.0) & (sl < 1.25) & (h > -.4) & (h < 15) & (wood > .47 + .1 * (r.random(n) - .5) + .10 * A)
    for q in np.where(ok)[0]:
        if (A[q] > .5 and q % 5) or (S[q] > .3 and (wood[q] < .60 or Y[q] > 38)): continue # on snow only a few closed woods
        dead = A[q] > .4 or r.random() < .04; obj(pine(int(r.integers(4)), dead, (.014, .024, .010), .85 if S[q] > .45 else 0.0, 13), (X[q], Y[q], h[q] - .04), r.uniform(0, 6.28), r.uniform(.85, 1.7) * (.8 if dead else 1))
    for q in range(int(500)): # boulders fallen from the slopes
        a, b = r.uniform(-70, 70), r.uniform(-38, 40); H_, D, G = height(np.array(a), np.array(b)); 
        if D < 1.5 or G < 8 or float(snow(np.array(a), np.array(b))) > .2: continue
        obj(ROCKS()[q % 3], (a, b, float(H_)), r.uniform(0, 6), r.uniform(.12, .55) * (1.6 if q % 9 == 0 else 1), tilt=(r.uniform(0, 1), r.uniform(0, 1)))
    def put(name, at, dx, dy, tall, yaw=0.0): m = model(name if name[:3] == 'lm-' else 'kit-' + name, tint=1.0, sat=.55, grain=2.0); hgt = max(v.co.z for v in m.vertices) or 1; x, y = at[0] + dx, at[1] + dy; low = min(v.co.z for v in m.vertices) if name == 'lm-colossus' else 0; return obj(m, (x, y, z(x, y) - .05 - low * tall / hgt * .9), yaw, tall / hgt) # the king is measured from his middle
    def village(at, n, seed, ring=(1.6, 3.6)):
        q = np.random.default_rng(seed); done = []
        for _ in range(n * 9):
            a, l = q.uniform(0, 6.28), q.uniform(*ring); x, y = at[0] + math.cos(a) * l * 1.25, at[1] + 1.5 + math.sin(a) * l
            if len(done) >= n or any(math.hypot(x - p, y - w) < 1.15 for p, w in done) or off(np.array(x), np.array(y)) < .9: continue
            done.append((x, y)); obj(house(int(q.integers(9)) + seed), (x, y, z(x, y)), q.uniform(-.7, .7), q.uniform(.85, 1.15)); 
        lamp((at[0], at[1] + .6, z(*at) + 1.2), (1, .48, .16), 60, .2)
    S_ = STOPS
    stone, roof = masonry_mat('mstone', (.16, .15, .14), .10, .2, .1), masonry_mat('mroof', (.055, .062, .075), .05, .2, .1); mats = [stone, roof, Nodes('i').bsdf((.04, .04, .04), .5, .7), emit_mat('f', (1, .3, .05), 30), emit_mat('w', (1, .45, .12), 16)]
    def fort(at, dx, dy, plan, k, wins=mats): # small keeps out of the title's masonry
        B = Build(); q = np.random.default_rng(9); [fortress.tower(B, a, b, 0, c, e_, f_, 8, 3, q) for a, b, c, e_, f_ in plan[0]]; [fortress.wall(B, *w, 0, 11, 3, .3, 5) for w in plan[1]]; x, y = at[0] + dx, at[1] + dy; obj(B.mesh('fort', wins), (x, y, z(x, y)), 0, k); lamp((x, y - 1.6, z(x, y) + .9), (1, .45, .14), 40, .2)
    # every place is known by one thing that stands behind its pin: a mill, a tomb, a gate, a mine, a war camp, a smelter, a shrine, three towers, the bridge
    village(S_['light'], 11, 1); put('lm-colossus', S_['light'], -3.8, 6.0, 8.0, .4); village(S_['lean'], 7, 20); put('lm-mill', S_['lean'], .6, 5.2, 8.2, -.3); lamp((S_['lean'][0] - 2, S_['lean'][1] + 1.6, z(*S_['lean']) + 1.2), (1, .42, .12), 90, .2)
    village(S_['hand'], 4, 40); put('mine', S_['hand'], -1.2, 4.8, 5.6, .3); put('scaffolding', S_['hand'], 3.0, 3.4, 2.4); village(S_['winter'], 5, 60); put('h_shrine', S_['winter'], .4, 4.6, 6.6); fort(S_['wings'], -.4, 4.0, ([(0, 0, 5, 26, 0), (-9, 5, 3.4, 14, 0)], [(-9, 5, 0, 0), (0, 0, 9, 4)]), .115); [put('h_post_skull', S_['wings'], a, b, 1.7) for a, b in ((-3.6, 2.2), (2.6, 2.6), (3.9, .8))]
    from title import banner, flame
    put('lm-skeleton', S_['tide'], -1.0, 5.4, 4.4, .12); put('lm-tree', S_['drop'], -3.4, 4.6, 8.6)
    for i in range(11): a, l = 2.2 + i * .42, 3.1 + .5 * (i % 2); X_, Y_ = S_['tide'][0] + math.cos(a) * l * 1.2, S_['tide'][1] + 2.6 + math.sin(a) * l * .8; [obj(q, (X_, Y_, z(X_, Y_) - .05), r.normal(0, .3), .30 if i % 3 else .46) for q in banner(70 + i, color=(.30, .022, .014))]
    for a, b, c in ((-1.6, 2.4, .7), (1.8, 3.0, .9), (.2, 4.2, 1.1)): x, y = S_['tide'][0] + a, S_['tide'][1] + b; [setattr(obj(flame(int(b * 9) + q), (x, y, z(x, y)), q * 2, c * (1 - .2 * q)), 'visible_shadow', False) for q in range(3)]; lamp((x, y, z(x, y) + .9), (1, .42, .12), 40, .15)
    gate = ([(-13, 0, 4, 24, 13), (13, 0, 4, 24, 13), (-30, 3, 3.4, 18, 0), (30, 3, 3.4, 18, 0)], [(-30, 3, -13, 0), (-9, 0, 9, 0), (13, 0, 30, 3)]); watch = ([(0, 0, 5, 34, 16), (11, 7, 3.4, 20, 0), (-10, 8, 3.4, 18, 10)], [(-10, 8, 0, 0), (0, 0, 11, 7)])
    fort(S_['shelf'], 0, 3.6, gate, .125); fort(S_['fronts'], .3, 3.8, watch, .115)
    x, y = S_['siege'][0], S_['siege'][1] + 6.6; obj(fortress.foundry((.03, .034, .042), (.105, .10, .098), 14, 34), (x, y, z(x, y) + 1.2), 0, .078); [lamp((x + a, y - b, z(x, y) + c), (1, .38, .1), w, .2) for a, b, c, w in ((0, 2.6, 4.2, 55), (0, 5.4, 2.4, 25), (-4, 4, 2, 10), (4, 4, 2, 10))]
    x, y = S_['warlord'][0] + .5, S_['warlord'][1] + 5.0; obj(fortress.foundry((.02, .012, .012), (.045, .034, .032), 20, 50), (x, y, z(x, y) + .8), -.2, .062); lamp((x - .5, y - 3.2, z(x, y) + 3), (1, .32, .07), 80, .3)
    # the bridge: planks on ropes over the gorge, carrying the road
    k = int(np.argmin(np.abs(ROAD[:, 0] - rift(ROAD[:, 1])) + (ROAD[:, 0] < 40) * 99)); mid, tan = ROAD[k], ROAD[min(k + 12, len(ROAD) - 1)] - ROAD[k - 12]; ym, Yb = 0.0, 0.0
    wood = Nodes('plank'); P = wood.n('TexCoord', out=3); wm = wood.bsdf(wood.mix(wood.noise(P, 3, 6), (.05, .033, .02), (.17, .12, .075)), .9); B = Build()
    for i in range(56): t = i / 55 * 2 - 1; B.box(ym + t * 7.5, Yb + .12 * math.sin(t * 2), .55 - .45 * (1 - t * t), .22, 1.15, .07, r.normal(0, .04))
    for sy in (-.62, .62):
        for i in range(24): t0, t1 = i / 12 - 1, (i + 1) / 12 - 1; q0, q1 = (np.array([ym + t * 7.5, Yb + sy, 1.35 - .55 * (1 - t * t)]) for t in (t0, t1)); B.box(*((q0 + q1) / 2 - (0, 0, .03)), .64, .05, .05); B.box(*(q0 - (0, 0, .8)), .035, .035, .8)
        for sx in (-7.5, 7.5): B.box(ym + sx, Yb + sy, -.4, .22, .22, 2.4)
    obj(B.mesh('bridge', [wm]), (mid[0], mid[1], .15), math.atan2(tan[1], tan[0])); return s


_r = []
def ROCKS():
    if not _r:
        m = rock_mat('boulder', (.075, .068, .06), 1.4)
        for k in range(3):
            def f(u, v, k=k): a, b = u * 2 * math.pi, (v - .5) * math.pi; X, Y, Z = np.cos(a) * np.cos(b), np.sin(a) * np.cos(b), np.sin(b); R = .7 + .6 * ridged(X + k * 3, Y, Z, 4, 5); return X * R, Y * R * .8, Z * R * .7
            _r.append(grid(40, 26, f, 'boulder', [m]))
    return _r


if __name__ == '__main__': # map.py <out-prefix> map <W> <H> <samples> [tile nx ny]
    p, l, W, H, n, *t = sys.argv[1:]; make(int(W), int(H)); out = f'{p}-{l}.exr'
    render_tiles(out, int(n), t[0], int(t[1]), int(t[2]), (30, 230)) if t else render(out, int(n), mist=(30, 230))
