"""The title picture. Blender part: geometry, light, one file per depth layer and tile. The painter (paint_title.py) adds air."""
from lib import *
import fortress, frost
WARM, RIM = (1, .36, .1), (1, .5, .22)
Q = float(os.environ.get('Q', 1)) # how finely the ground is cut: 0.3 for studies


def river(P, n=400):
    """a smooth line through the points"""
    P = np.asarray(P, float); d = np.r_[0, np.cumsum(np.hypot(*np.diff(P[:, :2], axis=0).T))]; t = np.linspace(0, d[-1], n); m = np.gradient(P, d, axis=0); i = np.clip(np.searchsorted(d, t) - 1, 0, len(P) - 2)
    h = (d[i + 1] - d[i])[:, None]; u = ((t - d[i])[:, None]) / h; return (2 * u**3 - 3 * u**2 + 1) * P[i] + (u**3 - 2 * u**2 + u) * h * m[i] + (-2 * u**3 + 3 * u**2) * P[i + 1] + (u**3 - u**2) * h * m[i + 1]


def off_line(x, y, L):
    o = np.full(np.shape(x), 1e9); 
    for p in L[::4]: o = np.minimum(o, np.hypot(x - p[0], y - p[1]))
    return o


def torch(coll_mats=[], lit=True):
    if not coll_mats: coll_mats += [Nodes('wood').bsdf((.02, .013, .008)), emit_mat('flame', (1, .36, .07), 16)]
    B = Build(); B.prism(0, 0, 0, .025, .035, 1.0, 5, 0)
    if lit: B.prism(0, 0, .96, .05, .12, .16, 6, 1); B.prism(0, 0, 1.12, .12, .1, .16, 6, 1); B.prism(.02, 0, 1.28, .1, .005, .34, 6, 1)
    else: B.prism(0, 0, .94, .045, .075, .20, 9, 0) # a bound head; the flame is an object of its own
    return B.mesh('torch', coll_mats)


def flame(seed, coll=[], wind=0.0):
    """one licking flame, a metre high: hot and thin at the wick, tongues torn off by the wind, no hard edge"""
    if not coll:
        N = Nodes('lick'); P = N.n('TexCoord', out=3); z = N.n('SeparateXYZ', {0: P}, out=2); f = N.n('LayerWeight', {'Blend': .35}, out=1); n = N.noise(N.n('VectorMath', {0: P, 1: (5, 5, 1.6)}, operation='MULTIPLY'), 1.6, 5, .6)
        body = N.mul(N.ramp(f, .95, .35), N.ramp(N.add(n, N.mul(z, -.42)), .10, .34)); c = N.mix(N.ramp(z, .05, .8), (1, .55, .17), (1, .16, .02))
        N.t.links.new(N.n('MixShader', {0: body, 1: N.n('BsdfTransparent'), 2: N.n('Emission', {'Color': c, 'Strength': N.ramp(z, 0, .9, 9, 3.2)})}), N.out.inputs[0]); N.m.cycles.emission_sampling = 'NONE'; coll.append(N.m)
    def f(u, v): a = u * 2 * math.pi; w = .17 * np.sin(np.clip(v * 1.05, 0, 1) * math.pi) ** .6 * (1 - v * .72); w = w * (.65 + .7 * noise(np.cos(a) * 1.3 + seed * 5, np.sin(a) * 1.3, v * 3.4, seed)); return np.cos(a) * w + .16 * v**1.6 * np.sin(v * 4 + seed), np.sin(a) * w + .08 * np.sin(v * 7 + seed) * v, v * 1.0
    def blown(u, v): a = u * 2 * math.pi; w = .15 * (v + .03) ** .4 * (1 - v) ** .85 * (.7 + .6 * noise(np.cos(a) * 1.2 + seed * 5, np.sin(a) * 1.2, v * 3, seed)); return np.cos(a) * w + wind * (.55 * v ** 1.5 + .10 * v * np.sin(v * 9 + seed)), np.sin(a) * w + .07 * np.sin(v * 8 + seed) * v, v
    def tongue(u, v): a = u * 2 * math.pi; w = .30 * (v + .015) ** .5 * (1 - v) ** 1.25 * (.38 + 1.15 * noise(np.cos(a) * 1.5 + seed * 5, np.sin(a) * 1.5, v * 4.2, seed)); return np.cos(a) * w + (.07 * np.sin(v * 9 + seed * 1.7) + .30 * v * np.sin(seed * 2.3 + 1)) * v, np.sin(a) * w + .06 * np.sin(v * 9 + seed * 2) * v, v * 1.12
    return grid(48, 60, tongue if wind < 0 else blown if wind else f, 'lick', coll)


