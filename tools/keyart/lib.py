"""Shared by the painting scripts: the game's models as Blender meshes, stone and rock at any size, noise, tiles.
Blender is Z up and looks along +Y here; the game is Y up and its monsters look along +Z, so (x, y, z) -> (x, -z, y)."""
import json, math, os, sys
import bpy
import numpy as np
from noise import fbm, noise, ridged, ss

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '../..'))
WORK = os.environ.get('KEYART', os.path.join(HERE, 'work')); MODELS = os.path.join(WORK, 'm'); TEX = os.path.join(WORK, 'tex')
INDEX = json.load(open(os.path.join(MODELS, 'models.json')))


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; s.render.engine = 'CYCLES'; c = s.cycles
    c.device = 'CPU'; c.use_adaptive_sampling = True; c.adaptive_threshold = 0.03; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'
    c.max_bounces = 4; c.diffuse_bounces = 2; c.glossy_bounces = 2; c.transparent_max_bounces = 24; c.sample_clamp_indirect = 4; c.caustics_reflective = c.caustics_refractive = False
    for k, v in (('volume_bounces', 0), ('volume_max_steps', 160), ('volume_step_rate', 1.0)):
        if hasattr(c, k): setattr(c, k, v)
    s.render.film_transparent = True; s.view_settings.view_transform = 'Raw'; s.render.use_persistent_data = True
    s.world = bpy.data.worlds.new('w'); s.world.use_nodes = True
    return s


