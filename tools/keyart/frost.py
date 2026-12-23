"""The frost tower at work: a lantern of stone and iron round a sphere of ice, the ray that leaves it, and what the ray does to flesh and ground."""
from mathutils import Matrix, Vector
from lib import *
ICE, DEEP = (.42, .82, 1), (.10, .46, .95)


def aim(a, b): return Vector(np.asarray(b, float) - np.asarray(a, float)).to_track_quat('Z', 'Y').to_euler()
def ghost(o, light=False): o.visible_shadow = o.visible_diffuse = light; return o
def ice_mat(name='ice', deep=.6, rough=.16, glow=.0, color=(.46, .74, .90)):
    """cloudy ice: clear at its edges, white with trapped air inside, cracks"""
    N = Nodes(name); P = N.n('TexCoord', out=3); n = N.noise(P, 3.0, 8, .65); f = N.noise(P, 16, 6); cr = N.n('TexVoronoi', {'Vector': P, 'Scale': 2.6}, out=0, feature='DISTANCE_TO_EDGE'); k = N.ramp(n, .40, .62)
    return N.bsdf(N.mix(N.mul(k, .75), color, (.74, .88, .96)), N.ramp(f, .3, .7, rough * .5, rough * 2.2), bump=N.add(N.add(n, N.mul(f, .3)), N.ramp(cr, 0, .05)), bump_k=.55, dist=.05, spec=.6, emit=ICE, emit_k=glow, **{'Transmission Weight': N.math('MULTIPLY', N.math('SUBTRACT', 1.0, N.mul(k, .7)), deep), 'IOR': 1.31, 'Subsurface Weight': .25, 'Subsurface Radius': (.10, .22, .34), 'Subsurface Scale': .5})
def casing_mat():
    """clear ice with a white skin only where the frost took hold: whoever is inside stays visible"""
    N = Nodes('casing'); P = N.n('TexCoord', out=3); n = N.noise(P, 5, 8, .66); b = N.n('Bump', {'Height': N.add(n, N.mul(N.noise(P, 22, 5), .3)), 'Strength': .7, 'Distance': .03}); f = N.n('Fresnel', {'IOR': 1.45, 'Normal': b}); clear = N.n('MixShader', {0: N.math('MINIMUM', N.mul(f, 1.7), .85), 1: N.n('BsdfTransparent', {'Color': (.62, .86, .97, 1)}), 2: N.n('BsdfGlossy', {'Roughness': .10, 'Normal': b, 'Color': (.85, .95, 1, 1)})})
    N.t.links.new(N.n('MixShader', {0: N.ramp(n, .49, .66, 0, .75), 1: clear, 2: N.n('BsdfDiffuse', {'Color': (.70, .84, .92, 1), 'Normal': b})}), N.out.inputs[0]); return N.m
def frosted_stone(name='frosted', color=(.085, .082, .082), frost=.33, block=.80):
    N = Nodes(name); g = N.n('NewGeometry', out=None); P = N.n('TexCoord', out=3); p = N.n('SeparateXYZ', {0: P}, out=None); ang = N.math('ARCTAN2', p.outputs[1], p.outputs[0]); br = N.n('TexBrick', {'Vector': N.n('CombineXYZ', {0: N.mul(ang, 2.4), 1: p.outputs[2], 2: 0.0}), 'Color1': (.5, .5, .5), 'Color2': (1.3, 1.25, 1.2), 'Mortar': (.16, .16, .16), 'Scale': 1.0, 'Mortar Size': .030, 'Mortar Smooth': .5, 'Brick Width': block * 1.7, 'Row Height': block * .72}, out=None)
    big, fine = N.noise(P, .9, 7, .62), N.noise(P, 11, 7, .65); run = N.noise(N.n('VectorMath', {0: P, 1: (3, 3, .35)}, operation='MULTIPLY'), 1.4, 6); up = N.n('SeparateXYZ', {0: g.outputs['Normal']}, out=2)
    c = N.mix(1.0, N.mix(1.0, color, br.outputs[0], 'MULTIPLY'), N.n('CombineColor', {0: N.ramp(big, .3, .7, .55, 1.4), 1: N.ramp(big, .3, .7, .55, 1.4), 2: N.ramp(big, .3, .7, .6, 1.4)}), 'MULTIPLY'); k = N.ramp(N.add(N.add(N.mul(up, .75), N.mul(run, .55)), N.mul(fine, .35)), 1.02 - frost, 1.24 - frost)
    return N.bsdf(N.mix(k, c, (.60, .70, .78)), N.ramp(k, 0, 1, .85, .45), bump=N.add(N.add(N.mul(br.outputs[1], -1), N.mul(big, .7)), N.add(N.mul(fine, .35), N.mul(k, .4))), bump_k=.9, dist=.09, spec=.5)
