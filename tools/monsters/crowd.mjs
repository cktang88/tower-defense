// Crowd bodies built by hand. A simplifier that cuts a sculpt to 170 triangles melts head, ears, cloth and blade into one
// folded paper shape; here every part is a clear shape of its own with a hard colour border, on the sculpt's own skeleton.
// The recipes are in crowd/<kind>.mjs; blades, shafts and clubs stay those of the sculpt (build.mjs calls dress()).
// To refresh a model after a change to its recipe, without sculpting again:
//   node tools/monsters/crowd.mjs goblin...
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { rawAccessor, readGlb, writeGlb } from '../horde/glb.mjs';
import { paintCrowd } from './crowd-paint.mjs';

const HERE = import.meta.dirname, N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const rgb = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];

/** a kit bit nobody carries: it marks what a recipe made, so that the next dressing takes all of it off again */
const OWN = 64;

/** collects shapes; `at(name)` is a joint's place in the bind pose */
export class Crowd {
  constructor(joints, far) { this.j = joints; this.far = far; this.v = []; this.ix = []; this.opt = {}; this.charts = []; this.now = null; }
  at(name) { return this.j.find((q) => q.name === name).pos; }
  bone(name) { const i = this.j.findIndex((q) => q.name === name); if (i < 0) throw new Error(`no joint ${name}`); return i; }
  /** a new patch of the painted picture, w by h metres; `how`: taken from the sculpt, or a pattern (crowd-paint.mjs) */
  patch(w, h, bone, how) { this.now = this.charts.length; this.charts.push({ w: Math.max(w, 1e-3), h: Math.max(h, 1e-3), how: this.opt.how ?? how, bald: this.opt.bald, k: (bone === 'Head' ? 1.9 : /thigh|calf|foot|shin/.test(bone) ? 0.7 : 1) * (this.opt.kit ? 0.7 : 1) * (this.far ? 0.5 : 1) }); return this.now; }
  /** a corner with its place on the patch */
  spot(id, u, v) { const q = this.v[id]; q.at = this.now; q.u = u; q.w = v; return id; }
  /** settings of the next shapes: rough, metal, glow, kit (bit mask), how (paint: sculpt, cloth, iron, wood, fur), bald (leave the sculpt's hair off: the recipe has its own) */
  set(o) { this.opt = o; return this; }
  vert(p, n, bone, hex, k = 1) { const o = this.opt; this.v.push({ p, n: unit(n), b: this.bone(bone), c: rgb(hex).map((c) => Math.min(255, Math.round(c * k))), m: [o.rough ?? 0.7, o.metal ?? 0, o.glow ? 1 : 0], kit: o.kit ? 10 + (o.kit | OWN) : 0, run: this.charts.length, how: o.how }); return this.v.length - 1; }
  /** a triangle turned to face the way its corners' normals do */
  tri(a, b, c) { const V = this.v, f = cross(sub(V[b].p, V[a].p), sub(V[c].p, V[a].p)); if (Math.hypot(...f) < 1e-9) return; const s = dot(f, V[a].n) + dot(f, V[b].n) + dot(f, V[c].n); this.ix.push(...(s >= 0 ? [a, b, c] : [a, c, b])); }
  /** rings along a path: { p, r: [wide, deep], bone, hex, k }; `up` is where the first corner points; ends close unless open */
  tube(rings, sides, up = [0, 1, 0], { open = 0, turn = 0 } = {}) {
    const loops = [], at = [0]; for (let i = 1; i < rings.length; i++) at.push(at[i - 1] + Math.hypot(...sub(rings[i].p, rings[i - 1].p)));
    const wide = Math.max(...rings.map((q) => (q.r[0] + q.r[1]) * Math.PI)); this.patch(wide, at[at.length - 1], rings[rings.length >> 1].bone, 'sculpt');
    rings.forEach((q, i) => {
      const d = unit(sub(rings[Math.min(i + 1, rings.length - 1)].p, rings[Math.max(i - 1, 0)].p)), s = unit(cross(up, d)), u = cross(d, s);
      const loop = Array.from({ length: sides + 1 }, (_, k) => { const a = ((k + turn) / sides) * Math.PI * 2, c = Math.cos(a), w = Math.sin(a); return [0, 1, 2].map((e) => u[e] * c * q.r[1] + s[e] * w * q.r[0]); });
      loops.push({ q, d, loop });
    });
    let last = null; const caps = [];
    loops.forEach((l, i) => {
      const { q } = l, put = (hex) => l.loop.map((o, k) => this.spot(this.vert(o.map((v, e) => v + q.p[e]), o.map((v, e) => v + l.d[e] * 0.0001), q.bone, hex, q.k ?? 1), (k / sides) * wide, at[i]));
      const mine = put(last?.hex ?? q.hex); // a ring wears the colour of the stretch before it, and again that of the next: a hard border
      if (last) for (let k = 0; k < sides; k++) { const n = k + 1; this.tri(last.ids[k], last.ids[n], mine[k]); this.tri(last.ids[n], mine[n], mine[k]); }
      last = { ids: q.hex === (last?.hex ?? q.hex) ? mine : put(q.hex), hex: q.hex };
      if ((i === 0 && !(open & 1)) || (i === loops.length - 1 && !(open & 2))) caps.push([l, i ? 1 : -1]);
    });
    // a closed end is a low dome on a round patch of its own
    for (const [{ q, d, loop }, side] of caps) {
      const R = Math.max(...q.r), out = d.map((v) => v * side), hex = q.hex; this.patch(R * 2, R * 2, q.bone, this.opt.bald ? 'leather' : 'sculpt'); // on a bald head the sculpt has only hair and fur here
      const mid = this.spot(this.vert(q.p.map((v, e) => v + out[e] * Math.min(...q.r) * 0.4), out, q.bone, hex, q.k ?? 1), R, R);
      const rim = loop.slice(0, sides).map((o, k) => { const a = (k / sides) * Math.PI * 2; return this.spot(this.vert(o.map((v, e) => v + q.p[e]), unit(o).map((v, e) => v * 0.7 + out[e]), q.bone, hex, q.k ?? 1), R + Math.sin(a) * R, R + Math.cos(a) * R); });
      rim.forEach((v, k) => this.tri(mid, v, rim[(k + 1) % sides]));
    }
  }
  /** a spike: a base polygon and a tip */
  spike(base, tip, bone, hex, tipHex = hex, k = 1) {
    const mid = [0, 1, 2].map((e) => base.reduce((s, p) => s + p[e], 0) / base.length);
    const long = Math.max(...base.map((p) => Math.hypot(...sub(tip, p)))), girth = base.reduce((s, p, i) => s + Math.hypot(...sub(base[(i + 1) % base.length], p)), 0); this.patch(girth * 0.8, long, bone, this.opt.metal ? 'iron' : 'sculpt');
    const g = (girth * 0.8) / base.length;
    base.forEach((p, i) => { const q = base[(i + 1) % base.length], n = cross(sub(q, p), sub(tip, p)), out = [0, 1, 2].map((e) => (p[e] + q[e]) / 2 - mid[e]), f = dot(n, out) < 0 ? n.map((c) => -c) : n; this.tri(this.spot(this.vert(p, f, bone, hex, k), g * i, 0), this.spot(this.vert(q, f, bone, hex, k), g * (i + 1), 0), this.spot(this.vert(tip, f, bone, tipHex, k), g * (i + 0.5), long)); });
  }
  /** a sheet of points [row][column], one side or both; `round` bends its light over from side to side, as if it lay on a back */
  sheet(rows, facing, bones, hex, { both = false, fade = 1, round = 0 } = {}) {
    const len = (r) => r.slice(1).reduce((s, p, k) => s + Math.hypot(...sub(p, r[k])), 0), W = Math.max(...rows.map(len)), L = len(rows.map((r) => r[r.length >> 1])); this.patch(W, L, bones[0], bones[0] === 'Head' ? 'sculpt' : 'cloth');
    for (const s of both ? [1, -1] : [1]) {
      const ids = rows.map((r, i) => r.map((p, k) => this.spot(this.vert(p, facing.map((c, e) => (c + (e === 0 ? (k / (r.length - 1) - 0.5) * 2 * round * (r[r.length - 1][0] > r[0][0] ? 1 : -1) : 0)) * s), bones[Math.min(i, bones.length - 1)], hex, 1 - ((1 - fade) * i) / (rows.length - 1)), (k / (r.length - 1)) * W, (i / (rows.length - 1)) * L)));
      for (let i = 0; i + 1 < ids.length; i++) for (let k = 0; k + 1 < ids[i].length; k++) { this.tri(ids[i][k], ids[i][k + 1], ids[i + 1][k]); this.tri(ids[i][k + 1], ids[i + 1][k + 1], ids[i + 1][k]); }
    }
  }
}