def banner(seed, w=1.5, h=3.6, color=(.12, .012, .008)):
    """a torn cloth on a pole with a crossbar, moved by the wind"""
    r = np.random.default_rng(seed); g = grid(18, 40, lambda u, v: ((u - .5) * w * (1 - .1 * v), .22 * np.sin(v * 6 + u * 3 + seed) * v + .12 * np.sin(u * 9 + v * 3), 6.0 - v * h * (1 - .32 * noise(u * 7 + seed, 0) - .2 * (np.abs(u * 4 % 1 - .5) * 2))))
    N = Nodes('cloth'); P = N.n('TexCoord', out=3); m = N.bsdf(N.mix(N.ramp(N.noise(P, 3, 8, .65), .35, .7), color, tuple(c * .25 for c in color)), .95, bump=N.noise(P, 40, 3), bump_k=.3, dist=.02); g.materials.append(m)
    B = Build(); B.prism(0, .05, 0, .05, .04, 6.3, 6); B.box(0, .05, 6.0, w * 1.15, .07, .07); B.prism(0, .05, 6.3, .09, .0, .5, 5); return g, B.mesh('pole', [Nodes('pole').bsdf((.03, .02, .012))])



def lightning(pts, w, k, seed=1, arms=5, ghostly=.0):
    """a stroke through the points: broken at every scale, thinner towards its end, side arms that die in the air, a glow round its core"""
    from mathutils import Vector
    r = np.random.default_rng(seed); core, halo = emit_mat('stroke', (.78, .80, 1), k), Nodes('halo'); f = halo.n('LayerWeight', {'Blend': .25}, out=1); halo.t.links.new(halo.n('MixShader', {0: halo.ramp(f, .9, .0, 0, .30), 1: halo.n('BsdfTransparent'), 2: halo.n('Emission', {'Color': (.30, .28, 1, 1), 'Strength': k * .22})}), halo.out.inputs[0]); halo.m.cycles.emission_sampling = 'NONE'
    def path(a, b, n, rough):
        """broken at every scale but always onwards: every point lies further along than the last, so it never crosses itself"""
        a, b = np.array(a, float), np.array(b, float); d = b - a; L = np.linalg.norm(d); x = np.cross(d, [.3, 1, .1]); x /= np.linalg.norm(x); y = np.cross(d / L, x); q = np.zeros((2, 2))
        for k in range(n): mid = (q[1:] + q[:-1]) / 2 + r.normal(0, rough * .52 ** k, (len(q) - 1, 2)); o = np.empty((len(q) * 2 - 1, 2)); o[::2], o[1::2] = q, mid; q = o
        return a + d * np.linspace(0, 1, len(q))[:, None] + L * (x * q[:, :1] + y * q[:, 1:])
    def tube(q, w0, w1, m):
        n = len(q); d = np.gradient(q, axis=0); d /= np.linalg.norm(d, axis=1)[:, None]; x = np.cross(d, [0.3, 1, .1]); x /= np.linalg.norm(x, axis=1)[:, None]; y = np.cross(d, x); s = np.linspace(w0, w1, n)[:, None]; v = np.concatenate([q + (x * math.cos(a) + y * math.sin(a)) * s for a in np.arange(6) / 6 * 6.2832]); o = obj(mesh('stroke', v, [(a * n + i, a * n + i + 1, (a + 1) % 6 * n + i + 1, (a + 1) % 6 * n + i) for a in range(6) for i in range(n - 1)], [m], smooth=True)); frost.ghost(o)
    for s, (a, b) in enumerate(zip(pts, pts[1:])):
        q = path(a, b, 6, .085); D = np.subtract(b, a); L = float(np.linalg.norm(D)); k = .55 ** s; tube(q, w * k, w * .7 * k, core); tube(q, w * 4.5 * k, w * 3 * k, halo.m); side = np.cross(D / L, [0, 1, 0]); side /= np.linalg.norm(side)
        for i in range(arms if s == 0 else 1): t = .16 + .6 * (i + r.uniform(.2, .8)) / max(1, arms); p = q[int(t * len(q))]; g = path(p, p + (D / L * r.uniform(.8, 1.2) + side * (-1) ** i * r.uniform(.45, .8)) * L * r.uniform(.09, .20), 4, .07); tube(g, w * .34 * k, w * .05, core); tube(g, w * 1.3 * k, w * .2, halo.m) # short, thin, away from the stroke