def iron_mat(): N = Nodes('oldiron'); P = N.n('TexCoord', out=3); n = N.noise(P, 5, 8, .65); return N.bsdf(N.mix(N.ramp(n, .42, .62), (.055, .06, .066), (.11, .075, .05)), N.ramp(n, .4, .6, .32, .7), .85, bump=n, bump_k=.5, dist=.02)


def icicles(B, ring, r, lo=.15, hi=1.1, mat=0):
    for x, y, z in ring:
        for _ in range(3): L = lo + (hi - lo) * r.random() ** 2.5; q = .02 + L * .055; B.prism(x + r.normal(0, .09), y + r.normal(0, .09), z - L, .004, q, L + .05, 6, mat)


LENS = 11.0 # height of the sphere's centre over the tower's foot
def frost_tower(at, to, s=1.0):
    """an eight-sided tower whose open side looks exactly along the ray; returns the centre of its sphere"""
    r = np.random.default_rng(8); d = np.asarray(to, float) - np.asarray(at, float); yaw = math.atan2(d[1], d[0]); T = math.pi / 8 # posts stand at the corners: an opening looks along local x
    st, fe, ice, snow = frosted_stone(), iron_mat(), ice_mat('icicle', .7), Nodes('rime').bsdf((.68, .77, .84), .7); warm = emit_mat('sill', (1, .50, .16), 7); hole = Nodes('embrasure').bsdf((.004, .005, .006), 1); B = Build(); ring = lambda R, z, n=8, t=T: [(math.cos(k / n * 6.2832 + t) * R, math.sin(k / n * 6.2832 + t) * R, z) for k in range(n)]
    B.prism(0, 0, -6, 3.7, 3.0, 6.6, 8, 0, T); B.prism(0, 0, .6, 3.15, 3.0, .45, 8, 0, T); B.prism(0, 0, 1.0, 2.35, 1.95, 7.2, 8, 0, T)
    for z, R in ((3.4, 2.36), (6.1, 2.22)): B.prism(0, 0, z, R, R, .22, 8, 0, T)
    for x, y, _ in ring(2.45, 0): a = math.atan2(y, x); B.box(x, y, -.2, 1.15, .72, 3.0, a, 0, .72); B.box(x * .9, y * .9, 2.7, .85, .55, 2.2, a, 0, .55) # buttresses with worn heads
    for k in range(24): a = k / 24 * 6.283; B.box(math.cos(a) * 2.35, math.sin(a) * 2.35, 7.55, .75, .30, .72, a, 0, 1.0) # corbels
    B.prism(0, 0, 8.25, 2.95, 3.05, .42, 8, 0, T); B.prism(0, 0, 8.65, 2.2, 2.2, .35, 8, 0, T)
    for i in range(8): # a parapet with gaps
        a, b = ring(2.85, 0)[i], ring(2.85, 0)[(i + 1) % 8]; m = [(p + q) / 2 for p, q in zip(a, b)]; A = math.atan2(b[1] - a[1], b[0] - a[0]); L = math.dist(a, b); B.box(m[0], m[1], 8.65, L, .24, .42, A, 0); [B.box(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 9.07, L * .25, .26, .42 + r.normal(0, .03), A, 0) for t in (.17, .5, .83)]
    for x, y, _ in ring(1.72, 0): a = math.atan2(y, x); B.box(x, y, 9.0, .26, .22, 3.75, a, 1); B.box(x, y, 9.0, .42, .36, .5, a, 1); B.box(x, y, 12.35, .42, .36, .45, a, 1)
    for i in range(8):
        a, b = ring(1.72, 0)[i], ring(1.72, 0)[(i + 1) % 8]; m = [(p + q) / 2 for p, q in zip(a, b)]; A = math.atan2(b[1] - a[1], b[0] - a[0]); L = math.dist(a, b); B.box(*m[:2], 9.0, L, .16, .5, A, 1); B.box(*m[:2], 12.5, L, .2, .4, A, 1)
        for t in np.linspace(.1, .9, 9): q = 4 * (t - .5) ** 2; B.box(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 12.5 - .46 * q, L * .12, .14, .22 + .46 * q, A, 1) # pointed heads of the openings
    for j in range(11): R0, R1 = 2.35 * (1 - j / 11) ** 1.12, 2.35 * (1 - (j + .86) / 11) ** 1.12; B.prism(0, 0, 12.9 + j * .36, R0 + .07, R1 + .03, .37, 8, 1, T + r.normal(0, .012)) # a roof of iron plates
    B.prism(0, 0, 16.7, .07, .05, 1.0, 6, 1); B.prism(0, 0, 17.2, .16, .16, .16, 8, 1); B.prism(0, 0, 17.6, .09, .0, .6, 4, 1)
    for k in range(3): a = k * 2.094 + .5; [B.box(math.cos(a) * u, math.sin(a) * u, 11 - .06 + (u - .9) * .18, .1, .1, .12, a, 1) for u in np.linspace(.9, 1.7, 9)] # the claw that holds the sphere
    B.prism(0, 0, 9.0, .55, .28, 1.05, 8, 1, T); [B.box(math.cos(a) * .62, math.sin(a) * .62, 9.95, .10, .13, .75, a, 1) for a in np.arange(6) / 6 * 6.283]
    for z, k in ((2.1, 0), (4.6, 3), (5.0, 6), (4.4, 5)): a = (k + .5) * math.pi / 4 + T; R = 2.02 - .055 * (z - 1); [B.box(math.cos(a) * (R + e), math.sin(a) * (R + e), z - c, .22, w, h, a, m) for e, w, h, m, c in ((.03, .62, 1.55, 0, .12), (.10, .34, 1.15, 5, 0), (.115, .22, 1.0, 4, 0))]
    icicles(B, ring(2.98, 8.27, 40), r, .1, 1.3, 2); icicles(B, ring(2.36, 12.95, 34), r, .08, .9, 2); icicles(B, ring(2.25, 3.4, 24), r, .05, .6, 2); icicles(B, ring(3.0, .9, 24), r, .05, .7, 2)
    for _ in range(70): a, j = r.uniform(0, 6.28), r.uniform(0, 9); R = 2.35 * (1 - j / 11) ** 1.12; B.prism(math.cos(a) * R * .97, math.sin(a) * R * .97, 12.9 + j * .36 + .12, r.uniform(.08, .30), .04, r.uniform(.05, .14), 7, 3) # snow that held on the plates
    M = Matrix.Translation(at) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Scale(s, 4); o = obj(B.mesh('frost tower', [st, fe, ice, snow, warm, hole])); o.matrix_world = M
    g = Nodes('pane'); P = g.n('TexCoord', out=3); n = g.noise(P, 4, 7, .65); fr = g.ramp(n, .44, .60); g.t.links.new(g.n('MixShader', {0: g.mul(fr, .8), 1: g.n('MixShader', {0: g.n('Fresnel', {'IOR': 1.4}), 1: g.n('BsdfTransparent', {'Color': (.86, .95, 1, 1)}), 2: g.n('BsdfGlossy', {'Roughness': .08})}), 2: g.n('MixShader', {0: .5, 1: g.n('BsdfTranslucent', {'Color': (.75, .88, .96, 1)}), 2: g.n('BsdfDiffuse', {'Color': (.7, .82, .9, 1)})})}), g.out.inputs[0]); G = Build()
    for i in range(1, 7): # the opening towards the ray and its opposite have no glass
        if i == 3 + 1: continue
        a, b = ring(1.66, 0)[(i - 1) % 8], ring(1.66, 0)[i]; G.put([(a[0], a[1], 9.5), (b[0], b[1], 9.5), (b[0], b[1], 12.5), (a[0], a[1], 12.5)], [(0, 1, 2, 3)], 0)
    ghost(obj(G.mesh('panes', [g.m]))).matrix_world = M
    c = np.array(M @ Vector((0, 0, LENS))); q = Nodes('orb'); P = q.n('TexCoord', out=3); n = q.noise(P, 2.2, 8, .7); q.bsdf((.80, .94, 1), .03, bump=n, bump_k=.12, dist=.05, **{'Transmission Weight': 1.0, 'IOR': 1.31}); ball = lambda R, m, k=0: grid(64, 40, lambda u, v: (lambda a, b, f: (np.cos(a) * np.cos(b) * R * f, np.sin(a) * np.cos(b) * R * f, np.sin(b) * R * f))(u * 6.2832, (v - .5) * 3.1416, 1 + k * fbm(np.cos(u * 6.2832) * 2, np.sin(u * 6.2832) * 2, v * 4, 5, 3)), 'orb', [m])
    ghost(obj(ball(.92 * s, q.m), c)); e = Nodes('heart'); P = e.n('TexCoord', out=3); n = e.noise(P, 2.6 / s, 8, .7); k = e.ramp(n, .36, .66); e.t.links.new(e.n('Emission', {'Color': e.mix(k, DEEP, (.85, .97, 1)), 'Strength': e.math('MULTIPLY_ADD', k, 12, 1.2)}), e.out.inputs[0]); e.m.cycles.emission_sampling = 'NONE'; ghost(obj(ball(.42 * s, e.m, 1.1), c))
    lamp(tuple(c), ICE, 700 * s * s, .4 * s); return c