# ------------------------------------------------------------------------------------------------ meshes
def mesh(name, v, f, mats=(), mat_index=None, smooth=False, uv=None, attrs=None):
    m = bpy.data.meshes.new(name); v = np.asarray(v, np.float32); f = np.asarray(f, np.int32); k = f.shape[1]
    m.vertices.add(len(v)); m.vertices.foreach_set('co', v.ravel()); m.loops.add(f.size); m.loops.foreach_set('vertex_index', f.ravel())
    m.polygons.add(len(f)); m.polygons.foreach_set('loop_start', np.arange(0, f.size, k, dtype=np.int32))
    for x in mats: m.materials.append(x)
    if mat_index is not None: m.polygons.foreach_set('material_index', np.asarray(mat_index, np.int32))
    m.polygons.foreach_set('use_smooth', np.full(len(f), smooth))
    if uv is not None: m.uv_layers.new(name='uv').data.foreach_set('uv', np.asarray(uv, np.float32)[f.ravel()].ravel())
    for n, a in (attrs or {}).items():
        a = np.asarray(a, np.float32)
        if a.ndim == 1: m.attributes.new(n, 'FLOAT', 'POINT').data.foreach_set('value', a)
        else: m.attributes.new(n, 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', a.ravel())
    m.update(calc_edges=True); m.validate(); return m


def obj(m, at=(0, 0, 0), yaw=0.0, s=1.0, coll=None, tilt=(0, 0)):
    o = bpy.data.objects.new(m.name if hasattr(m, 'name') else 'o', m); o.location = at; o.rotation_euler = (tilt[0], tilt[1], yaw); o.scale = (s, s, s) if np.isscalar(s) else s
    (coll or bpy.context.scene.collection).objects.link(o); return o


def grid(nx, ny, fx, name='g', mats=(), smooth=True, attrs=None):
    """fx(u, v) -> x, y, z with u, v in 0..1 (arrays ny × nx)"""
    u, v = np.meshgrid(np.linspace(0, 1, nx), np.linspace(0, 1, ny)); x, y, z = fx(u, v); i = np.arange(nx * ny).reshape(ny, nx)
    f = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    return mesh(name, np.stack([x, y, z], -1).reshape(-1, 3), f, mats, smooth=smooth, attrs={k: a(x, y, z).ravel() for k, a in (attrs or {}).items()})


def _raw(name):
    d = INDEX[name]; b = open(os.path.join(MODELS, name + '.bin'), 'rb').read(); o = {}
    for k, (off, n) in d['layout'].items():
        o[k] = np.frombuffer(b, np.uint32, n, off).reshape(-1, 3) if k == 'index' else np.frombuffer(b, np.float32, d['n'] * n, off).reshape(-1, n)
    return d, o


def yup(p): return np.stack([p[:, 0], -p[:, 2], p[:, 1]], -1)


_cache = {}
def pieces(p, f):
    """for every vertex the number of the connected piece it belongs to; doubled vertices count as one"""
    _, g = np.unique(np.round(p, 4), axis=0, return_inverse=True); g = g.ravel(); par = np.arange(g.max() + 1); e = g[f]
    while True: # the smallest number spreads over every triangle until nothing changes
        m = par[e].min(1); new = par.copy(); [np.minimum.at(new, e[:, k], m) for k in range(3)]; new = new[new]
        if (new == par).all(): return par[g]
        par = new


LIFT = (75, -48) # degrees, see model()


def model(name, bare=False, kit=None, **kw):
    """a game model as a mesh, one unit high (monsters) or in metres (towers, kit)"""
    key = (name, bare, kit, tuple(sorted(kw.items())))
    if key in _cache: return _cache[key]
    d, a = _raw(name); p = yup(a['position'])
    if 'uv' in a: # a monster: shown parts only (variant 1 = the plain look), one unit high
        f = a['index']; v = a.get('variant')
        if v is not None: v = v[:, 0]; on = (v < 1.5) | ((v >= 10) if kit is None else (v >= 10) & ((np.maximum(v.astype(int) - 10, 0) >> kit) & 1 > 0)); f = f[on[f].all(1)] # kit: which of its outfits it wears
        if bare and name[:3] == 'orc': # without his round shield, and the one with the raised axe without his cleaver
            g = pieces(p, a['index']); n = np.bincount(g, minlength=len(p)); out = (v == 18) & ((n[g] > 500) | (name == 'orc-17')); f = f[~out[f].any(1)]
        p = p / d['height']; nor = np.asarray(yup(a['normal']))
        if bare and name == 'orc-17': # the axe up: first in his fist, then the whole arm from the shoulder
            def turn(at, deg, w): b = np.radians(deg) * w; q = p - at; c, s = np.cos(b), np.sin(b); p[:] = at + np.stack([q[:, 0] * c - q[:, 2] * s, q[:, 1], q[:, 0] * s + q[:, 2] * c], -1); u = nor.copy(); nor[:, 0], nor[:, 2] = u[:, 0] * c - u[:, 2] * s, u[:, 0] * s + u[:, 2] * c
            p = np.array(p, float); nor = np.array(nor, float); axe = (v == 17).astype(float); turn(np.array([-.42, .06, .54]), LIFT[0], axe); far = np.clip((-.17 - p[:, 0]) / .12, 0, 1); far = far * far * (3 - 2 * far) * (p[:, 2] > .40); turn(np.array([-.20, .1, .68]), LIFT[1], np.maximum(far, axe))
        m = mesh(name, p, f, [monster_mat(name.split('-')[0], **kw)], smooth=True, uv=np.stack([a['uv'][:, 0], 1 - a['uv'][:, 1]], -1))
        m.normals_split_custom_set_from_vertices(nor.tolist())
    else:
        big = name[:3] == 'lm-'; m = mesh(name, p, a['index'], [kit_mat(**kw)], smooth=big, attrs={'col': a['color'], 'mrg': a['mat'], 'ecol': a['ecol']})
        if big: m.normals_split_custom_set_from_vertices(np.asarray(yup(a['normal'])).tolist()) # the landmarks are carved: their folds are round
    _cache[key] = m; return m


# ------------------------------------------------------------------------------------------------ materials
class Nodes:
    """terse node building: N.math('MULTIPLY', a, b); an argument is a socket or a value"""
    def __init__(s, name):
        s.m = bpy.data.materials.new(name); s.m.use_nodes = True; s.t = s.m.node_tree; s.t.nodes.clear(); s.out = s.t.nodes.new('ShaderNodeOutputMaterial')
    def n(s, kind, ins=None, out=0, **props):
        x = s.t.nodes.new('ShaderNode' + kind)
        for k, v in props.items(): setattr(x, k, v)
        for k, v in (ins or {}).items(): s.put(x.inputs[k], v)
        return x.outputs[out] if out is not None else x
    def put(s, sock, v):
        if isinstance(v, bpy.types.NodeSocket): s.t.links.new(v, sock)
        else:
            if hasattr(sock, 'default_value') and hasattr(sock.default_value, '__len__') and len(sock.default_value) == 4 and np.ndim(v) and len(v) == 3: v = (*v, 1)
            sock.default_value = v
    def math(s, op, a, b=0.0, c=None): return s.n('Math', {0: a, 1: b, **({2: c} if c is not None else {})}, operation=op)
    def mul(s, a, b): return s.math('MULTIPLY', a, b)
    def add(s, a, b): return s.math('ADD', a, b)
    def mix(s, k, a, b, mode='MIX'):
        x = s.t.nodes.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = mode; s.put(x.inputs[0], k); s.put(x.inputs[6], a); s.put(x.inputs[7], b); return x.outputs[2]
    def ramp(s, k, a, b, lo=0.0, hi=1.0): return s.n('MapRange', {'Value': k, 'From Min': a, 'From Max': b, 'To Min': lo, 'To Max': hi}, interpolation_type='SMOOTHSTEP')
    def attr(s, name, out='Vector'): x = s.t.nodes.new('ShaderNodeAttribute'); x.attribute_name = name; return x.outputs[out]
    def image(s, file, srgb, vec=None, box=False):
        im = bpy.data.images.load(os.path.join(TEX, file), check_existing=True); im.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
        return s.n('TexImage', {'Vector': vec} if vec else {}, image=im, **({'projection': 'BOX', 'projection_blend': 0.25} if box else {}))
    def scale(s, v, k): return s.n('VectorMath', {0: v, 'Scale': k}, operation='SCALE')
    def noise(s, v, k, detail=6.0, rough=0.55, out=0, kind='FBM'): return s.n('TexNoise', {'Vector': v, 'Scale': k, 'Detail': detail, 'Roughness': rough}, out=out, noise_type=kind)
    def pos(s): return s.n('NewGeometry')
    def bsdf(s, color, rough=0.9, metal=0.0, bump=None, bump_k=0.5, dist=0.1, emit=None, emit_k=1.0, normal=None, spec=0.4, **kw):
        nm = normal
        if bump is not None: nm = s.n('Bump', {'Height': bump, 'Strength': bump_k, 'Distance': dist, **({'Normal': normal} if normal else {})})
        ins = {'Base Color': color, 'Roughness': rough, 'Metallic': metal, 'Specular IOR Level': spec, **kw}
        if nm: ins['Normal'] = nm
        if emit is not None: ins['Emission Color'] = emit; ins['Emission Strength'] = emit_k
        s.t.links.new(s.n('BsdfPrincipled', ins), s.out.inputs[0]); return s.m


def monster_mat(kind, tint=1.0, glow=6.0, sat=1.0, jaw=1.0, dirt=0.0):
    """colour · normal xy + occlusion · roughness, metal, emissive (tools/monsters/hero.mjs)"""
    N = Nodes(f'{kind}'); c = N.n('HueSaturation', {'Saturation': sat, 'Color': N.image(kind + '_c.png', True)}); n = N.n('SeparateColor', {0: N.image(kind + '_n.png', False)}, out=None); m = N.n('SeparateColor', {0: N.image(kind + '_m.png', False)}, out=None)
    x, y, ao = n.outputs; u, v = N.math('MULTIPLY_ADD', x, 2.0, -1.0), N.math('MULTIPLY_ADD', y, 2.0, -1.0)
    z = N.math('SQRT', N.math('MAXIMUM', N.math('SUBTRACT', 1.0, N.add(N.mul(u, u), N.mul(v, v))), 0.0)); nc = N.n('CombineColor', {0: x, 1: y, 2: N.math('MULTIPLY_ADD', z, 0.5, 0.5)})
    nm = N.n('NormalMap', {'Color': nc, 'Strength': 1.0}); fine = N.noise(N.n('TexCoord', out=3), 90.0, 5.0)
    col = N.mix(1.0, c, N.n('CombineColor', {0: N.mul(ao, tint), 1: N.mul(ao, tint), 2: N.mul(ao, tint)}), 'MULTIPLY')
    rough, k, d = N.math('MAXIMUM', m.outputs[0], .62) if kind[:3] == 'gob' else m.outputs[0], .18, .004 # rags do not mirror the sun
    if dirt: # weather, mud up to the knees, blotches, old scars; no two alike
        P = N.n('TexCoord', out=3); one = N.n('ObjectInfo', out=None).outputs['Random']; S = N.n('VectorMath', {0: P, 1: N.n('CombineXYZ', {0: N.mul(one, 9.0), 1: one, 2: 0.0})}, operation='ADD'); z_ = N.n('SeparateXYZ', {0: P}, out=2)
        blot, spot, scar = N.noise(S, 5, 8, .62), N.noise(S, 34, 6, .6), N.n('TexVoronoi', {'Vector': N.n('VectorMath', {0: S, 1: (1, 1, .35)}, operation='MULTIPLY'), 'Scale': 6.5}, out=0, feature='DISTANCE_TO_EDGE')
        col = N.mix(1.0, col, N.mix(N.ramp(blot, .36, .64), (.50, .46, .34), (1.05, .98, .80)), 'MULTIPLY'); col = N.mix(N.mul(N.ramp(spot, .54, .68), .45 * dirt), col, (.030, .022, .013)); col = N.mix(N.mul(N.mul(N.ramp(scar, .018, .004), N.ramp(N.noise(S, 2.4, 3), .50, .56)), .8 * dirt), col, (.20, .085, .055))
        mud = N.ramp(N.add(z_, N.mul(N.math('SUBTRACT', blot, .5), -.9)), .42, .08); col = N.mix(N.mul(mud, .85 * dirt), col, (.034, .025, .016)); col = N.n('HueSaturation', {'Hue': N.math('MULTIPLY_ADD', one, .05, .455), 'Value': N.math('MULTIPLY_ADD', one, .4, .72), 'Color': col}); rough = N.math('MULTIPLY_ADD', N.ramp(spot, .35, .65), .34, .36); fine = N.add(N.mul(fine, .5), N.add(N.mul(spot, .8), N.mul(N.ramp(scar, 0, .02), .3))); k, d = .5, .006
    return N.bsdf(col, rough, m.outputs[1], bump=fine, bump_k=k, dist=d, normal=nm, emit=c, emit_k=N.mul(N.mul(m.outputs[2], glow), N.ramp(N.n('SeparateXYZ', {0: N.n('TexCoord', out=3)}, out=2), .728, .742, jaw, 1.0)))


def kit_mat(tint=1.0, sat=1.0, glow=4.0, wear=1.0, grain=1.6):
    """the game's vertex-painted buildings with real stone and wood grain on top"""
    N = Nodes('kit'); mrg = N.n('SeparateXYZ', {0: N.attr('mrg')}, out=None); P = N.n('TexCoord', out=3)
    big, mid, fin = N.noise(P, 0.9 * grain, 5), N.noise(P, 5.0 * grain, 7, 0.65), N.noise(P, 28.0 * grain, 5, 0.6)
    c = N.n('HueSaturation', {'Saturation': sat, 'Value': tint, 'Color': N.attr('col', 'Color')})
    k = N.mul(N.ramp(mid, 0.25, 0.75, 1 - 0.5 * wear, 1 + 0.25 * wear), N.ramp(big, 0.3, 0.7, 1 - 0.35 * wear, 1 + 0.15 * wear)); c = N.mix(1.0, c, N.n('CombineColor', {0: k, 1: k, 2: k}), 'MULTIPLY')
    return N.bsdf(c, N.math('MULTIPLY_ADD', fin, 0.3, N.mul(mrg.outputs[0], 0.8)), mrg.outputs[1], bump=N.add(mid, N.mul(fin, 0.4)), bump_k=0.5 * wear, dist=0.06, emit=N.attr('ecol', 'Color'), emit_k=N.mul(mrg.outputs[2], glow))


def rock_mat(name='rock', color=(0.09, 0.085, 0.08), size=14.0, snow=0.0, snow_color=(0.75, 0.82, 0.9), moss=0.0, bump=1.0, detail=1.0):
    """scanned rock at three sizes, so it holds at 100 % on a 4K picture from any distance"""
    N = Nodes(name); g = N.n('NewGeometry', out=None); P, nz = g.outputs['Position'], N.n('SeparateXYZ', {0: g.outputs['Normal']}, out=2); gray = lambda c: N.n('RGBToBW', {0: c})
    a = gray(N.image('Rock023_c.png', True, N.scale(P, 1 / size), True)); b = gray(N.image('Rock023_c.png', True, N.scale(P, 1 / (size * 0.23)), True)); h = N.n('SeparateColor', {0: N.image('Rock023_n.png', False, N.scale(P, 1 / size), True)}, out=2)
    big = N.noise(P, 1 / (size * 1.7), 6); fine = N.noise(P, 14 * detail / size, 8, 0.62, kind='RIDGED_MULTIFRACTAL' if False else 'FBM')
    lum = N.mul(N.mul(N.math('POWER', a, 0.8), 3.4), N.mul(N.ramp(b, 0.05, 0.5, 0.55, 1.35), N.ramp(big, 0.3, 0.7, 0.6, 1.3)))
    c = N.mix(1.0, color, N.n('CombineColor', {0: lum, 1: lum, 2: lum}), 'MULTIPLY'); rough = 0.88
    if moss: c = N.mix(N.mul(N.ramp(N.add(nz, N.mul(N.math('SUBTRACT', big, 0.5), 0.9)), 0.62, 0.85), moss), c, (0.035, 0.05, 0.016))
    if snow: k = N.ramp(N.add(nz, N.mul(N.math('SUBTRACT', fine, 0.5), 0.7)), 1.02 - snow, 1.14 - snow); c = N.mix(k, c, snow_color); rough = N.math('MULTIPLY_ADD', k, -0.35, 0.88)
    return N.bsdf(c, rough, bump=N.add(N.add(N.mul(h, 1.0), N.mul(b, 0.5)), N.mul(fine, 0.5)), bump_k=0.9 * bump, dist=size * 0.06, spec=0.35)


def masonry_mat(name='stone', color=(0.05, 0.048, 0.05), block=1.6, wet=0.35, scale=1.0):
    """courses of cut stone on every upright face, dirt running down, chipped edges"""
    N = Nodes(name); g = N.n('NewGeometry', out=None); P = N.n('TexCoord', out=3); p = N.n('SeparateXYZ', {0: P}, out=None); nn = N.n('SeparateXYZ', {0: N.n('TexCoord', out=1)}, out=None)
    side = N.math('GREATER_THAN', N.math('ABSOLUTE', nn.outputs[0]), N.math('ABSOLUTE', nn.outputs[1])); u = N.n('Mix', {0: side, 2: p.outputs[0], 3: p.outputs[1]}, data_type='FLOAT')
    uv = N.n('CombineXYZ', {0: u, 1: p.outputs[2], 2: 0.0}); br = N.n('TexBrick', {'Vector': uv, 'Color1': (0.55, 0.55, 0.55), 'Color2': (1.25, 1.25, 1.25), 'Mortar': (0.25, 0.25, 0.25), 'Scale': 1.0, 'Mortar Size': 0.035 * block, 'Mortar Smooth': 0.6, 'Bias': 0.0, 'Brick Width': block * 1.9, 'Row Height': block * 0.8}, out=None)
    big, mid, fin = N.noise(P, 0.12 / scale, 5), N.noise(P, 0.9 / scale, 7, 0.65), N.noise(P, 6.0 / scale, 6, 0.6); st = N.n('CombineXYZ', {0: N.mul(u, 1.1), 1: N.mul(p.outputs[2], 0.07), 2: 0.0}); drip = N.noise(st, 1.0 / scale, 5, 0.6)
    k = N.mul(N.mul(N.ramp(mid, 0.25, 0.75, 0.55, 1.4), N.ramp(drip, 0.35, 0.65, 0.5, 1.2)), N.ramp(big, 0.3, 0.7, 0.7, 1.25)); c = N.mix(1.0, N.mix(1.0, color, br.outputs[0], 'MULTIPLY'), N.n('CombineColor', {0: k, 1: k, 2: k}), 'MULTIPLY')
    h = N.add(N.mul(br.outputs[1], -1.0), N.add(N.mul(mid, 0.8), N.mul(fin, 0.35)))
    return N.bsdf(c, N.ramp(mid, 0.3, 0.7, 0.5 + 0.35 * (1 - wet), 0.95), bump=h, bump_k=0.8, dist=0.12 * block, spec=0.5)


def emit_mat(name, color, k, sample=False):
    N = Nodes(name); N.t.links.new(N.n('Emission', {'Color': color, 'Strength': k}), N.out.inputs[0]); N.m.cycles.emission_sampling = 'AUTO' if sample else 'NONE'; return N.m


# ------------------------------------------------------------------------------------------------ building blocks for architecture
class Build:
    """boxes, prisms and cones into one mesh with several materials"""
    def __init__(s): s.v, s.f, s.i, s.n = [], [], [], 0
    def put(s, v, f, mat):
        v = np.asarray(v, float); f = [tuple(q) if len(q) == 4 else (*q, q[-1]) for q in f]; s.v.append(v); s.f.append(np.asarray(f) + s.n); s.i += [mat] * len(f); s.n += len(v)
    def prism(s, x, y, z, r0, r1, h, n=8, mat=0, turn=0.0, cap=True, sx=1.0, sy=1.0):
        a = np.arange(n) / n * 2 * math.pi + turn; c, d = np.cos(a), np.sin(a)
        v = [*zip(x + c * r0 * sx, y + d * r0 * sy, np.full(n, z)), *zip(x + c * r1 * sx, y + d * r1 * sy, np.full(n, z + h))]; f = [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)]
        if cap: v += [(x, y, z), (x, y, z + h)]; f += [(2 * n, (k + 1) % n, k) for k in range(n)] + [(2 * n + 1, n + k, n + (k + 1) % n) for k in range(n)]
        s.put(v, f, mat)
    def box(s, x, y, z, w, d, h, yaw=0.0, mat=0, top=1.0):
        c, q = math.cos(yaw), math.sin(yaw); v = []
        for zz, k in ((0, 1.0), (h, top)):
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)): X, Y = a * w / 2 * k, b * d / 2 * k; v.append((x + X * c - Y * q, y + X * q + Y * c, z + zz))
        s.put(v, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7), (3, 2, 1, 0)], mat)
    def mesh(s, name, mats):
        f = np.concatenate([np.asarray(q) for q in s.f]); return mesh4(name, np.concatenate(s.v), f, mats, s.i)