const own = async (kind) => { const f = path.join(HERE, 'crowd', `${kind}.mjs`); return fs.existsSync(f) ? import(pathToFileURL(f).href) : null; };

/** the crowd or far mesh of a kind with its body replaced by the recipe's; null when the kind has no recipe */
export async function dress(kind, mesh, joints, far, again = false) {
  const recipe = await own(kind);
  if (!recipe) return mesh;
  const A = mesh.attributes, kit = A._VARIANT.array, kn = N[A._VARIANT.type], keep = [], ix = mesh.indices, mine = new Set(recipe.kits ?? []);
  for (let t = 0; t < ix.length; t += 3) { const k = kit[ix[t] * kn]; if (k >= 10 && !((k - 10) & OWN) && !mine.has(k - 10)) keep.push(ix[t], ix[t + 1], ix[t + 2]); }
  const c = new Crowd(joints, far); recipe.default(c);
  const map = new Map(); for (const i of keep) if (!map.has(i)) map.set(i, map.size);
  const n = map.size + c.v.length, attributes = {};
  for (const [name, a] of Object.entries(A)) { const w = N[a.type], o = new a.array.constructor(n * w); for (const [i, to] of map) for (let e = 0; e < w; e++) o[to * w + e] = a.array[i * w + e]; attributes[name] = { ...a, array: o }; }
  const grow = recipe.weapon && !again ? recipe.weapon(c) : null; // a crowd weapon is drawn larger, about the fist
  if (grow) for (const [, to] of map) { const C = attributes.COLOR_0.array, metal = attributes._MAT.array[to * 4 + 1] > 90; if (metal) for (let e = 0; e < 3; e++) C[to * 4 + e] = Math.min(255, C[to * 4 + e] * (grow.shine ?? 1)); }
  if (grow) { // ... and turned so that it stands up while the foe walks and runs
    const P = attributes.POSITION.array, Q = attributes.NORMAL.array, V = attributes._VARIANT.array, byKit = new Map();
    for (const [, to] of map) { const k = V[to * kn]; if (!byKit.has(k)) byKit.set(k, []); byKit.get(k).push(to); }
    for (const ids of byKit.values()) {
      const rel = (i) => sub([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], grow.about), tip = ids.reduce((b, i) => (Math.hypot(...rel(i)) > Math.hypot(...rel(b)) ? i : b)), a = unit(rel(tip)), b = unit(grow.up), ax = cross(a, b), c0 = dot(a, b);
      const turn = (v) => { const x = cross(ax, v), k = dot(ax, v) / (1 + c0); return v.map((q, e) => q * c0 + x[e] + ax[e] * k); };
      for (const i of ids) { P.set(turn(rel(i)).map((q, e) => grow.about[e] + q * grow.by), i * 3); Q.set(turn([Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2]]), i * 3); }
    }
  }
  c.v.forEach((v, i) => {
    const o = map.size + i; attributes.POSITION.array.set(v.p, o * 3); attributes.NORMAL.array.set(v.n, o * 3);
    attributes.COLOR_0.array.set(v.c, o * 4); attributes._MAT.array.set(v.m.map((m) => Math.round(m * 255)), o * 4);
    attributes.JOINTS_0.array[o * 4] = v.b; attributes.WEIGHTS_0.array[o * 4] = 255; attributes._VARIANT.array[o * kn] = v.kit;
  });
  delete attributes.TEXCOORD_0;
  const out = { name: mesh.name, attributes, indices: Uint16Array.from([...keep.map((i) => map.get(i)), ...c.ix.map((i) => i + map.size)]) };
  return { ...out, skin: unroll(out, c, map.size, kn) };
}