def streak_mat(name, color, k, dens, scale, wide, core=.35):
    """light that shows in cold vapour, torn along the ray (local z), gone at the hull"""
    N = Nodes(name); P = N.n('TexCoord', out=3); p = N.n('SeparateXYZ', {0: P}, out=None); q = N.attr('w', 'Fac'); R = N.n('VectorMath', {0: N.n('CombineXYZ', {0: p.outputs[0], 1: p.outputs[1], 2: 0.0})}, out=1, operation='LENGTH')
    a = N.math('ARCTAN2', p.outputs[1], p.outputs[0]); tw = N.add(a, N.mul(p.outputs[2], .55)); flow = N.noise(N.n('CombineXYZ', {0: N.mul(N.math('COSINE', tw), 1.4), 1: N.mul(N.math('SINE', tw), 1.4), 2: N.mul(p.outputs[2], scale)}), 1.5, 8, .68)
    d = N.mul(N.ramp(R, wide, wide * core), N.ramp(flow, .42, .68)); N.t.links.new(N.n('Emission', {'Color': color, 'Strength': N.mul(d, k)}), N.out.inputs[1]); N.m.cycles.volume_step_rate = 1.0; return N.m


def ray(a, b, w0, w1, seed=4):
    """thin and white-hot inside, a cold sheath round it, frost twisting along it, crystals torn with it; w: its radius at both ends"""
    a, b = np.asarray(a, float), np.asarray(b, float); L = float(np.linalg.norm(b - a)); R = aim(a, b); r = np.random.default_rng(seed); W = lambda t: w0 + (w1 - w0) * t
    put = lambda m: ghost(setattr(o := obj(m, tuple(a)), 'rotation_euler', R) or o)
    tube = lambda f, n=10, k=240: grid(n, k, lambda u, v: (np.cos(u * 6.2832) * f(v), np.sin(u * 6.2832) * f(v), v * L), 'tube')
    m = tube(lambda v: W(v) * .115 * (1 + .25 * noise(v * L * .9, 0, 0, 3))); m.materials.append(emit_mat('core', (.52, .86, 1), 9)); put(m)
    m = tube(lambda v: W(v) * .30 * (1 + .3 * noise(v * L * .6, 0, 0, 5))); s = Nodes('sheath'); f = s.n('LayerWeight', {'Blend': .3}, out=1); n = s.noise(s.n('VectorMath', {0: s.n('TexCoord', out=3), 1: (2, 2, .5)}, operation='MULTIPLY'), 1.5, 7, .7); s.t.links.new(s.n('MixShader', {0: s.mul(s.ramp(f, .95, .1), s.ramp(n, .32, .62, .15, .9)), 1: s.n('BsdfTransparent'), 2: s.n('Emission', {'Color': (.08, .48, 1, 1), 'Strength': 2.0})}), s.out.inputs[0]); s.m.cycles.emission_sampling = 'NONE'; m.materials.append(s.m); put(m)
    N = Nodes('strand'); g = N.noise(N.n('TexCoord', out=3), 1.2, 6, .7); N.t.links.new(N.n('MixShader', {0: N.ramp(g, .36, .60), 1: N.n('BsdfTransparent'), 2: N.n('Emission', {'Color': (.55, .88, 1, 1), 'Strength': 2.4})}), N.out.inputs[0]); N.m.cycles.emission_sampling = 'NONE'
    for i in range(9): # frost winding round the ray, every strand its own way
        ph, tw, k, th = r.uniform(0, 6.28), r.uniform(.45, 1.3) * (1 if i % 4 else -1), r.uniform(.45, 1.15), r.uniform(.022, .05)
        def f(u, v, ph=ph, tw=tw, k=k, th=th, i=i): z = v * L; w = W(v); q = ph + tw * z + 1.2 * noise(z * .3, i * 3., 0, 6); rr = w * k * (.55 + .75 * noise(z * .55, i * 5., 0, 7)); t = th * w * 3.2 * np.abs(np.sin(v * 41 + i)) ** .6; return np.cos(q) * rr + np.cos(u * 6.2832) * t, np.sin(q) * rr + np.sin(u * 6.2832) * t, z
        g_ = grid(6, 900, f, 'strand', [N.m]); put(g_)
    ice = ice_mat('shard', .5, .12, .9); S = []
    for i in range(6): B = Build(); q = r.uniform(.12, .3); B.prism(0, 0, -.5, .0, q, .35, 5, 0); B.prism(0, 0, -.15, q, .02, .65, 5, 0); S.append(B.mesh('shard', [ice]))
    d = (b - a) / L; X = np.cross(d, [0, 0, 1]); X /= np.linalg.norm(X); Y = np.cross(X, d)
    for i in range(420): t = r.random() ** .55; w = W(t); q = r.uniform(0, 6.28); rr = w * abs(r.normal(.7, .55)); p = a + d * L * t + X * math.cos(q) * rr + Y * (math.sin(q) * rr - .4 * w * r.random()); o = obj(S[i % 6], tuple(p)); e = np.array(R) + r.normal(0, .35, 3); o.rotation_euler = e; o.scale = [w * r.uniform(.05, .20)] * 2 + [w * r.uniform(.12, .5)]; ghost(o)
    v = tube(lambda v: W(v) * 2.3, 14, 40); v.materials.append(None); v.materials[0] = streak_mat('cold', (.20, .60, 1, 1), .10 / w1, 1, .35, (w0 + w1) * .9); put(v)
    for t in np.linspace(.03, .985, 15): p = a + d * L * t; lamp(tuple(p), (.28, .72, 1), 42 * (W(t) / w1) ** 1.2 * L / 15 , .25)