def blast(at, s):
    """a shell bursting in the crowd: a torn ball of fire, earth thrown up, light on everything round it"""
    r = np.random.default_rng(int(s * 10)); N = Nodes('fireball'); P = N.n('TexCoord', out=3); n = N.noise(P, 1.6, 6, .6); k = N.ramp(n, .40, .66); N.t.links.new(N.n('Emission', {'Color': N.mix(k, (1, .10, .01), (1, .55, .16)), 'Strength': N.math('MULTIPLY_ADD', k, 34, .6)}), N.out.inputs[0]); N.m.cycles.emission_sampling = 'NONE'
    def ball(u, v): a, b = u * 2 * math.pi, (v - .12) * math.pi / 1.7; X, Y, Z = np.cos(a) * np.cos(b), np.sin(a) * np.cos(b), np.sin(b); R = .55 + .75 * ridged(X * 1.7 + s, Y * 1.7, Z * 1.7, 5, 4); return X * R, Y * R, Z * R * 1.35
    o = obj(grid(160, 90, ball, 'fireball', [N.m]), at, 0, s * .55); o.visible_diffuse = o.visible_shadow = False; lamp((at[0], at[1] - s * .5, at[2] + s), (1, .42, .12), 900 * s * s, 1)
    dirt = Nodes('dirt').bsdf((.02, .015, .012))
    for i in range(90): a, e, d = r.uniform(0, 6.28), r.uniform(.3, 1.45), s * r.uniform(.6, 1.9); B = Build(); B.box(0, 0, 0, 1, .6, .7); obj(B.mesh('clod', [dirt]), (at[0] + math.cos(a) * math.cos(e) * d, at[1] + math.sin(a) * math.cos(e) * d, at[2] + math.sin(e) * d), a, r.uniform(.1, .5) * s / 9)


def litter(h, r):
    """what an army leaves behind it: stones, broken shields and shafts, trampled grass"""
    V = math.tan(math.radians(21)); spots = lambda n, a, b: ((f * 2 * y * V, y, float(h(np.array(f * 2 * y * V), np.array(y)))) for f, y in ((r.uniform(-.5, .5), a * (b / a) ** r.random()) for _ in range(n)))
    rock = rock_mat('pebble', (.050, .046, .042), .9, bump=.8); S = [grid(26, 16, lambda u, v, i=i: (lambda a, b: (lambda k: (np.cos(a) * np.cos(b) * k, np.sin(a) * np.cos(b) * k * .8, np.sin(b) * k * .62))(.62 + .7 * fbm(np.cos(a) * np.cos(b) * 1.4 + i * 3, np.sin(a) * np.cos(b) * 1.4, np.sin(b) * 1.4, 5, i)))(u * 6.2832, (v - .5) * 3.1416), 'stone', [rock]) for i in range(7)]
    for i, p in enumerate(spots(1300, 12, 105)): obj(S[i % 7], (p[0], p[1], p[2] + .01), r.uniform(0, 6), .05 + (.34 + .010 * p[1]) * r.random() ** 4)
    for i in range(26): y = 34 * (100 / 34) ** r.random(); f = r.uniform(-.48, -.12); x = f * 2 * y * V; o = obj(S[i % 7], (x, y, float(h(np.array(x), np.array(y))) - .1), r.uniform(0, 6)); o.scale = r.uniform(.5, 1.7) * r.uniform(.7, 1.2, 3) # boulders in the slope
    N = Nodes('blade'); g = N.n('ObjectInfo', out=None).outputs['Random']; N.bsdf(N.mix(g, (.020, .022, .010), (.085, .066, .030)), .9); T = []
    for i in range(6):
        v, f = [], []; q = np.random.default_rng(60 + i)
        for b in range(46):
            a, l, w = q.uniform(0, 6.28), q.uniform(.12, .42), .006; x, y = q.normal(0, .09, 2); lean = q.uniform(.15, .9); d = np.array([math.cos(a), math.sin(a)]); s = np.array([-d[1], d[0]]) * w; n = len(v)
            for k in range(4): u = k / 3; c = np.array([x, y]) + d * l * lean * u ** 1.8; z = l * u * (1 - .45 * lean * u); e = s * (1 - u * .95); v += [(c[0] - e[0], c[1] - e[1], z), (c[0] + e[0], c[1] + e[1], z)]
            f += [(n + k * 2, n + k * 2 + 1, n + k * 2 + 3, n + k * 2 + 2) for k in range(3)]
        T.append(mesh('tuft', v, f, [N.m]))
    for i, p in enumerate(spots(4200, 12, 95)):
        if float(fbm(np.array(p[0] * .5), np.array(p[1] * .5), 0, 4, 71)) > .50: obj(T[i % 6], (p[0], p[1], p[2] - .02), r.uniform(0, 6), r.uniform(.7, 1.6) * (1 + p[1] / 60))
    M = Nodes('planks'); P = M.n('TexCoord', out=3); w = M.noise(M.n('VectorMath', {0: P, 1: (9, 1.2, 1)}, operation='MULTIPLY'), 2, 6, .65); M.bsdf(M.mix(w, (.014, .009, .006), (.085, .05, .028)), .85, bump=w, bump_k=.8, dist=.02); I = Nodes('rim'); I.bsdf((.10, .095, .09), .42, .9, bump=I.noise(I.n('TexCoord', out=3), 9, 6), bump_k=.5, dist=.01)
    for i, (fx, y) in enumerate(((-.34, 11.5), (-.20, 14), (-.43, 17), (-.10, 12), (.06, 16), (-.28, 21), (.18, 25), (.33, 19), (-.36, 27), (-.26, 38), (-.40, 44), (-.31, 52), (-.22, 47), (-.44, 60), (-.17, 34), (-.36, 36), (-.28, 64))):
        B = Build(); gone = r.uniform(0, 6.28)
        for k in range(9): x = (k - 4) * .125; L = math.sqrt(max(.02, .33 - x * x)) * 2; cut = r.uniform(.25, .9) if k > 5 else 1; B.box(x, (cut - 1) * L * .5, 0, .118, L * cut, .035, r.normal(0, .02), 0)
        for k in range(26): a = k / 26 * 6.283; (0 if abs(a - gone) < .9 else B.box(math.cos(a) * .58, math.sin(a) * .58, -.012, .045, .15, .062, a, 1))
        B.prism(0, 0, .03, .15, .05, .10, 10, 1); x = fx * 2 * y * V; obj(B.mesh('shield', [M.m, I.m]), (x, y, float(h(np.array(x), np.array(y))) + .07), r.uniform(0, 6), 1.0, tilt=(r.uniform(-.5, .5), r.uniform(-.4, .4)))
    for i, p in enumerate(spots(110, 14, 85)): B = Build(); B.prism(0, 0, 0, .022, .018, r.uniform(.8, 2.1), 6, 0); B.prism(0, 0, -.25, .0, .06, .26, 4, 1); up = i % 3 == 0; obj(B.mesh('shaft', [M.m, I.m]), (p[0], p[1], p[2] + .06), r.uniform(0, 6), 1, tilt=(r.uniform(.2, .6) if up else 1.5, r.normal(0, .1)))