/** what has no patch yet (weapons of the sculpt, single triangles) is laid flat along its longest side, one patch for each gear kit and side */
function unroll(mesh, c, kept, kn) {
  const A = mesh.attributes, P = A.POSITION.array, Q = A.NORMAL.array, V = A._VARIANT.array, M = A._MAT.array, n = P.length / 3, corner = Array.from({ length: n }, (_, i) => { const q = c.v[i - kept]; return q && q.at !== undefined ? { c: q.at, u: q.u, v: q.w } : null; });
  const loose = new Map(), at = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], ix = mesh.indices;
  for (let t = 0; t < ix.length; t += 3) if (!corner[ix[t]]) for (let e = 0; e < 3; e++) { const i = ix[t + e], own = i >= kept, k = own ? `o${c.v[i - kept].run}` : `k${V[i * kn]}`; if (!loose.has(k)) loose.set(k, new Set()); loose.get(k).add(i); }
  for (const set of loose.values()) {
    const ids = [...set], own = ids[0] >= kept, mid = [0, 1, 2].map((e) => ids.reduce((s, i) => s + P[i * 3 + e], 0) / ids.length), sum = [0, 1, 2].map((e) => ids.reduce((s, i) => s + Q[i * 3 + e], 0));
    const end = ids.reduce((b, i) => (Math.hypot(...sub(at(i), mid)) > Math.hypot(...sub(at(b), mid)) ? i : b)), a = unit(sub(at(end), mid)); // the long way
    const off = ids.map((i) => { const r = sub(at(i), mid), k = dot(r, a); return r.map((v, e) => v - a[e] * k); }), w = off.reduce((b, r) => (Math.hypot(...r) > Math.hypot(...b) ? r : b)), b0 = Math.hypot(...sum) > ids.length * 0.4 ? cross(unit(sum), a) : w, b = unit(b0);
    const face = cross(a, b), dirs = [1, -1].map((s) => ids.filter((i) => (dot([Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2]], face) >= 0 ? 1 : -1) === s)).filter((q) => q.length);
    const us = ids.map((i) => dot(sub(at(i), mid), b)), vs = ids.map((i) => dot(sub(at(i), mid), a)), u0 = Math.min(...us), v0 = Math.min(...vs), W = Math.max(...us) - u0, L = Math.max(...vs) - v0;
    // the two sides of a blade share one patch: they are the same
    const metal = ids.filter((i) => M[i * 4 + 1] > 90).length > ids.length * 0.4, first = own ? c.v[ids[0] - kept] : null; c.opt = { kit: own ? first.kit : 1 };
    const id = c.patch(W, L, own ? c.j[first.b].name : 'hand_r', own ? first.how ?? (metal ? 'iron' : 'fur') : metal ? 'iron' : 'wood');
    void dirs; ids.forEach((i, k) => { corner[i] = { c: id, u: us[k] - u0, v: vs[k] - v0 }; });
  }
  return { charts: c.charts, corner: corner.map((q) => q ?? { c: 0, u: 0, v: 0 }) };
}