def freeze(name, at, yaw, tall, seed=0):
    """a monster caught in mid-stride: the body dim inside, ice over it, spikes where the cold tore away from it"""
    r = np.random.default_rng(seed); o = obj(model(name, tint=1.0, sat=.7, glow=0), at, yaw, tall); m = model(name, tint=.7, sat=.45, glow=0).copy(); n = len(m.vertices); co, no = np.empty(n * 3, np.float32), np.empty(n * 3, np.float32); m.vertices.foreach_get('co', co); m.vertices.foreach_get('normal', no); co, no = co.reshape(-1, 3), no.reshape(-1, 3)
    k = .006 + .022 * fbm(co[:, 0] * 9 + seed, co[:, 1] * 9, co[:, 2] * 9, 4, 3); co = co + no * k[:, None]; co[:, 2] -= .06 * ss(.55, .75, noise(co[:, 0] * 30, co[:, 1] * 30, 0, 2)) * (no[:, 2] < -.2); m.vertices.foreach_set('co', co.ravel()); m.materials.clear(); m.materials.append(casing_mat()); m.update(); ghost(obj(m, at, yaw, tall)); return o


def spears(at, h, r, n=64, size=1.0, big=1.0):
    """ice shoots out of the ground, away from where the ray struck"""
    m = ice_mat('spear', .75, .10, .05, (.10, .42, .74)); B = Build()
    for i in range(n):
        a, d = r.uniform(0, 6.283), abs(r.normal(0, 1.35)) * size + .15; H = size * (3.9 * math.exp(-d / (.8 * size)) + .22) * r.uniform(.45, 1.15); w = H * r.uniform(.055, .10) + .02; x, y = at[0] + math.cos(a) * d, at[1] + math.sin(a) * d * .9; lean = .25 + .42 * min(1, d / (1.8 * size)); z = float(h(np.array(x), np.array(y))) - .15; n6 = 6; t = r.uniform(0, 1); u = np.array([math.cos(a) * lean, math.sin(a) * lean, 1]); u /= np.linalg.norm(u)
        c = np.array([(math.cos(k / n6 * 6.283 + t), math.sin(k / n6 * 6.283 + t), 0) for k in range(n6)]); base = np.array([x, y, z]); tip = base + u * H; V_ = [*(base + c * w), *(base + u * H * .72 + c * w * .72 * r.uniform(.75, 1.1, (n6, 1))), tip + r.normal(0, w * .3, 3)]; B.put(V_, [(k, (k + 1) % n6, n6 + (k + 1) % n6, n6 + k) for k in range(n6)] + [(n6 + k, n6 + (k + 1) % n6, 2 * n6) for k in range(n6)], 0)
    obj(B.mesh('spears', [m]))
    for dx, dy, H, w, lx, ly in ((-1.2, 1.5, 4.6, .34, -.34, .1), (1.3, 1.7, 5.2, .38, .30, .12), (.2, 2.3, 4.0, .30, .05, .2), (2.6, 1.0, 3.3, .27, .52, .0), (-2.5, .9, 3.5, .28, -.50, .0), (-.4, 1.2, 3.0, .24, -.12, -.1), (3.4, 2.0, 2.4, .20, .7, .1), (-3.3, 1.9, 2.5, .2, -.66, .1)): # the great spears, taller than an ogre
        dx, dy, H, w = dx * big, dy * big, H * big, w * big; x, y = at[0] + dx, at[1] + dy; spear(m, (x, y, float(h(np.array(x), np.array(y))) - .3), (lx, ly, 1), H, w, r)


