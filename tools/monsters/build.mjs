// Sculpted horde monsters -> public/assets/models/horde/<kind>.glb + tools/monsters/rigs/<kind>.json
//
//   node --import tsx tools/monsters/build.mjs [kind ...]
//
// Per type (tools/monsters/types/<kind>.mjs): an adult humanoid rig (UAL joint names) and SDF parts.
// Each part is polygonised (surface nets), skin weights come from the primitives' bones blended through
// the smooth unions and then Laplacian-smoothed over the surface, the merged mesh is decimated to LOD0 and
// LOD1 (meshoptimizer, colour/normal aware), and the kept vertices are painted: material paint, baked AO
// from the whole model's distance field, cavity dirt / edge wear from the field's curvature, a dark-feet to
// light-shoulders gradient and noise mottling. Output layout matches tools/horde/bake-models.mjs, so
// src/render/horde/skinned.ts loads it unchanged; joint indices follow the rig json (= anim manifest order).
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MeshoptSimplifier } from 'meshoptimizer';
import { farMesh } from './far.mjs';
import { finish } from './crowd.mjs';
import { order } from './order.mjs';
import { polygonise, adjacency, smoothWeights } from './mesh.mjs';
import { fbm, clamp, smooth, eul, mv, hexLin, sub, norm, frameY } from './sdf.mjs';
import { writeGlb } from '../horde/glb.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT = process.env.MONSTER_OUT ?? path.join(ROOT, 'public/assets/models/horde');
const RIGS = path.join(HERE, 'rigs');
export const KINDS = ['goblin', 'orc', 'skeleton', 'imp', 'ogre', 'burrower', 'shaman', 'boss', 'wraith', 'juggernaut'];

/** the player's own people: sculpted the same way, kept with the units, animated by tools/anim/militia.mjs */
export const FRIENDS = ['militia'];

/** opt.hero: the close-up sculpt (extra lids, lips and folds on the face; see hero.mjs) */
export async function loadType(kind, opt = {}) {
  const mod = await import(pathToFileURL(path.join(HERE, 'types', `${kind}.mjs`)).href);
  return mod.default(opt);
}

/** Polygonise every part of a type and smooth its skin weights over the dense surface. */
export function denseParts(T, kind, voxel) {
  const parts = [];
  for (const part of T.parts) {
    const vx = part.o.voxel ?? voxel;
    const m = polygonise(part, vx);
    const nv = m.pos.length / 3;
    if (!nv) { console.warn(`${kind}/${part.name}: empty`); continue; }
    const boneSet = new Map();
    const A = [];
    for (let v = 0; v < nv; v++) {
      const a = part.attrs(m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]);
      for (const b of a.bones.keys()) if (!boneSet.has(b)) boneSet.set(b, boneSet.size);
      A.push(a);
    }
    const nb = boneSet.size;
    const W = new Float32Array(nv * nb);
    A.forEach((a, v) => { let s = 0; for (const [b, w] of a.bones) { W[v * nb + boneSet.get(b)] += w; s += w; } if (s > 0) for (let c = 0; c < nb; c++) W[v * nb + c] /= s; });
    if (nb > 1 && (part.o.smooth ?? 20) > 0) smoothWeights(W, nv, nb, adjacency(nv, m.idx), part.o.smooth ?? 20);
    parts.push({ part, m, A, W, boneNames: [...boneSet.keys()], nb, voxel: vx });
  }
  return parts;
}