/** the crowd and far mesh of a kind, dressed, with the picture painted for both (null: no recipe) */
export async function finish(kind, crowd, far, joints, again = false) {
  const m = [await dress(kind, crowd, joints, false, again), await dress(kind, far, joints, true, again)];
  if (!m[0].skin) return { meshes: m, picture: null };
  const picture = await paintCrowd(kind, m.map((mesh) => ({ mesh, ...mesh.skin })), JSON.parse(fs.readFileSync(path.join(HERE, 'rigs', `${kind}.json`))).height, joints);
  return { meshes: m.map(({ skin, ...mesh }) => mesh), picture };
}

/** not awaited at the top level: the painter imports build.mjs, which imports this file */
async function refresh(kinds) {
  for (const kind of kinds) {
    const file = path.resolve(HERE, `../../public/assets/models/horde/${kind}.glb`), g = readGlb(file), J = g.json, joints = JSON.parse(fs.readFileSync(path.join(HERE, 'rigs', `${kind}.json`))).joints;
    const raw = (i) => rawAccessor(g, i);
    const m = J.meshes.map((q) => ({ name: q.name, attributes: Object.fromEntries(Object.entries(q.primitives[0].attributes).map(([k, i]) => [k, raw(i)])), indices: raw(q.primitives[0].indices).array })), was = m.map((q) => q.indices.length / 3);
    const { meshes, picture } = await finish(kind, m[1], m[2], joints, J.extras.dressed), out = [m[0], ...meshes];
    writeGlb(file, out, { ...J.extras, dressed: true }, picture); console.log(kind, 'triangles', was.join(' '), '->', out.map((q) => q.indices.length / 3).join(' '), `${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) refresh(process.argv.slice(2));
