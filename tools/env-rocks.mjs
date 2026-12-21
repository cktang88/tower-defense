#!/usr/bin/env node
// Environment rock pipeline: Poly Haven CC0 photogrammetry rocks -> one small GLB of game-ready shapes.
//
//   node tools/env-rocks.mjs <polyhaven gltf dir> [out.glb]
//
// The source dir holds `<id>.gltf` + `<id>.bin` from https://polyhaven.com/models (1k glTF; textures are not
// needed). Each mesh is welded, simplified with meshoptimizer, normalised (centred, bottom at y = 0, largest
// horizontal half-extent = 1), given smooth normals and a baked per-vertex ambient-occlusion term in COLOR_0
// (hemisphere rays against itself, plus a darker base for contact). Surfaces come from the terrain's
// triplanar rock scan at runtime, so the GLB carries geometry only. Credits: docs/CREDITS.md.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { MeshoptSimplifier } from 'meshoptimizer';

const SRC = resolve(process.argv[2] ?? '.');
const OUT = resolve(process.argv[3] ?? 'public/assets/models/env/rocks.glb');

// [source id, node name or null (= every mesh node), output name prefix, target triangles]
const PICK = [
  ['rock_moss_set_01', null, 'mossy', 700],
  ['boulder_01', null, 'boulder', 1000],
  ['namaqualand_boulder_02', null, 'slab', 1000],
  ['rock_07', null, 'rock07', 600],
  ['rock_09', null, 'rock09', 500],
  ['stone_01', null, 'stone', 500],
];

await MeshoptSimplifier.ready;

function readAccessor(g, bin, i) {
  const a = g.accessors[i], v = g.bufferViews[a.bufferView];
  const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const off = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType];
  const stride = v.byteStride ?? n * T.BYTES_PER_ELEMENT;
  const out = new (T === Float32Array ? Float32Array : Uint32Array)(a.count * n);
  const dv = new DataView(bin.buffer, bin.byteOffset);
  for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) {
    const o = off + k * stride + c * T.BYTES_PER_ELEMENT;
    out[k * n + c] = T === Float32Array ? dv.getFloat32(o, true) : T === Uint32Array ? dv.getUint32(o, true) : T === Uint16Array ? dv.getUint16(o, true) : dv.getUint8(o);
  }
  return out;
}

function process1(pos, idx, targetTris) {
  // weld by position (UV seams split vertices and stop the simplifier collapsing across them)
  const remap = MeshoptSimplifier.generatePositionRemap(pos, 3);
  const welded = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) welded[i] = remap[idx[i]];
  let [simp] = MeshoptSimplifier.simplify(welded, pos, 3, targetTris * 3, 0.08, ['Permissive']);
  if (simp.length > targetTris * 3 * 1.5) [simp] = MeshoptSimplifier.simplifySloppy(welded, pos, 3, null, targetTris * 3, 0.05);
  // compact
  const map = new Map(); const P = []; const I = new Uint32Array(simp.length);
  for (let i = 0; i < simp.length; i++) {
    const v = simp[i];
    if (!map.has(v)) { map.set(v, P.length / 3); P.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); }
    I[i] = map.get(v);
  }
  const p = new Float32Array(P);
  // normalise: centre in xz, bottom at 0, max horizontal half extent 1
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < p.length; i += 3) for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], p[i + c]); mx[c] = Math.max(mx[c], p[i + c]); }
  const cx = (mn[0] + mx[0]) / 2, cz = (mn[2] + mx[2]) / 2;
  const s = 1 / Math.max((mx[0] - mn[0]) / 2, (mx[2] - mn[2]) / 2);
  for (let i = 0; i < p.length; i += 3) { p[i] = (p[i] - cx) * s; p[i + 1] = (p[i + 1] - mn[1]) * s; p[i + 2] = (p[i + 2] - cz) * s; }
  const height = (mx[1] - mn[1]) * s;
  // smooth area-weighted normals
  const nrm = new Float32Array(p.length);
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3];
    const e1 = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], e2 = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) nrm[v + k] += n[k];
  }
  for (let i = 0; i < nrm.length; i += 3) { const l = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) || 1; nrm[i] /= l; nrm[i + 1] /= l; nrm[i + 2] /= l; }
  // baked AO: hemisphere rays vs the mesh itself (Moller-Trumbore), plus a darker base
  const RAYS = 40, maxD = 0.9;
  const ao = new Float32Array(p.length);
  const dirs = [];
  for (let k = 0; k < RAYS; k++) { // fibonacci sphere
    const y = 1 - (k + 0.5) / RAYS * 2, r = Math.sqrt(1 - y * y), ph = k * 2.39996;
    dirs.push([Math.cos(ph) * r, y, Math.sin(ph) * r]);
  }
  const hit = (o, d) => {
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const e1x = p[b] - p[a], e1y = p[b + 1] - p[a + 1], e1z = p[b + 2] - p[a + 2];
      const e2x = p[c] - p[a], e2y = p[c + 1] - p[a + 1], e2z = p[c + 2] - p[a + 2];
      const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
      const det = e1x * px + e1y * py + e1z * pz;
      if (Math.abs(det) < 1e-9) continue;
      const inv = 1 / det;
      const tx = o[0] - p[a], ty = o[1] - p[a + 1], tz = o[2] - p[a + 2];
      const u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue;
      const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
      const v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv; if (v < 0 || u + v > 1) continue;
      const dist = (e2x * qx + e2y * qy + e2z * qz) * inv;
      if (dist > 1e-4 && dist < maxD) return true;
    }
    return false;
  };
  for (let i = 0; i < p.length; i += 3) {
    const n = [nrm[i], nrm[i + 1], nrm[i + 2]];
    const o = [p[i] + n[0] * 0.01, p[i + 1] + n[1] * 0.01, p[i + 2] + n[2] * 0.01];
    let occ = 0, tot = 0;
    for (const d of dirs) {
      const c = d[0] * n[0] + d[1] * n[1] + d[2] * n[2];
      if (c <= 0) continue;
      tot += c;
      // ground plane at y = 0.12 (rocks sit a little buried) also occludes
      if (d[1] < 0 && o[1] + d[1] * maxD < 0.12) { occ += c; continue; }
      if (hit(o, d)) occ += c;
    }
    let a = 1 - occ / Math.max(tot, 1e-6);
    a = Math.pow(a, 0.8) * (0.55 + 0.45 * Math.min(1, p[i + 1] / (0.35 * height + 1e-6))); // contact darkening at the base
    ao[i] = ao[i + 1] = ao[i + 2] = Math.max(0.15, a);
  }
  return { p, n: nrm, ao, I, height };
}