/** Append the four-sided bars of a part's `bar` shafts to its dense mesh. Returns { from: first bar vertex, idx, on(v) } or null. */
function addBars(p) {
  const bars = p.part.prims.filter((q) => q.bar), blades = p.part.prims.filter((q) => q.plate), plates = [...blades.map((q) => q.plate), ...(p.part.o.crowd ?? [])];
  if (!bars.length && !plates.length) return null;
  const rest = p.part.prims.filter((q) => !q.bar && !q.plate && q.op === 'add'), from = p.m.pos.length / 3, dense = p.m.pos, pos = [], nrm = [], idx = [], W = [];
  for (const q of bars) {
    const [a, b] = q.axis, R = frameY(sub(b, a), [0.3, 1, 0.2]), o = from + pos.length / 3, h = (q.bar / 2) * Math.SQRT2;
    for (const e of [a, b]) for (let i = 0; i < 4; i++) {
      const u = Math.cos((i * Math.PI) / 2), v = Math.sin((i * Math.PI) / 2), n = [0, 1, 2].map((c) => R[c * 3] * u + R[c * 3 + 2] * v);
      pos.push(...n.map((x, c) => e[c] + x * h)); nrm.push(...n);
      p.A.push({ bones: new Map([[q.bone, 1]]), mats: new Map([[q.mat, 1]]), kit: q.kit });
      for (const name of p.boneNames) W.push(name === q.bone ? 1 : 0);
    }
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; idx.push(o + i, o + 4 + i, o + 4 + j, o + i, o + 4 + j, o + j); }
  }
  const first = from + pos.length / 3; // plates start here: a fan round each middle, front and back
  for (const q of plates) {
    const n = norm(sub(q.hubs[0], q.hubs[1])), mid = q.hubs[0].map((v, c) => (v + q.hubs[1][c]) / 2), N = q.pts.length;
    q.hubs.forEach((hub, side) => {
      const o = from + pos.length / 3, s = side ? -1 : 1;
      [hub, ...q.pts].forEach((v, i) => {
        const out = i ? norm(sub(v, mid)) : [0, 0, 0]; pos.push(...v); nrm.push(...norm(n.map((x, c) => x * s + out[c] * 0.35)));
        p.A.push({ bones: new Map([[q.bone, 1]]), mats: new Map([[i ? q.mats[i - 1] : q.hubMat, 1]]), kit: q.kit });
        for (const name of p.boneNames) W.push(name === q.bone ? 1 : 0);
      });
      for (let i = 0; i < N; i++) idx.push(o, o + 1 + i, o + 1 + ((i + 1) % N));
    });
  }
  p.m.pos = Float32Array.from([...p.m.pos, ...pos]); p.m.nrm = Float32Array.from([...p.m.nrm, ...nrm]); p.W = Float32Array.from([...p.W, ...W]);
  // front faces look away from the axis
  for (let t = 0; t < idx.length; t += 3) {
    const [A, B, C] = [0, 1, 2].map((k) => [0, 1, 2].map((c) => p.m.pos[idx[t + k] * 3 + c])), u = sub(B, A), v = sub(C, A);
    const f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], n = [0, 1, 2].map((c) => p.m.nrm[idx[t] * 3 + c] + p.m.nrm[idx[t + 1] * 3 + c] + p.m.nrm[idx[t + 2] * 3 + c]);
    if (f[0] * n[0] + f[1] * n[1] + f[2] * n[2] < 0) [idx[t + 1], idx[t + 2]] = [idx[t + 2], idx[t + 1]];
  }
  const near = (list, v) => Math.min(...list.map((q) => q.dist(dense[v * 3], dense[v * 3 + 1], dense[v * 3 + 2])));
  if (p.part.o.crowd) return { from, first, idx, on: () => true };
  return { from, first, idx, on: (v) => near([...bars, ...blades], v) < (rest.length ? near(rest, v) : 1e9) };
}