def spear(m, base, way, H, w, r):
    """one long crystal: six uneven sides, steps in its flanks, a chisel point"""
    n = 6; t = r.uniform(0, 1); rings = 7; c = np.array([(math.cos(k / n * 6.283 + t) * r.uniform(.8, 1.15), math.sin(k / n * 6.283 + t) * r.uniform(.8, 1.15), 0) for k in range(n)]); v, f = [], []; step = np.ones(n)
    for i in range(rings): u = i / (rings - 1); step = step * r.uniform(.86, 1.02, n); v += [(p[0] * w * s * (1 - .30 * u), p[1] * w * s * (1 - .30 * u), H * .80 * u + r.normal(0, .02 * H)) for p, s in zip(c, step)]; f += [(i * n + k, i * n + (k + 1) % n, i * n + n + (k + 1) % n, i * n + n + k) for k in range(n)] if i < rings - 1 else []
    v.append((w * .25, 0, H)); e = (rings - 1) * n; f += [(e + k, e + (k + 1) % n, len(v) - 1, len(v) - 1) for k in range(n)]; B = Build(); B.put(v, f, 0); o = obj(B.mesh('spear', [m]), base); o.rotation_euler = Vector(way).to_track_quat('Z', 'Y').to_euler(); return o


def splinters(at, r, to_eye):
    """long clear slivers torn off by the blow, most of them small and close to it, blurred by their own speed; a few come past the camera"""
    m = [ice_mat('sliver', .92, .05, .0, (.35, .68, .90)), casing_mat()]; S = []
    for i in range(9): B = Build(); q = np.random.default_rng(i); n = 5; c = [(math.cos(k / n * 6.283) * q.uniform(.6, 1.2) * .11, math.sin(k / n * 6.283) * q.uniform(.4, 1.0) * .07, 0) for k in range(n)]; v = [(x + q.normal(0, .01), y, q.uniform(-.12, .06)) for x, y, _ in c] + [(x * .7, y * .7, q.uniform(.12, .42)) for x, y, _ in c] + [(0, 0, -.5), (.03, 0, .72)]; B.put(v, [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)] + [((k + 1) % n, k, 2 * n, 2 * n) for k in range(n)] + [(n + k, n + (k + 1) % n, 2 * n + 1, 2 * n + 1) for k in range(n)], 0); S.append(B.mesh('sliver', [m[i % 3 == 2]]))
    at = np.array(at, float)
    def fly(p, d, size, speed): o = obj(S[int(r.integers(9))], tuple(p)); o.scale = (size, size, size * r.uniform(1, 1.7)); o.rotation_euler = Vector(d + r.normal(0, .25, 3)).to_track_quat('Z', 'Y').to_euler(); ghost(o); o.keyframe_insert('location', frame=0); o.location = tuple(np.asarray(p) + d * speed); o.rotation_euler.x += r.normal(0, .25); o.keyframe_insert('location', frame=2)
    for i in range(170): a, e = r.uniform(0, 6.283), r.uniform(.12, 1.45); d = np.array([math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)]); fly(at + d * (.5 + 2.6 * r.random() ** 1.3), d, .16 + .95 * r.random() ** 4, r.uniform(.05, .32))
    for k, (x, z, y) in enumerate(((-.25, .95, 9), (.62, .55, 8), (-.62, .30, 7), (.15, 1.45, 10), (1.25, 1.15, 11))): p = at / at[1] * y + np.array([x, 0, z - .9]); fly(p, np.array([x * .6, -1, .4]) / 1.3, .35 + .07 * k, .30)