def mesh4(name, v, f, mats, idx):
    """quads and triangles (fourth corner repeated)"""
    m = bpy.data.meshes.new(name); m.from_pydata([tuple(p) for p in v], [], [tuple(q[:3]) if q[2] == q[3] else tuple(q) for q in f.tolist()])
    for x in mats: m.materials.append(x)
    m.polygons.foreach_set('material_index', np.asarray(idx, np.int32)); m.update(); return m


_pine = {}
def pine(seed, dead=False, needle=(.016, .024, .018), snow=0.0, tiers=17, full=1.0, fine=False):
    """a fir, one unit high: every bough a drooping spray of needles, thinner and wilder than a cone"""
    k = (seed, dead, needle, snow, tiers, full, fine)
    if k in _pine: return _pine[k]
    r = np.random.default_rng(seed); v, f, mi, n = [], [], [], 0; lean = r.normal(0, .02, 2)
    for a in range(6):
        t = [(a + j) / 6 * 2 * math.pi for j in (0, 1)]; v += [(math.cos(q) * w + z * lean[0], math.sin(q) * w + z * lean[1], z) for q, w, z in ((t[0], .014, -.03), (t[1], .014, -.03), (t[1], .002, 1), (t[0], .002, 1))]; f.append((n, n + 1, n + 2, n + 3)); mi.append(0); n += 4
    for i in range(tiers):
        h = .10 + .88 * (i / tiers) ** .92; L = (.21 * full * (1 - h) ** .75 + .012) * r.uniform(.75, 1.2); m = max(4, int((9 - 4 * h) * full))
        if dead and r.random() < .35: continue
        for b in range(m):
            a = r.uniform(0, 6.28) if dead else (b + r.uniform(-.3, .3)) / m * 6.283 + i * 2.4; l = L * r.uniform(.6, 1.15); ca, sa = math.cos(a), math.sin(a); segs = 7
            P = [np.array([ca * l * u + h * lean[0], sa * l * u + h * lean[1], h + .05 * l * u - (.42 - .3 * h) * l * u * u * 1.5 + .16 * l * u ** 3]) for u in np.linspace(0, 1, segs)]
            if dead:
                for p, q in zip(P, P[1:]): v += [p + (0, 0, .0016), p - (0, 0, .0016), q - (0, 0, .001), q + (0, 0, .001)]; f.append((n, n + 1, n + 2, n + 3)); mi.append(0); n += 4
                continue
            if fine and not dead: # close by: twigs off the bough, needles all round every twig
                for u in np.linspace(.06, 1, 15):
                    j = min(segs - 2, int(u * (segs - 1))); g_ = u * (segs - 1) - j; s0 = P[j] * (1 - g_) + P[j + 1] * g_; out = (P[j + 1] - P[j]) / np.linalg.norm(P[j + 1] - P[j])
                    for side in (-1, 1):
                        w = l * (.40 * full * (1 - u) ** .8 + .07) * r.uniform(.6, 1.2); d = np.array([-sa * side, ca * side, -.30]) * .75 + out * .75 + r.normal(0, .10, 3); d /= np.linalg.norm(d); c = 13; t_ = np.linspace(.04, 1, c)[:, None]; B_ = s0 + d * t_ * w + np.array([0, 0, -.22 * w]) * t_ * t_
                        e = r.normal(0, 1, (c, 3)); e -= (e @ d)[:, None] * d; e /= np.linalg.norm(e, axis=1)[:, None]; e[:, 2] = e[:, 2] * .55 - .12; tip = B_ + (d * .75 + e * .62) * .0125 * r.uniform(.7, 1.3, (c, 1)); wd = np.cross(d, e); wd = wd / (np.linalg.norm(wd, axis=1)[:, None] + 1e-6) * .0019
                        v += [x for a_, b_, c_ in zip(B_ - wd, B_ + wd, tip) for x in (a_, b_, c_)]; f += [(n + 3 * i_, n + 3 * i_ + 1, n + 3 * i_ + 2, n + 3 * i_ + 2) for i_ in range(c)]; mi += [1] * c; n += 3 * c
                continue
            for j, (p, q) in enumerate(zip(P, P[1:])):
                for side in (-1, 1): # needles hang to both sides, in two teeth per joint
                    for tooth in (0, .5): s0 = p + (q - p) * tooth; s1 = p + (q - p) * (tooth + .55); w = l * (.34 * full * (1 - j / segs) + .08) * r.uniform(.6, 1.2); e = s0 * .3 + s1 * .7 + np.array([-sa * side * w + ca * w * .55, ca * side * w + sa * w * .55, -w * .38]); v += [s0, s1, e]; f.append((n, n + 1, n + 2, n + 2)); mi.append(1); n += 3
    N = Nodes('needles'); g = N.n('NewGeometry', out=None); z = N.n('SeparateXYZ', {0: g.outputs['Normal']}, out=2); o = N.n('ObjectInfo', out=5) if False else N.n('ObjectInfo', out=None).outputs['Random']
    c = N.mix(o, tuple(c * .6 for c in needle), tuple(c * 1.5 for c in needle)); c = N.mix(N.mul(N.ramp(N.math('ABSOLUTE', z), .35, .8), snow), c, (.7, .78, .86)) if snow else c
    _pine[k] = mesh4('pine', np.array(v), np.array(f), [Nodes('bark').bsdf((.018, .013, .010)), N.bsdf(c, .8, spec=.2)], mi); return _pine[k]