/** Build one type: returns { lod0: {pos,nrm,col,mat,joints,weights,variant,idx}, lod1idx, rig, height, stats } */
export async function buildType(kind, opt = {}) {
  const t0 = performance.now();
  const T = await loadType(kind);
  const rig = T.rig;
  const jointIndex = new Map(rig.map((j, i) => [j.name, i]));
  const voxel = opt.voxel ?? T.voxel;
  // ---------------- polygonise every part, attributes on the dense mesh
  const parts = denseParts(T, kind, voxel);
  // ---------------- decimate each part on its own (merged decimation of overlapping parts trips meshopt),
  // with LOD budgets shared by dense surface size (weighted by the part's `share`, default 1)
  await MeshoptSimplifier.ready;
  const wts = parts.map((p) => Math.pow(p.m.idx.length / 3, 0.85) * (p.part.o.share ?? 1));
  const wsum = wts.reduce((x, y) => x + y, 0);
  // LOD1 is the crowd LOD: the body silhouette gets most of it, gear and (mutually exclusive) kit weapons less
  const wts1 = parts.map((p, i) => Math.pow(p.m.idx.length / 3, 0.85) * (p.part.o.share1 ?? (i === 0 ? 1 : 0.45 * (p.part.o.share ?? 1))));
  const wsum1 = wts1.reduce((x, y) => x + y, 0);
  const bars = parts.map(addBars);
  let NV = 0;
  const offs = parts.map((p) => { const o = NV; NV += p.m.pos.length / 3; return o; });
  const pos = new Float32Array(NV * 3), nrm = new Float32Array(NV * 3);
  const owner = new Uint16Array(NV), local = new Uint32Array(NV);
  const L0 = [], L1 = [];
  parts.forEach((p, pi) => {
    const nv = p.m.pos.length / 3, o = offs[pi];
    pos.set(p.m.pos, o * 3); nrm.set(p.m.nrm, o * 3);
    for (let v = 0; v < nv; v++) { owner[o + v] = pi; local[o + v] = v; }
    const attr = new Float32Array(nv * 6);
    for (let v = 0; v < nv; v++) {
      const c = baseColour(p.A[v], p.m.pos[v * 3], p.m.pos[v * 3 + 1], p.m.pos[v * 3 + 2]).col;
      for (let q = 0; q < 3; q++) { attr[v * 6 + q] = p.m.nrm[v * 3 + q]; attr[v * 6 + 3 + q] = Math.sqrt(c[q]); }
    }
    const t0 = Math.max(24, Math.round((T.lod0 * wts[pi]) / wsum)), bar = bars[pi], t1 = Math.max(12, Math.round((T.lod1 * wts1[pi]) / wsum1) - (bar ? bar.idx.length / 3 : 0));
    const s0 = MeshoptSimplifier.simplifyWithAttributes(p.m.idx, p.m.pos, 3, attr, 6, [0.4, 0.4, 0.4, 0.6, 0.6, 0.6], null, t0 * 3, 1.0, [])[0];
    const src1 = bar ? s0.filter((_, i) => { const t = i - (i % 3); return !(bar.on(s0[t]) && bar.on(s0[t + 1]) && bar.on(s0[t + 2])); }) : s0; // the crowd meshes leave the shaft out
    let s1 = !src1.length ? src1 : MeshoptSimplifier.simplifyWithAttributes(src1, p.m.pos, 3, attr, 6, [0.1, 0.1, 0.1, 0.15, 0.15, 0.15], null, Math.min(t1 * 3, src1.length), 1.0, [])[0];
    // guard: a LOD1 that lost most of the part's extent (meshopt can collapse thin regions) falls back to sloppy
    const ext = (ix) => { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const i of ix) for (let c = 0; c < 3; c++) { const v = p.m.pos[i * 3 + c]; if (v < b[c]) b[c] = v; if (v > b[c + 3]) b[c + 3] = v; } return b[4] - b[1] + b[3] - b[0]; };
    const area = (ix) => { let a = 0; for (let t = 0; t < ix.length; t += 3) { const A = ix[t] * 3, B = ix[t + 1] * 3, C = ix[t + 2] * 3; const ux = p.m.pos[B] - p.m.pos[A], uy = p.m.pos[B + 1] - p.m.pos[A + 1], uz = p.m.pos[B + 2] - p.m.pos[A + 2], vx = p.m.pos[C] - p.m.pos[A], vy = p.m.pos[C + 1] - p.m.pos[A + 1], vz = p.m.pos[C + 2] - p.m.pos[A + 2]; a += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * 0.5; } return a; };
    const a0 = area(src1);
    if (src1.length && (area(s1) < a0 * 0.75 || ext(s1) < ext(src1) * 0.85)) s1 = MeshoptSimplifier.simplifySloppy(src1, p.m.pos, 3, null, Math.min(t1 * 3, src1.length), 1.0)[0];
    if (process.env.LODDBG) console.log(p.part.name, 'area', (area(s1) / a0).toFixed(2));
    if (s1.length / 3 > t1 * 1.3) s1 = MeshoptSimplifier.simplifySloppy(src1, p.m.pos, 3, null, Math.min(t1 * 3, src1.length), 1.0)[0];
    for (const i of s0) L0.push(i + o);
    for (const i of s1) L1.push(i + o);
    if (bar) for (const i of bar.idx) L1.push(i + o);
    if (process.env.LODDBG) console.log(p.part.name, "dense", p.m.idx.length / 3, "t0", t0, "s0", s0.length / 3, "t1", t1, "s1", s1.length / 3);
  });
  const lod0 = Uint32Array.from(L0), lod1 = Uint32Array.from(L1);
  // ---------------- compact the kept vertices
  const remap = new Int32Array(NV).fill(-1); let n = 0;
  for (const i of lod0) if (remap[i] < 0) remap[i] = n++;
  for (const i of lod1) if (remap[i] < 0) remap[i] = n++;
  const keep = new Uint32Array(n);
  for (let v = 0; v < NV; v++) if (remap[v] >= 0) keep[remap[v]] = v;
  // ---------------- paint + skin the kept vertices
  const H = T.height;
  const field = (x, y, z) => { let d = 1e9; for (const p of parts) d = Math.min(d, p.part.dist(x, y, z)); return d; };
  const out = {
    pos: new Float32Array(n * 3), nrm: new Float32Array(n * 3), col: new Float32Array(n * 3), mat: new Float32Array(n * 3),
    joints: new Uint8Array(n * 4), weights: new Float32Array(n * 4), variant: new Float32Array(n), fat1: new Float32Array(n), bar: new Uint8Array(n),
  };
  for (let k = 0; k < n; k++) {
    const v = keep[k], p = parts[owner[v]], lv = local[v];
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    const nx = nrm[v * 3], ny = nrm[v * 3 + 1], nz = nrm[v * 3 + 2];
    out.pos.set([x, y, z], k * 3); out.nrm.set([nx, ny, nz], k * 3);
    const a = p.A[lv];
    const bc = baseColour(a, x, y, z);
    // AO from the whole model's field (other parts shadow this one too)
    const e = Math.max(p.voxel, H * 0.004);
    let occ = 0, wsum = 0;
    for (let s = 1; s <= 5; s++) {
      const hh = e * 1.6 * s * s * 0.5 + e;
      const d = field(x + nx * hh, y + ny * hh, z + nz * hh);
      const w = 1 / s;
      occ += w * clamp((hh - d) / hh, 0, 1); wsum += w;
    }
    const ao = clamp(1 - (occ / wsum) * 1.35, 0, 1);
    // curvature of this part's field (Laplacian): + convex, - concave
    const hc = e * 2.5;
    const d0 = p.part.dist(x, y, z);
    const lap = (p.part.dist(x + hc, y, z) + p.part.dist(x - hc, y, z) + p.part.dist(x, y + hc, z) + p.part.dist(x, y - hc, z) + p.part.dist(x, y, z + hc) + p.part.dist(x, y, z - hc) - 6 * d0) / hc;
    // detail pass: stronger curvature response so creases, knuckles and plate edges read in the paint
    const convex = clamp(lap * 2.0, 0, 1), cavity = clamp(-lap * 2.4, 0, 1); // round 5: stronger so creases read at game zoom
    let [r, g, b] = bc.col;
    // mottling (hand-painted value breakup)
    // two-scale breakup: broad mottling plus a finer blotch layer (skin, hide, cloth); metals keep the broad one
    const org = bc.metal > 0.3 ? 0 : 1;
    const mt = 1 + bc.mottle * (1 + org) * fbm(x * 9 / H * 1.1, y * 9 / H * 1.1, z * 9 / H * 1.1, 2)
      + org * bc.mottle * (1.3 * fbm(x * 22 / H + 7, y * 22 / H, z * 22 / H, 2) + 0.9 * fbm(x * 45 / H, y * 45 / H, z * 45 / H, 2));
    r *= mt; g *= mt; b *= mt;
    // cavity dirt (warm dark) and edge wear (lighter, desaturated; bright bare metal on metals)
    const dk = cavity * bc.dirt;
    const dkk = Math.min(dk, 0.85); r = r * (1 - dkk * 0.72) + 0.02 * dkk; g = g * (1 - dkk * 0.75) + 0.015 * dkk; b = b * (1 - dkk * 0.78) + 0.01 * dkk;
    if (T.cavCool && org) { const cc = Math.min(cavity, 1) * 0.5 * T.cavCool; r = r * (1 - cc) + 0.03 * cc; g = g * (1 - cc) + 0.045 * cc; b = b * (1 - cc) + 0.075 * cc; } // cool crease shadow
    {
      const ws = p.W, nb = p.nb; let w1 = 0, w2 = 0, n1 = '', n2 = '';
      for (let c = 0; c < nb; c++) { const w = ws[lv * nb + c]; if (w > w1) { w2 = w1; n2 = n1; w1 = w; n1 = p.boneNames[c]; } else if (w > w2) { w2 = w; n2 = p.boneNames[c]; } }
      const limb = /calf|lowerarm|upperarm|thigh|hand|foot|ball|finger|index|middle|ring|pinky|thumb/;
      if (org && limb.test(n1) && limb.test(n2) && (T.creases ?? 1) > 0) {
        const cr = smooth(0.18, 0.45, w2) * (T.creases ?? 1);
        r *= 1 - 0.38 * cr; g *= 1 - 0.4 * cr; b *= 1 - 0.36 * cr;
      }
    }
    if (!p.part.o.pose && !p.part.prims.some((q) => q.kit) && !(bc.emis > 0)) { const ws = p.W, nb = p.nb; let o = 0, sum = 0; for (let c = 0; c < nb; c++) { const w = ws[lv * nb + c]; o += w * order(kind, p.boneNames[c]); sum += w; } if (sum > 0) { o /= sum; r *= o; g *= o; b *= o; } }
    const wk = Math.min(convex * bc.wear, 0.75); // capped: strong edge wear turned whole dark plates silver
    const lum = 0.3 * r + 0.55 * g + 0.15 * b;
    const lift = bc.metal > 0.3 ? 0.5 : 0.22;
    r += (lum * 0.6 + lift * 0.4 - r * 0.2) * wk; g += (lum * 0.6 + lift * 0.4 - g * 0.2) * wk; b += (lum * 0.6 + lift * 0.38 - b * 0.2) * wk;
    // baked AO (multi-bounce-ish: tinted by the albedo) and top-light gradient (dark feet, light shoulders)
    const aoK = 0.25 + 0.75 * ao;
    const gLo = Math.min(T.gradLo ?? 0.55, 0.45), gHi = Math.max(T.gradHi ?? 1.2, 1.25); // wider dark-feet / light-shoulders read
    const grad = gLo + (gHi - gLo) * smooth(0.02 * H, (T.gradTop ?? 0.85) * H, y);
    const up = 1 + 0.12 * clamp(ny, 0, 1); // top-facing surfaces a touch lighter (sky-lit paint)
    const k2 = aoK * grad * up;
    r *= k2 * (0.85 + 0.15 * aoK); g *= k2; b *= k2 * (0.95 + 0.05 * aoK);
    // T.mass: one light shape on top of a dark one, so a single unit reads as a clean form from above in a packed crowd.
    // { y: [lo, hi], z: forward weight, top, bottom: value scale, tint: [hex, amount], gear: value scale of non-body parts }
    if (T.mass && bc.emis <= 0) {
      const m = T.mass, t = smooth(m.y[0], m.y[1], y + (m.z ?? 0) * z), bodyish = !m.gear || (a.mats.size && [...a.mats].reduce((s, [q, w]) => s + (m.body.test(q.id) ? w : 0), 0) > 0.5);
      if (bodyish) {
        const c0 = hexLin(m.tint[0]), k = m.bottom + (m.top - m.bottom) * t, q = m.tint[1] * t, l = clamp((0.3 * r + 0.59 * g + 0.11 * b) / (0.3 * c0[0] + 0.59 * c0[1] + 0.11 * c0[2]), 0.62, 1.15); // calmer paint: the tint keeps the shading, not the speckle
        r = (r + (c0[0] * l - r) * q) * k; g = (g + (c0[1] * l - g) * q) * k; b = (b + (c0[2] * l - b) * q) * k;
      } else { r *= m.gear; g *= m.gear; b *= m.gear; }
    }
    if (bc.emis > 0) { r = bc.col[0]; g = bc.col[1]; b = bc.col[2]; }
    out.col.set([clamp(r, 0, 1), clamp(g, 0, 1), clamp(b, 0, 1)], k * 3);
    out.mat.set([bc.rough, bc.metal, bc.emis], k * 3);
    // skin weights: top 4 of the smoothed dense row
    const row = [];
    for (let c = 0; c < p.nb; c++) row.push([p.W[lv * p.nb + c], p.boneNames[c]]);
    row.sort((A, B) => B[0] - A[0]);
    let s = 0;
    for (let q = 0; q < 4; q++) if (row[q]) s += row[q][0];
    for (let q = 0; q < 4; q++) {
      const [w, name] = row[q] ?? [0, 'root'];
      const j = jointIndex.get(name);
      if (j === undefined) throw new Error(`${kind}: bone ${name} not in rig`);
      out.joints[k * 4 + q] = j; out.weights[k * 4 + q] = s > 0 ? w / s : (q === 0 ? 1 : 0);
    }
    out.variant[k] = a.kit ? 10 + a.kit : 0;
    const isBar = bars[owner[v]] && lv >= bars[owner[v]].from; if (isBar) out.bar[k] = lv >= bars[owner[v]].first ? 2 : 1;
    out.fat1[k] = isBar ? 0 : p.part.o.fat1 ?? 0; // thin parts are drawn thicker on the crowd LOD, or they break into dots
    // posed parts (weapons angled in the fist): sculpted straight, painted in place, then rotated about the grip
    const pose = p.part.o.pose;
    if (pose) {
      const R = pose.R ?? (pose.R = eul(...pose.rot));
      const q = mv(R, [x - pose.pivot[0], y - pose.pivot[1], z - pose.pivot[2]]);
      out.pos.set([q[0] + pose.pivot[0], q[1] + pose.pivot[1], q[2] + pose.pivot[2]], k * 3);
      out.nrm.set(mv(R, [nx, ny, nz]), k * 3);
    }
  }
  const i0 = Uint32Array.from(lod0, (i) => remap[i]), i1 = Uint32Array.from(lod1, (i) => remap[i]);
  let maxY = 0; for (let k = 1; k < out.pos.length; k += 3) maxY = Math.max(maxY, out.pos[k]);
  if (T.refHeight) maxY = T.refHeight;
  const stats = { dense: parts.reduce((s2, p) => s2 + p.m.idx.length / 3, 0), lod0: i0.length / 3, lod1: i1.length / 3, verts: n, height: maxY, ms: performance.now() - t0 };
  return { T, rig, out, i0, i1, height: maxY, stats };
}