# every layer stands alone: it is filled in behind the nearer ones, so the page can shift them against each other
LAYERS = ('lord', 'keep', 'field', 'near')


def px(p, W, H):
    """where a point lies on the picture: the camera of make(), and the render's own as proof"""
    from bpy_extras.object_utils import world_to_camera_view as see
    from mathutils import Vector
    bpy.context.view_layer.update(); u, v, _ = see(bpy.context.scene, bpy.context.scene.camera, Vector(p)); return u * W, (1 - v) * H


def make(layer, W, H, comp='A'):
    s = reset(); near = layer == 'near'; s.render.use_motion_blur = near; s.render.motion_blur_shutter = .9; s.frame_set(1); r = np.random.default_rng(7); only = lambda *l: layer in l
    s.world.node_tree.nodes['Background'].inputs[0].default_value = (.09, .125, .15, 1); s.world.node_tree.nodes['Background'].inputs[1].default_value = {'lord': .55, 'near': 1.15}.get(layer, .8)
    camera((0, 0, 0), (0, 100, 0), 42, W, H, shift=(0, .16 * H / W)) # a level lens moved up: the horizon lies a third up and towers stay upright
    if near: c = s.camera.data; c.dof.use_dof = True; c.dof.focus_distance = 30; c.dof.aperture_fstop = 1.6 # splinters close to the eye are out of focus, the ranks are not
    sun((-.13, 1, .115), RIM, 2.0 if layer == 'near' else 6.5, 3.0 if layer == 'near' else 1.2); sun((-1, -.45, .7), (.40, .64, .78), {'lord': 3.4, 'near': 1.1}.get(layer, 2.2), 12)
    if layer in ('near', 'lord'): sun((-.35, -1, .55), (.62, .80, .92), 1.25 if layer == 'near' else 1.1, 60) # the open sky behind us: a wide soft light on what faces the camera
    KX, KY, KZ, KS = 100, 520, -8, .74 # the Foundry
    LX, LY = 62, 1100
    path = river([(-30, 1300, -44), (0, 1000, -42), (30, 800, -40), (-40, 640, -39), (-88, 510, -38), (-74, 410, -36), (6, 335, -34), (78, 330, -33), (110, 385, -30), (104, 440, -20)])

    def h(x, y):
        f = -37 + 7 * fbm(x * .02, y * .02, 0, 5, 3) + 9 * ridged(x * .008, y * .008, 1, 5, 5) * ss(8, 60, off_line(x, y, path))
        # the crag under the fortress
        p = off_line(x, y, path); f = f + (np.interp(y, path[::-1, 1], path[::-1, 2]) - f) * ss(34, 12, p) * .85
        d = np.hypot((x - KX) / 1.12, y - KY - 4) + 16 * (ridged(x * .021, y * .021, 2, 6, 9) - .4) + 9 * (ridged(x * .07, y * .07, 4, 6, 2) - .4) + 2.5 * (fbm(x * .4, y * .4, 4, 4, 2) - .5); f = np.maximum(f, f + (KZ - 10 - f) * ss(104, 80, d) + 0); f = f + 7 * (ridged(x * .05, y * .05, 9, 6, 14) - .4) * ss(112, 96, d) * ss(58, 70, d); f = f + (KZ - .5 - f) * ss(70, 60, d)
        # dark slopes: a high one on the left, where the menu stands, a lower one on the right
        n = ridged(x * .006, y * .006, 7, 7, 21); L = ss(-.06, -.40, x / y + .10 * (n - .5)) * ss(180, 420, y); f = f + L * (52 + 95 * n) * np.clip(y / 520, .5, 2.0)
        R = ss(.24, .46, x / y + .07 * (n - .5)) * ss(150, 420, y); f = f + R * (38 + 66 * n) * np.clip(y / 520, .5, 1.8)
        return f
    rock = rock_mat('rock', (.030, .030, .032), 22, bump=1.1)
    gu = lambda n: max(60, int(n * Q))
    if only('lord'):
        o = obj(model('boss-2', glow=2.4, jaw=.12), (LX, LY, -205), .10, 480)
        far = lambda u, v: ((u - .5) * 2 * .62 * (1500 + 2600 * v), 1500 + 2600 * v, 0)
        def fx(u, v): x, y, _ = far(u, v); n = ridged(x * .0011 + 3, y * .0011, 0, 8, 31); return x, y, -80 + 560 * n ** 1.25 * ss(.02, .30, np.abs(u - .60) + .12 * n) * ss(0, .3, v)
        obj(grid(gu(1100), gu(420), fx, 'far', [rock_mat('farrock', (.09, .09, .1), 160, snow=.5)]))
    if only('keep', 'field'):
        y0, y1 = (395, 1500) if layer == 'keep' else (150, 400)
        obj(grid(gu(1500), gu(1100 if layer == 'keep' else 800), lambda u, v: (lambda y: ((u - .5) * 2 * .60 * y, y, h((u - .5) * 2 * .60 * y, y)))(y0 * (y1 / y0) ** v), 'land', [rock]))
    if only('keep'):
        obj(fortress.foundry(), (KX, KY, KZ), .10, KS)
        lamp((KX - 2, KY - 26, KZ + 27), (1, .34, .08), 110000, 3); lamp((KX - 3, KY - 46, KZ + 14), (1, .34, .08), 40000, 3)
        for x, y, t, yaw, sc in ((38, 470, 'cannon', .3, 2.2), (164, 470, 'arc', 0, 2.6)): obj(model('tower-' + t, tint=.5, glow=1.2 if t == 'arc' else 9), (x, y, float(h(np.array(x), np.array(y))) - 1), yaw, sc)
    if only('keep', 'near'):
        tip = np.array(max((v.co for v in model('tower-arc', tint=.5, glow=9).vertices), key=lambda c: c.z)); tip = np.array([164, 470, float(h(np.array(164), np.array(470))) - 1]) + tip * 2.6 # the stroke leaves the very top of the lightning tower
        prey = np.array([36.6, 120, -7.9]); top = prey + (-.1, -1.0, 3.9) # he stands behind the ranks: they hide his feet
        if near: # paint_title.py draws the stroke itself: its shape on the picture counts, not in space
            obj(model('orc-19', tint=.75, sat=.65, glow=3, dirt=.8), tuple(prey), 2.5, 4.3); print('stroke from', px(tip, W, H), 'to', px(top, W, H), flush=True)
            lamp(tuple(top + (-.8, -1.6, .7)), (.50, .54, 1), 420, .4); lamp(tuple(top + (.9, 1.0, .5)), (.50, .54, 1), 500, .4)
        else: lamp((146, 440, float(h(np.array(146.), np.array(440.))) + 12), (.50, .54, 1), 6500, 1) # its light on the slope
    if only('keep'):
        blast((-20, 610, -38), 15); blast((-86, 486, -37), 8)
    if only('field'):
        X, Y = 61, 232; z = -17
        def pil(u, v): a = u * 2 * math.pi; q = ss(0, .1, 1 - v); R = (9 + 13 * (1 - v)**1.4) * (.8 + .5 * ridged(np.cos(a) * 1.4 + 3, np.sin(a) * 1.4, v * 1.5, 6, 4)) * np.minimum(1, (1 - v) * 14); return X + np.cos(a) * R, Y + np.sin(a) * R, z - 34 + 34 * np.minimum(1, v * 1.08)
        obj(grid(gu(700), gu(400), pil, 'spur', [rock]))
        obj(model('tower-meteor', tint=.9, sat=.8, glow=6), (X, Y, z), -.5, 2.0); lamp((X - 5, Y - 6, z + 18), (1, .5, .18), 5000, 1)
        E = np.array((9.0, 300, -4.5)); frost.fireball(tuple(E), 15, 1.1, 2); frost.fireball((-7, 303, -11), 9, .9, 5); frost.fireball((23, 298, -10), 8, .9, 7); lamp((E[0], E[1] - 9, E[2] + 4), (1, .42, .11), 90000, 4) # a fire orb bursts in the crowd
        for q, (n, dx, dz, s, turn) in enumerate((('orc-21', -15, 19, 9.0, .9), ('goblin-13', -2, 28, 7.0, -1.4), ('orc-22', 12, 22, 9.0, 2.2), ('goblin-14', 24, 13, 7.0, .4), ('skeleton-4', -24, 8, 8.0, 1.7))): o = obj(model(n, tint=.10, sat=.4, glow=0), (E[0] + dx, E[1] - 11, E[2] + dz), 0, s); o.rotation_euler = (turn * .5, turn, turn * 1.3) # a few it throws, dark before the fire
        lamp((E[0], E[1] + 1, E[2] + 10), (1, .45, .12), 26000, 3)
        dirt = Nodes('dirt').bsdf((.02, .015, .012))
        clod = [grid(12, 8, lambda u, v, k=k: (lambda x, y, z: (lambda R: (x * R * 1.5, y * R, z * R * .8))(.55 + 1.0 * noise(x * 1.6 + k * 4, y * 1.6, z * 1.6, 3)))(np.cos(u * 6.2832) * np.sin(v * 3.1416), np.sin(u * 6.2832) * np.sin(v * 3.1416), np.cos(v * 3.1416)), 'clod', [dirt]) for k in range(5)]
        for q in range(46): a, e_, d = r.uniform(0, 6.28), r.uniform(.2, 1.45), r.uniform(9, 26); s_ = r.uniform(.12, .5); obj(clod[q % 5], tuple(E + np.array([math.cos(a) * math.cos(e_), -.6, math.sin(e_)]) * d), a, s_, tilt=(r.uniform(0, 3), r.uniform(0, 3)))
    if only('keep', 'field'): # firs, many of them dead, on every slope that holds them
        n = int(5200 * max(Q, .3)); a, b = (400, 1100) if layer == 'keep' else (185, 398); y = a * (b / a) ** r.random(n); x = (r.random(n) * 2 - 1) * .58 * y; z = h(x, y); d = 2.0; sl = np.hypot(h(x + d, y) - z, h(x, y + d) - z) / d
        ok = (off_line(x, y, path) > 26) & (sl < 1.15) & (fbm(x * .012, y * .012, 0, 4, 15) > .44 + .16 * ss(20, 90, z)) & (np.hypot(x - KX, y - KY) > 92) & (np.hypot(x - 61, y - 232) > 30)
        for q in np.where(ok)[0]: dead = r.random() < .3; obj(pine(int(r.integers(6)), dead), (x[q], y[q], z[q] - .3), r.uniform(0, 6.28), r.uniform(7, 15) * (.8 if dead else 1))
    if only('keep', 'field'): # the horde: a river of torches
        n = int(9500); k = r.random(n) ** .9; i = (k * (len(path) - 1)).astype(int); w = r.normal(0, 1, n) * (9 + 10 * np.sin(k * 9) ** 2); t = np.gradient(path, axis=0)[i]; t /= np.hypot(t[:, 0], t[:, 1])[:, None]
        x, y = path[i, 0] - t[:, 1] * w, path[i, 1] + t[:, 0] * w; keep = (y > 395) if layer == 'keep' else (y <= 402); x, y, t = x[keep], y[keep], t[keep]; z = h(x, y); fl = []
        kinds = ['goblin'] * 8 + ['orc'] * 7 + ['skeleton'] * 4 + ['ogre', 'juggernaut']; tall = {'goblin': 1.5, 'orc': 2.2, 'skeleton': 2.1, 'ogre': 4.2, 'juggernaut': 4.4}; poses = {'goblin': 5, 'orc': 6, 'skeleton': 4, 'ogre': 3, 'juggernaut': 2}; tm = torch()
        for a in range(len(x)):
            q = kinds[r.integers(len(kinds))]; yaw = math.atan2(t[a, 1], t[a, 0]) + math.pi / 2 + r.normal(0, .25); obj(model(f'{q}-{r.integers(poses[q])}', tint=.8, glow=2), (x[a], y[a], z[a] - .05), yaw, tall[q] * r.uniform(.92, 1.1))
            if r.random() < .22: o = obj(tm, (x[a] + .5, y[a], z[a] + tall[q] * .62), 0, 1.5, tilt=(r.normal(0, .15), r.normal(0, .15))); o.visible_diffuse = o.visible_glossy = False; fl.append((x[a], y[a], z[a] + 3))
        for p in fl[::max(1, len(fl) // 110)]: lamp(p, (1, .4, .1), 900, .4)
        ban = [banner(b, color=c) for b, c in ((1, (.11, .012, .008)), (2, (.09, .01, .01)), (3, (.03, .028, .03)))]
        for a in range(0, len(x), 70): [obj(g, (x[a], y[a], z[a] - .2), r.normal(0, .5), 1.5, tilt=(r.normal(0, .06), r.normal(0, .06))) for g in ban[(a // 70) % 3]]
    if only('near'): # the last ranks, right in front of us, against the light
        def nh(x, y): return -3.75 - .032 * (y - 15) + .55 * (fbm(x * .3, y * .3, 0, 6, 8) - .5) + .7 * ss(3.2, 9, x) - 1.5 * ss(-.10, -.34, x / y) * ss(10, 20, y) + 2.2 * (fbm(x * .045 + 4, y * .045, 0, 4, 12) - .5) * ss(18, 60, y) + trod(x, y)
        def trod(x, y): # thousands of feet: pits with a raised rim, ruts, clods
            o = .16 * (fbm(x * 1.7, y * 1.7, 0, 6, 21, .6) - .5) + .10 * ridged(x * .9, y * .5, 0, 5, 22)
            for k, (sx, sy, q) in enumerate(((1.5, 1.1, 0), (1.9, 1.4, .4), (2.6, 1.9, .7))): a, b = np.floor(x * sx + q), np.floor(y * sy + q * 2); ox, oy = noise(a * 7.3, b * 3.1, 0, 30 + k), noise(a * 5.1, b * 9.7, 0, 40 + k); d = np.hypot((x * sx + q - a - .3 - .4 * ox) * 1.5, y * sy + q * 2 - b - .3 - .4 * oy); o = o + (-.11 * ss(.30, .16, d) + .05 * ss(.24, .34, d) * ss(.52, .36, d)) / (1 + .4 * k)
            return o * ss(130, 50, y)
        N = Nodes('mud'); P = N.n('NewGeometry', out=0); wet = N.noise(P, .55, 5); fine = N.noise(P, 5, 9, .66); g1 = N.n('SeparateColor', {0: N.image('Ground103_n.png', False, N.scale(P, .4), True)}, out=2)
        V0 = math.tan(math.radians(21)); dist_ = N.n('VectorMath', {0: P, 1: ((.575 * 2 - 1) * 33 * V0, 33, -4.4)}, out=1, operation='DISTANCE'); rime = N.ramp(N.add(dist_, N.mul(N.noise(P, .9, 8, .7), 7.5)), 9.6, 6.2)
        mud = N.bsdf(N.mix(rime, N.mix(fine, (.022, .017, .013), (.085, .064, .046)), (.52, .68, .80)), N.ramp(wet, .42, .56, .46, .95), bump=N.mul(N.add(N.mul(fine, .8), g1), N.ramp(wet, .40, .54, .08, 1.0)), bump_k=1, dist=.22, spec=.5)
        obj(grid(gu(1500), gu(900), lambda u, v: (lambda y: ((u - .5) * 2 * .56 * y, y, nh((u - .5) * 2 * .56 * y, y)))(9 * (110 / 9) ** v), 'near', [mud]))
        put = lambda n, f, y, yaw, tall, bare=False: (lambda x: setattr(obj(model(n, bare=bare, dirt=0 if n[0] == 's' else .8 if n[:2] != 'og' else .5, tint=.95 if n[:2] == 'og' else 1.22, sat=.75 if n[:2] == 'og' else .72), (x, y, float(nh(np.array(x), np.array(y))) - .05), math.pi + yaw, tall), 'pass_index', {'o': 1, 'g': 1, 's': 2}[n[0]] if n[:2] != 'og' else 3))((f * 2 - 1) * y * V)
        IF, IY = .575, 33; I = ((IF * 2 - 1) * IY * V0, IY); I = (*I, float(nh(np.array(I[0]), np.array(I[1])))) # where the ray strikes
        litter(nh, r)
        foot = (31.0, 120, -7.6); c = frost.frost_tower(foot, (I[0], I[1], I[2] + .5), 1.12); hit = np.array([I[0], I[1], I[2] + .55]); frost.ray(c, hit, .40, .27)
        u0, v0 = px(c, W, H); u1, v1 = px((foot[0], foot[1], foot[2] + frost.LENS * 1.12), W, H); assert math.hypot(u0 - u1, v0 - v1) * 1920 / W < 3, 'the ray does not begin in the sphere'; print('sphere and ray at', round(u0 * 1920 / W), round(v0 * 1920 / W), 'strikes at', [round(q * 1920 / W) for q in px(hit, W, H)], flush=True)
        def spur(u, v): a = u * 2 * math.pi; R = (3.6 + 15 * (1 - v) ** 1.3) * (.75 + .6 * ridged(np.cos(a) * 1.4 + 3, np.sin(a) * 1.4, v * 1.5, 7, 4)) * np.minimum(1, (1 - v) * 16); return foot[0] + np.cos(a) * R, foot[1] + np.sin(a) * R, foot[2] - 22 + 22.4 * np.minimum(1, v * 1.06) + .5 * fbm(np.cos(a) * 6, np.sin(a) * 6, v * 9, 5, 2)
        obj(grid(gu(700), gu(400), spur, 'spur', [rock_mat('crag', (.060, .058, .058), 7, snow=.34)]))
        for q, (n, dx, dy, yaw, tall) in enumerate((('orc-17', -.1, -3.3, 2.75, 3.35), ('goblin-11', -2.7, -1.6, 2.2, 2.0), ('orc-15', 3.5, .6, 1.9, 2.8))): x, y = I[0] + dx, I[1] + dy; frost.freeze(n, (x, y, float(nh(np.array(x), np.array(y))) - .05), math.pi + yaw, tall, q)
        frost.spears(I, nh, r, 34, .95); frost.splinters((I[0], I[1] + .2, I[2] + 1.1), r, None); [frost.cold_cloud(tuple(c + (hit - c) * q + np.array([0, 0, -.5 - .3 * k])), 1.3 + .5 * k, .22, 1.0) for k, q in enumerate((.55, .70, .82, .92))]; frost.cold_cloud((I[0], I[1], I[2] + .8), 4.6, .55); lamp((I[0], I[1] - .8, I[2] + 1.8), frost.ICE, 170, .4); lamp((I[0] - .6, I[1] + 2.6, I[2] + 2.6), frost.ICE, 420, .6)
        V = math.tan(math.radians(21)); at = lambda f, y: ((f * 2 - 1) * y * V, y, float(nh(np.array((f * 2 - 1) * y * V), np.array(y))))
        for q in (('ogre-0', .395, 27, -1.15, 5.2), ('skeleton-1', .855, 14.5, .1, 2.6), ('goblin-2', .775, 13.2, .5, 1.85), ('goblin-0', .455, 15, -.2, 1.8), # the ranks; then those who turn: one roars with his axe up, one shrinks from the cold, one runs, one looks round
                  ('orc-17', .725, 18.5, 2.75, 2.85, True), ('orc-19', .655, 24, -2.35, 2.75, True), ('orc-4', .815, 21.5, 1.45, 2.8), ('goblin-12', .50, 16, 2.6, 1.85), ('orc-9', .955, 14.0, 2.15, 2.75, True), ('orc-1', .895, 20.5, -.9, 2.8), ('skeleton-3', .335, 21, .3, 2.6)): put(*q)
        kinds = ('orc-0', 'orc-2', 'orc-3', 'goblin-0', 'goblin-1', 'goblin-3', 'skeleton-0', 'skeleton-2', 'orc-15', 'orc-4')
        for i in range(40):
            n = kinds[r.integers(10)]; y, f = r.uniform(25, 72), r.uniform(.40, 1.0)
            if (y < 47 and abs(f - IF) < .115) or (y < IY and abs(f - .60) < .15): continue
            put(n, f, y, r.normal(0, .35) + (1.4 if i % 5 == 0 else 0), {'o': 2.7, 'g': 1.75, 's': 2.45}[n[0]] * r.uniform(.94, 1.08), i % 3 == 0)
        for i, (f, y, k) in enumerate(((.345, 30, .95), (1.0, 40, 1.15), (.445, 58, 1.1))): p = at(f, y); [obj(g, (p[0], p[1], p[2] - .3), .35 - .3 * i, k, tilt=(.05, .09 - .06 * i)) for g in banner(5 + i)]
        for f, y in ((.495, 18.5), (.775, 23), (.965, 17), (.645, 44), (.80, 40), (.955, 52)):
            x, y, z = at(f, y); B = Build(); B.prism(0, 0, -2.0, .035, .045, 3.15, 7); B.prism(0, 0, 1.1, .06, .13, .2, 8); obj(B.mesh('stick', [Nodes('stick').bsdf((.02, .013, .008))]), (x, y, z + 2.0), 0, 1.1)
            for q in range(3): o = obj(flame(q + int(f * 90)), (x + .03 * (q - 1), y, z + 3.35), q * 2.1, .95 - .22 * q); o.visible_diffuse = o.visible_shadow = False
            lamp((x, y - .2, z + 3.7), (1, .42, .13), 120, .30)
    return s


MIST = {'lord': (900, 4300), 'keep': (380, 1500), 'field': (140, 460), 'near': (7, 160)}
if __name__ == '__main__': # title.py <out-prefix> <layer> <W> <H> <samples> [tiles nx ny]
    p, l, W, H, n, *t = sys.argv[1:]; make(l, int(W), int(H)); f = f'{p}-{l}.exr'
    render_tiles(f, int(n), t[0], int(t[1]), int(t[2]), MIST[l]) if t else render(f, int(n), mist=MIST[l])