# ------------------------------------------------------------------------------------------------ rendering
def camera(at, to, hfov, W, H, shift=(0, 0), near=0.5, far=9000):
    from mathutils import Vector
    c = bpy.data.cameras.new('c'); c.angle = math.radians(hfov); c.clip_start = near; c.clip_end = far; c.shift_x, c.shift_y = shift; o = bpy.data.objects.new('cam', c); o.location = at
    o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y').to_euler(); s = bpy.context.scene; s.collection.objects.link(o); s.camera = o; s.render.resolution_x, s.render.resolution_y = W, H; s.render.resolution_percentage = 100; return o


def sun(direction, color, k, angle=0.6):
    """direction: where the light comes from"""
    from mathutils import Vector
    l = bpy.data.lights.new('sun', 'SUN'); l.color = color; l.energy = k; l.angle = math.radians(angle); o = obj(l); o.rotation_euler = Vector(direction).to_track_quat('Z', 'Y').to_euler(); return o


def lamp(at, color, watts, r=0.5, coll=None):
    l = bpy.data.lights.new('l', 'POINT'); l.color = color; l.energy = watts; l.shadow_soft_size = r; return obj(l, at, coll=coll)


def render(path, samples=32, tile=None, tiles=(1, 1), mist=(0, 2000)):
    """linear RGBA + distance (0..1 over `mist`, averaged over the pixel, so fog has clean edges). One tile = one file"""
    s = bpy.context.scene; s.cycles.samples = samples; vl = s.view_layers[0]; vl.use_pass_mist = vl.use_pass_object_index = True; s.world.mist_settings.start, s.world.mist_settings.depth, s.world.mist_settings.falloff = mist[0], mist[1] - mist[0], 'LINEAR'
    r = s.render; r.use_border = tile is not None; r.use_crop_to_border = tile is not None
    if tile is not None:
        i, j = tile % tiles[0], tile // tiles[0]; r.border_min_x, r.border_max_x = i / tiles[0], (i + 1) / tiles[0]; r.border_max_y, r.border_min_y = 1 - j / tiles[1], 1 - (j + 1) / tiles[1]
    im = r.image_settings
    if hasattr(im, 'media_type'): im.media_type = 'MULTI_LAYER_IMAGE'
    im.file_format = 'OPEN_EXR_MULTILAYER'; im.color_depth = '16'; im.exr_codec = 'ZIP'; r.filepath = path; bpy.ops.render.render(write_still=True)



def render_tiles(path, samples, which, nx, ny, mist):
    """which: 'all' or '3,4,5'; what is already on disk is kept, so a stopped run goes on where it was"""
    bpy.context.scene.render.use_persistent_data = True # or every tile builds the whole scene again
    for t in range(nx * ny) if which == 'all' else map(int, which.split(',')):
        f = path.replace('.exr', f'-{t}.exr')
        if os.path.exists(f): continue
        render(f + '.part.exr', samples, t, (nx, ny), mist); os.replace(f + '.part.exr', f); print('tile', t, flush=True)