const meshes = [];
for (const [id, only, prefix, tris] of PICK) {
  const g = JSON.parse(readFileSync(join(SRC, `${id}.gltf`), 'utf8'));
  const bin = readFileSync(join(SRC, g.buffers[0].uri));
  let k = 0;
  for (const node of g.nodes) {
    if (node.mesh === undefined || (only && node.name !== only)) continue;
    const prim = g.meshes[node.mesh].primitives[0];
    const pos = readAccessor(g, bin, prim.attributes.POSITION);
    const idx = readAccessor(g, bin, prim.indices);
    const r = process1(pos, idx, tris);
    const name = g.nodes.filter((nd) => nd.mesh !== undefined).length > 1 ? `${prefix}_${++k}` : prefix;
    meshes.push({ name, ...r });
    console.log(`${name}: ${r.I.length / 3} tris, ${r.p.length / 3} verts, h/w ${r.height.toFixed(2)}`);
  }
}

// ---- minimal GLB writer: one mesh + node per rock (POSITION, NORMAL, COLOR_0, uint16 indices)
const chunks = []; let byteLen = 0;
const gltf = { asset: { version: '2.0', generator: 'tools/env-rocks.mjs' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [] };
const push = (arr, target, type, extra = {}) => {
  const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
  const pad = (4 - (byteLen % 4)) % 4; if (pad) { chunks.push(new Uint8Array(pad)); byteLen += pad; }
  gltf.bufferViews.push({ buffer: 0, byteOffset: byteLen, byteLength: bytes.length, target });
  chunks.push(bytes); byteLen += bytes.length;
  const n = { SCALAR: 1, VEC3: 3 }[type];
  gltf.accessors.push({ bufferView: gltf.bufferViews.length - 1, componentType: arr instanceof Uint16Array ? 5123 : 5126, count: arr.length / n, type, ...extra });
  return gltf.accessors.length - 1;
};
for (const m of meshes) {
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < m.p.length; i += 3) for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], m.p[i + c]); mx[c] = Math.max(mx[c], m.p[i + c]); }
  const P = push(m.p, 34962, 'VEC3', { min: mn, max: mx });
  const N = push(m.n, 34962, 'VEC3');
  const C = push(m.ao, 34962, 'VEC3');
  const I = push(Uint16Array.from(m.I), 34963, 'SCALAR');
  gltf.meshes.push({ name: m.name, primitives: [{ attributes: { POSITION: P, NORMAL: N, COLOR_0: C }, indices: I }] });
  gltf.nodes.push({ name: m.name, mesh: gltf.meshes.length - 1 });
  gltf.scenes[0].nodes.push(gltf.nodes.length - 1);
}
const pad = (4 - (byteLen % 4)) % 4; if (pad) { chunks.push(new Uint8Array(pad)); byteLen += pad; }
gltf.buffers.push({ byteLength: byteLen });
let json = Buffer.from(JSON.stringify(gltf));
json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
const binBuf = Buffer.concat(chunks.map((c) => Buffer.from(c)));
const header = Buffer.alloc(12); header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + json.length + 8 + binBuf.length, 8);
const ch = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
writeFileSync(OUT, Buffer.concat([header, ch(json.length, 0x4e4f534a), json, ch(binBuf.length, 0x004e4942), binBuf]));
console.log(`wrote ${OUT} (${(12 + 16 + json.length + binBuf.length) / 1024 | 0} KB, ${meshes.length} meshes)`);