def cold_cloud(at, R, k=1.0, squash=.55, color=(.55, .80, .95), glow=.5):
    """vapour rolling away from the impact"""
    N = Nodes('vapour'); P = N.n('TexCoord', out=3); r = N.n('VectorMath', {0: P}, out=1, operation='LENGTH'); n = N.noise(P, 1.9, 9, .66); d = N.ramp(N.add(n, N.mul(r, -.62)), .06, .34); s = N.n('AddShader', {0: N.n('VolumeScatter', {'Color': (.8, .9, 1, 1), 'Density': N.mul(d, 1.2 * k / R)}), 1: N.n('Emission', {'Color': (*color, 1), 'Strength': N.mul(d, glow * k / R)})}); N.t.links.new(s, N.out.inputs[1])
    B = Build(); B.box(0, 0, -1, 2, 2, 2); o = ghost(obj(B.mesh('vapour', [N.m]), at)); o.scale = (R, R, R * squash)


def fireball(at, R, heat=1.0, seed=1, squash=1.15):
    """a burst with depth: white-hot folds inside, orange towards the hull, soot closing over it"""
    N = Nodes('burst'); P = N.n('TexCoord', out=3); S = N.n('VectorMath', {0: P, 1: (seed * 3.1, 0, seed)}, operation='ADD'); r = N.n('VectorMath', {0: P}, out=1, operation='LENGTH'); w = N.noise(S, 1.3, 3, out=1); W = N.n('VectorMath', {0: S, 1: N.scale(w, .55)}, operation='ADD'); n = N.noise(W, 2.4, 9, .62); d = N.ramp(N.add(n, N.mul(r, -.55)), .06, .15)
    t = N.ramp(N.add(N.mul(n, 1.1), N.mul(r, -.75)), .02, .30); c = N.mix(N.ramp(t, .45, 1), N.mix(N.ramp(t, .0, .5), (.55, .045, .004), (1, .22, .025)), (1, .62, .22)); em = N.mul(N.mul(d, N.math('POWER', t, 1.6)), 26 * heat / R)
    s = N.n('AddShader', {0: N.n('VolumeAbsorption', {'Color': (.02, .015, .012, 1), 'Density': N.mul(d, 7 / R)}), 1: N.n('Emission', {'Color': c, 'Strength': em})}); N.t.links.new(s, N.out.inputs[1]); B = Build(); B.box(0, 0, -1, 2, 2, 2); o = ghost(obj(B.mesh('burst', [N.m]), at)); o.scale = (R, R, R * squash)