/** Material blend at a point: colour (with paint), roughness, metalness, emissive, wear/dirt amounts. */
export function baseColour(a, x, y, z) {
  let r = 0, g = 0, b = 0, rough = 0, metal = 0, emis = 0, wear = 0, dirt = 0, mottle = 0, ws = 0;
  for (const [m, w] of a.mats) {
    if (w <= 1e-4) continue;
    const c = m.paint ? m.paint(x, y, z, m.c) : m.c;
    r += c[0] * w; g += c[1] * w; b += c[2] * w;
    rough += m.r * w; metal += m.m * w; emis += (m.e > 0 ? 1 : 0) * w; wear += m.wear * w; dirt += m.dirt * w; mottle += (m.mottle ?? (m.m > 0.3 ? 0.18 : 0.12)) * w; ws += w;
  }
  if (ws <= 0) return { col: [0.5, 0.5, 0.5], rough: 0.8, metal: 0, emis: 0, wear: 0, dirt: 0, mottle: 0 };
  const e = emis / ws > 0.5 ? 1 : 0;
  return { col: [r / ws, g / ws, b / ws], rough: rough / ws, metal: metal / ws, emis: e, wear: wear / ws, dirt: dirt / ws, mottle: mottle / ws };
}

export async function writeOutputs(kind, res) {
  const { out, i0, i1, rig, height, T } = res;
  const n = out.pos.length / 3;
  const u8n = (a) => Uint8Array.from(a, (x) => Math.round(Math.min(1, Math.max(0, x)) * 255));
  const lin2srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
  const pad4 = (a, c) => { const o = new Uint8Array((a.length / c) * 4); for (let i = 0; i < a.length / c; i++) for (let k = 0; k < c; k++) o[i * 4 + k] = a[i * c + k]; return o; };
  const w8 = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 1; k < 4; k++) { w8[i * 4 + k] = Math.round(out.weights[i * 4 + k] * 255); s += w8[i * 4 + k]; } w8[i * 4] = 255 - s; }
  const attrs = {
    POSITION: { array: out.pos, type: 'VEC3' }, NORMAL: { array: out.nrm, type: 'VEC3' },
    COLOR_0: { array: pad4(u8n(Array.from(out.col, lin2srgb)), 3), type: 'VEC4', normalized: true },
    JOINTS_0: { array: out.joints, type: 'VEC4' }, WEIGHTS_0: { array: w8, type: 'VEC4', normalized: true },
    _MAT: { array: pad4(u8n(out.mat), 3), type: 'VEC4', normalized: true }, _VARIANT: { array: Uint8Array.from({ length: n * 4 }, (_, i) => (i % 4 === 0 ? out.variant[i >> 2] : i % 4 === 1 ? out.bar[i >> 2] : 0)), type: 'VEC4' }, // y marks a bar: the far mesh keeps it whole
  };
  // LOD1 gets its own compact vertex set
  const rm = new Int32Array(n).fill(-1); let n1 = 0;
  for (const i of i1) if (rm[i] < 0) rm[i] = n1++;
  const pick = (a, c) => { const o = new a.constructor(n1 * c); for (let i = 0; i < n; i++) if (rm[i] >= 0) for (let k = 0; k < c; k++) o[rm[i] * c + k] = a[i * c + k]; return o; };
  const attrs1 = Object.fromEntries(Object.entries(attrs).map(([k, a]) => [k, { ...a, array: pick(a.array, { VEC3: 3, VEC4: 4 }[a.type]) }]));
  for (let i = 0; i < n; i++) if (rm[i] >= 0 && out.fat1[i]) for (let c = 0; c < 3; c++) attrs1.POSITION.array[rm[i] * 3 + c] += out.nrm[i * 3 + c] * out.fat1[i];
  const small = (ix, nv) => (nv < 65536 ? Uint16Array.from(ix) : ix);
  // drop LOD0 vertices only LOD1 uses (none in practice: LOD1 is simplified from LOD0)
  const dir = FRIENDS.includes(kind) ? process.env.MONSTER_OUT ?? path.join(ROOT, 'public/assets/models/units') : OUT;
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${kind}.glb`);
  const lod1 = { name: `${kind}_lod1`, attributes: attrs1, indices: small(Uint32Array.from(i1, (i) => rm[i]), n1) };
  // a body built by hand and painted, where the kind has one (crowd.mjs); the far crowd starts from far.mjs
  const { meshes, picture } = await finish(kind, lod1, farMesh(`${kind}_lod2`, lod1.attributes, lod1.indices), rig);
  writeGlb(file, [
    { name: `${kind}_lod0`, attributes: attrs, indices: small(i0, n) }, ...meshes,
  ], { colorEncoding: 'srgb', dressed: true, kind, rig: `sculpt_${kind}`, joints: rig.length, height: +height.toFixed(4), sources: [`tools/monsters/types/${kind}.mjs (procedural SDF sculpt, CC0)`] }, picture);
  fs.mkdirSync(RIGS, { recursive: true });
  fs.writeFileSync(path.join(RIGS, `${kind}.json`), JSON.stringify({ kind, height: +height.toFixed(4), joints: rig, anim: T.anim ?? {} }, null, 0) + '\n');
  return file;
}

/** not awaited at the top level: the crowd's painter (crowd-paint.mjs) imports this file again */
async function main() {
  const want = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  if (want.length !== 1) { // one process per kind, four at a time
    const todo = [...KINDS, ...FRIENDS].filter((k) => !want.length || want.includes(k)), run = promisify(execFile);
    await Promise.all(Array.from({ length: 4 }, async () => { for (let k; (k = todo.shift());) process.stdout.write((await run(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), k])).stdout); }));
  } else for (const kind of [...KINDS, ...FRIENDS]) {
    if (want.length && !want.includes(kind)) continue;
    if (!fs.existsSync(path.join(HERE, 'types', `${kind}.mjs`))) { console.log(`${kind}: no sculpt yet`); continue; }
    const res = await buildType(kind);
    const file = await writeOutputs(kind, res);
    const s = res.stats;
    console.log(`${kind.padEnd(10)} dense ${String(s.dense).padStart(7)} -> lod0 ${String(s.lod0).padStart(6)} lod1 ${String(s.lod1).padStart(5)} tris | ${s.verts} verts | h ${s.height.toFixed(3)} | ${(fs.statSync(file).size / 1024).toFixed(0)} KB | ${(s.ms / 1000).toFixed(1)} s`);
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
