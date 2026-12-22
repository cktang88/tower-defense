// Close-up ("hero") monsters for the inspector portrait: the same SDF sculpts as build.mjs, decimated to a denser
// mesh with extra budget on the head, unwrapped (xatlas) and baked to three painted maps at texel resolution:
//   <kind>_c  colour (sRGB)      <kind>_n  tangent normal xy + ambient occlusion      <kind>_m  roughness, metal, emissive
//
//   node tools/monsters/hero.mjs [kind ...] [--size 1024] [--tris 16000] [--shade] [--jobs 2]
//
// Outputs public/assets/models/horde/hero/<kind>.glb and <kind>_{c,n,m}.avif, plus PNG copies in _scratch/hero for
// lightrender (tools/monsters/portrait.mts). --shade reuses the cached mesh and only repaints the maps.
// Needs python3 with xatlas, numpy and Pillow (AVIF). The crowd LODs (build.mjs) are untouched by this file.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { MeshoptSimplifier } from 'meshoptimizer';
import { PNG } from 'pngjs';
import { denseParts, baseColour, KINDS } from './build.mjs';
import { eul, mv, norm, cross } from './sdf.mjs';
import { writeGlb } from '../horde/glb.mjs';
import { HEAD, loadHero, shadeTexel, shadeLock, makeShader } from './hero-paint.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT = path.join(ROOT, 'public/assets/models/horde/hero');
const TMP = path.join(HERE, '_scratch/hero');

/** Radial map about the head centre that enlarges the head: decimation error and texel density both follow it. */
function warper(kind, amount) {
  const { c, r } = HEAD[kind];
  const A = amount * r * 1.6, R = r * 1.6;
  return (x, y, z) => {
    const dx = x - c[0], dy = y - c[1], dz = z - c[2], d = Math.hypot(dx, dy, dz) || 1e-9;
    const k = (d + A * (1 - Math.exp(-d / R))) / d;
    return [c[0] + dx * k, c[1] + dy * k, c[2] + dz * k];
  };
}

async function heroMesh(kind, tris, size) {
  const T = await loadHero(kind);
  const parts = denseParts(T, kind, T.voxel);
  await MeshoptSimplifier.ready;
  const warp = warper(kind, 2.2);
  const area = (P, ix) => { let a = 0; for (let t = 0; t < ix.length; t += 3) { const q = (v, c) => P[ix[t + v] * 3 + c]; const u = [0, 1, 2].map((c) => q(1, c) - q(0, c)), w = [0, 1, 2].map((c) => q(2, c) - q(0, c)); a += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2; } return a; };
  const warped = parts.map((p) => { const o = new Float32Array(p.m.pos.length); for (let i = 0; i < o.length; i += 3) o.set(warp(p.m.pos[i], p.m.pos[i + 1], p.m.pos[i + 2]), i); return o; });
  const wts = parts.map((p, i) => Math.pow(area(warped[i], p.m.idx), 0.85) * Math.min(1.5, Math.max(0.6, p.part.o.share ?? 1)));
  const sum = wts.reduce((a, b) => a + b, 0);
  const pos = [], nrm = [], uvPos = [], joints = [], weights = [], variant = [], owner = [], idx = [];
  const jointIndex = new Map(T.rig.map((j, i) => [j.name, i]));
  parts.forEach((p, pi) => {
    const nv = p.m.pos.length / 3, attr = new Float32Array(nv * 6);
    for (let v = 0; v < nv; v++) {
      const c = baseColour(p.A[v], p.m.pos[v * 3], p.m.pos[v * 3 + 1], p.m.pos[v * 3 + 2]).col;
      for (let q = 0; q < 3; q++) { attr[v * 6 + q] = p.m.nrm[v * 3 + q]; attr[v * 6 + 3 + q] = Math.sqrt(c[q]); }
    }
    const target = p.part.o.tris ?? Math.max(60, Math.round((tris * wts[pi]) / sum));
    const ix = MeshoptSimplifier.simplifyWithAttributes(p.m.idx, warped[pi], 3, attr, 6, [0.35, 0.35, 0.35, 0.12, 0.12, 0.12], null, target * 3, 1.0, [])[0];
    const rm = new Map(), hid = new Map();
    // surface buried in another part that rides the same bone (skin under plate) is never seen: spend neither triangles
    // nor texels on it. A plate on another bone slides off as the limb swings, so what lies under it stays.
    const topBone = (a) => { let n = '', w = 0; for (const [b, v] of a.bones) if (v > w) { w = v; n = b; } return w > 0.9 ? n : null; };
    const hidden = (i) => {
      let h = hid.get(i);
      if (h === undefined) {
        const P = [0, 1, 2].map((c) => p.m.pos[i * 3 + c]), m = T.voxel * 2.5;
        h = !p.part.o.pose && parts.some((q) => q !== p && !q.part.o.pose && q.part.dist(...P) < -m && ((a) => !a.kit && topBone(a) !== null && topBone(a) === topBone(p.A[i]))(q.part.attrs(...P))); hid.set(i, h);
      }
      return h;
    };
    for (let k = 0; k < ix.length; k++) {
      if (k % 3 === 0 && hidden(ix[k]) && hidden(ix[k + 1]) && hidden(ix[k + 2])) { k += 2; continue; }
      const i = ix[k];
      let v = rm.get(i);
      if (v === undefined) {
        v = owner.length; rm.set(i, v);
        const P = [0, 1, 2].map((c) => p.m.pos[i * 3 + c]);
        pos.push(...P); nrm.push(p.m.nrm[i * 3], p.m.nrm[i * 3 + 1], p.m.nrm[i * 3 + 2]);
        owner.push(pi); variant.push(p.A[i].kit ? 10 + p.A[i].kit : 0);
        const row = []; for (let c = 0; c < p.nb; c++) row.push([p.W[i * p.nb + c], p.boneNames[c]]);
        row.sort((a, b) => b[0] - a[0]);
        let s = 0; for (let q = 0; q < 4; q++) if (row[q]) s += row[q][0];
        for (let q = 0; q < 4; q++) { const [w, n] = row[q] ?? [0, 'root']; const j = jointIndex.get(n); if (j === undefined) throw new Error(`${kind}: bone ${n} not in rig`); joints.push(j); weights.push(s > 0 ? w / s : q === 0 ? 1 : 0); }
      }
      idx.push(v);
    }
  });
  // fur locks: curved double-sided strips, 5 stations of left / ridge / right
  const lock = new Array(owner.length * 3).fill(0), LOCKS = parts.length;
  for (const k of T.locks ?? []) {
    // stations: a quadratic curve through three points (fur), or a ready path of { p, n, w, bones: [[name, weight]] } (cloth)
    const q = [0, 1, 2], n5 = [0.85, 1.05, 0.95, 0.62, 0.07];
    const path = k.path ?? n5.map((wk, s) => { const t = s / 4, u = 1 - t, [a, b, c] = k.pts; return { p: q.map((i) => u * u * a[i] + 2 * u * t * b[i] + t * t * c[i]), n: k.n, w: k.w * wk, bones: [[k.bone, 1]] }; });
    const L = path.length - 1, st = path.map((e, s) => {
      const D = norm(q.map((i) => path[Math.min(L, s + 1)].p[i] - path[Math.max(0, s - 1)].p[i])), dn = e.n[0] * D[0] + e.n[1] * D[1] + e.n[2] * D[2], n0 = norm(q.map((i) => e.n[i] - D[i] * dn)), S = cross(D, n0);
      const row = [-1, 0, 1].map((x) => ({ p: q.map((i) => e.p[i] + S[i] * e.w * x + n0[i] * e.w * (x ? 0 : k.path ? 0.25 : 0.42)), n: norm(q.map((i) => n0[i] + S[i] * x * 0.75)), l: [x, s / L] }));
      row.bones = e.bones; return row;
    });
    for (const side of [1, -1]) {
      const base = owner.length;
      for (const row of st) for (const v of row) {
        pos.push(...v.p); nrm.push(...v.n.map((x) => x * side)); owner.push(LOCKS); variant.push(0); for (let z = 0; z < 4; z++) { joints.push(row.bones[z] ? jointIndex.get(row.bones[z][0]) : 0); weights.push(row.bones[z]?.[1] ?? 0); }
        lock.push(v.l[0], v.l[1], k.seed + 1);
      }
      for (let s = 0; s < L; s++) for (let e = 0; e < 2; e++) {
        const A = base + s * 3 + e, B = A + 1, C = A + 3, E = A + 4;
        for (const t of [[A, C, B], [B, C, E]]) {
          // wind each face to its normal
          const v = t.map((i) => [0, 1, 2].map((c) => pos[i * 3 + c])), f = cross([0, 1, 2].map((c) => v[1][c] - v[0][c]), [0, 1, 2].map((c) => v[2][c] - v[0][c]));
          idx.push(...(f[0] * nrm[A * 3] + f[1] * nrm[A * 3 + 1] + f[2] * nrm[A * 3 + 2] >= 0 ? t : [t[0], t[2], t[1]]));
        }
      }
    }
  }
  // give the head just under half of the atlas: search the warp strength that does it
  const { c: hc, r: hr } = HEAD[kind];
  // parts that never touch the head (weapons, belts, collars) are separate islands: they take texels at 60 % density
  const dens = [...parts, null].map((p) => !p ? 0.8 : p.part.o.dens ?? (p.part.prims.some((q) => q.bone === 'Head') || p === parts[0] ? 1 : 0.6));
  const share = (w) => { let a = 0, b = 0; for (let t = 0; t < idx.length; t += 3) { const v = [0, 1, 2].map((q) => idx[t + q]), P = v.map((i) => w(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])), s = area(P.flat(), [0, 1, 2]) * dens[owner[v[0]]] ** 2; b += s; if (Math.hypot(...[0, 1, 2].map((c) => pos[v[0] * 3 + c] - hc[c])) < hr * 1.35) a += s; } return a / b; };
  let lo = 0.5, hi = 60; for (let i = 0; i < 9; i++) { const m = Math.sqrt(lo * hi); if (share(warper(kind, m)) < 0.48) lo = m; else hi = m; }
  const warpUv = warper(kind, lo);
  for (let i = 0; i < pos.length; i += 3) uvPos.push(...warpUv(pos[i], pos[i + 1], pos[i + 2]).map((v) => v * dens[owner[i / 3]]));
  console.log(`  head weight ${lo.toFixed(1)}: ${(share(warpUv) * 100).toFixed(0)}% of the atlas`);
  fs.writeFileSync(path.join(TMP, `${kind}.uvin.json`), JSON.stringify({ pos: uvPos, idx, nrm }));
  process.stdout.write(execFileSync('python3', ['-I', path.join(HERE, 'unwrap.py'), path.join(TMP, `${kind}.uvin.json`), path.join(TMP, `${kind}.uvout.json`), String(size)]));
  const U = JSON.parse(fs.readFileSync(path.join(TMP, `${kind}.uvout.json`), 'utf8'));
  fs.rmSync(path.join(TMP, `${kind}.uvin.json`)); fs.rmSync(path.join(TMP, `${kind}.uvout.json`));
  const pick = (a, c) => U.map.flatMap((v) => a.slice(v * c, v * c + c));
  let maxY = 0; for (let k = 1; k < pos.length; k += 3) maxY = Math.max(maxY, pos[k]);
  return { size, height: maxY, pos: pick(pos, 3), nrm: pick(nrm, 3), uv: U.uv, joints: pick(joints, 4), weights: pick(weights, 4), variant: pick(variant, 1), owner: pick(owner, 1), lock: pick(lock, 3), locks: LOCKS, idx: U.idx };
}

function writeHero(kind, T, M) {
  const n = M.owner.length;
  const pos = Float32Array.from(M.pos), nrm = Float32Array.from(M.nrm);
  // posed parts (weapons angled in the fist) are painted in place and rotated about the grip, as in build.mjs
  for (let k = 0; k < n; k++) {
    const pose = T.parts[M.owner[k]]?.o.pose; if (!pose) continue;
    const R = pose.R ?? (pose.R = eul(...pose.rot));
    const q = mv(R, [0, 1, 2].map((c) => M.pos[k * 3 + c] - pose.pivot[c]));
    pos.set([0, 1, 2].map((c) => q[c] + pose.pivot[c]), k * 3);
    nrm.set(mv(R, [0, 1, 2].map((c) => M.nrm[k * 3 + c])), k * 3);
  }
  const w8 = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 1; k < 4; k++) { w8[i * 4 + k] = Math.round(M.weights[i * 4 + k] * 255); s += w8[i * 4 + k]; } w8[i * 4] = 255 - s; }
  const va = new Uint8Array(n * 4); for (let i = 0; i < n; i++) va[i * 4] = M.variant[i];
  // the crowd glb sets the model height: the hero must sit on exactly the same scale
  const crowd = fs.readFileSync(path.join(ROOT, 'public/assets/models/horde', `${kind}.glb`));
  const height = JSON.parse(crowd.toString('utf8', 20, 20 + crowd.readUInt32LE(12))).extras.height;
  writeGlb(path.join(OUT, `${kind}.glb`), [{
    name: `${kind}_hero`, indices: n < 65536 ? Uint16Array.from(M.idx) : Uint32Array.from(M.idx),
    attributes: {
      POSITION: { array: pos, type: 'VEC3' }, NORMAL: { array: nrm, type: 'VEC3' }, TEXCOORD_0: { array: Float32Array.from(M.uv), type: 'VEC2' },
      JOINTS_0: { array: Uint8Array.from(M.joints), type: 'VEC4' }, WEIGHTS_0: { array: w8, type: 'VEC4', normalized: true }, _VARIANT: { array: va, type: 'VEC4' },
    },
  }], { kind, rig: `sculpt_${kind}`, joints: T.rig.length, height, sources: [`tools/monsters/types/${kind}.mjs (procedural SDF sculpt, CC0)`] });
}

async function shadeAll(kind, M, jobs) {
  const S = M.size, img = [0, 1, 2].map(() => new Uint8Array(S * S * 4)), hit = new Uint8Array(S * S);
  const nt = M.idx.length / 3, chunk = 150; let next = 0;
  await Promise.all(Array.from({ length: jobs }, () => new Promise((res, rej) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { kind, M } });
    const feed = () => { if (next >= nt) { w.terminate(); res(); return; } w.postMessage([next, next = Math.min(nt, next + chunk)]); };
    w.on('message', (out) => {
      if (out !== 'ready') for (let i = 0; i < out.length; i += 10) {
        const o = out[i]; hit[o] = 1;
        for (let m = 0; m < 3; m++) { for (let c = 0; c < 3; c++) img[m][o * 4 + c] = out[i + 1 + m * 3 + c]; img[m][o * 4 + 3] = 255; }
      }
      feed();
    });
    w.on('error', rej);
  })));
  // bleed colours into the gutters so mips and bilinear taps never pick up the empty background
  let edge = hit;
  for (let it = 0; it < 12; it++) {
    const nx = Uint8Array.from(edge);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const o = y * S + x; if (edge[o]) continue;
      let n = 0; const acc = new Float32Array(9);
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= S || Y >= S || !edge[Y * S + X]) continue; n++; for (let m = 0; m < 3; m++) for (let c = 0; c < 3; c++) acc[m * 3 + c] += img[m][(Y * S + X) * 4 + c]; }
      if (n) { nx[o] = 1; for (let m = 0; m < 3; m++) for (let c = 0; c < 3; c++) img[m][o * 4 + c] = acc[m * 3 + c] / n; }
    }
    edge = nx;
  }
  ['c', 'n', 'm'].forEach((s, m) => {
    for (let o = 0; o < S * S; o++) { if (!edge[o] && m === 1) img[1].set([128, 128, 255], o * 4); img[m][o * 4 + 3] = 255; }
    const p = new PNG({ width: S, height: S }); p.data = Buffer.from(img[m].buffer);
    fs.writeFileSync(path.join(TMP, `${kind}_${s}.png`), PNG.sync.write(p));
  });
  // 4:4:4 AVIF: chroma subsampling would smear the packed normal and material channels
  execFileSync('python3', ['-I', '-c', `
import sys
from PIL import Image
tmp, out, kind = sys.argv[1:4]
for s, q in (('c', 70), ('n', 64), ('m', 58)):
    Image.open(f'{tmp}/{kind}_{s}.png').convert('RGB').save(f'{out}/{kind}_{s}.avif', quality=q, subsampling='4:4:4', speed=4, max_threads=2)
`, TMP, OUT, kind]);
}

if (!isMainThread) {
  const { kind, M } = workerData;
  const T = await loadHero(kind);
  const sh = makeShader(kind, T), S = M.size;
  parentPort.on('message', ([a, b]) => {
    const out = [];
    for (let t = a; t < b; t++) rasterise(M, S, t, (o, p, n, g, part, ts) => { const r = part === M.locks ? shadeLock(sh, p, n, g) : shadeTexel(sh, part, p, n, g, ts); out.push(o, ...r); });
    parentPort.postMessage(Int32Array.from(out));
  });
  parentPort.postMessage('ready');
}

/** Unit direction in the triangle along which a per-corner value rises fastest. */
function slope(P, v) {
  const s = (a, b) => [0, 1, 2].map((c) => a[c] - b[c]), e1 = s(P[1], P[0]), e2 = s(P[2], P[0]), n = cross(e1, e2), a = cross(e2, n), b = cross(n, e1), d1 = v[1] - v[0], d2 = v[2] - v[0];
  return norm([0, 1, 2].map((c) => a[c] * d1 + b[c] * d2));
}

/** Visit every texel whose centre lies in (or within half a texel of) a UV triangle; g = [T, B, N] as the shader rebuilds it. */
function rasterise(M, S, t, visit) {
  const I = [0, 1, 2].map((k) => M.idx[t * 3 + k]);
  const P = I.map((i) => [0, 1, 2].map((c) => M.pos[i * 3 + c])), N = I.map((i) => [0, 1, 2].map((c) => M.nrm[i * 3 + c])), U = I.map((i) => [M.uv[i * 2] * S, M.uv[i * 2 + 1] * S]);
  const e1 = [U[1][0] - U[0][0], U[1][1] - U[0][1]], e2 = [U[2][0] - U[0][0], U[2][1] - U[0][1]];
  const det = e1[0] * e2[1] - e1[1] * e2[0]; if (Math.abs(det) < 1e-9) return;
  const q1 = [0, 1, 2].map((c) => P[1][c] - P[0][c]), q2 = [0, 1, 2].map((c) => P[2][c] - P[0][c]);
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const ts = Math.sqrt(Math.hypot(...cr(q1, q2)) / Math.abs(det)); // metres per texel
  const x0 = Math.max(0, Math.floor(Math.min(...U.map((u) => u[0])) - 1)), x1 = Math.min(S - 1, Math.ceil(Math.max(...U.map((u) => u[0])) + 1));
  const y0 = Math.max(0, Math.floor(Math.min(...U.map((u) => u[1])) - 1)), y1 = Math.min(S - 1, Math.ceil(Math.max(...U.map((u) => u[1])) + 1));
  // conservative by half a texel: edge distance in texels
  const L = [Math.hypot(U[2][0] - U[1][0], U[2][1] - U[1][1]), Math.hypot(e2[0], e2[1]), Math.hypot(e1[0], e1[1])].map((l) => (0.6 * l) / Math.abs(det));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const dx = x + 0.5 - U[0][0], dy = y + 0.5 - U[0][1];
    let b1 = (dx * e2[1] - dy * e2[0]) / det, b2 = (e1[0] * dy - e1[1] * dx) / det, b0 = 1 - b1 - b2;
    if (b0 < -L[0] || b1 < -L[1] || b2 < -L[2]) continue;
    b0 = Math.max(0, b0); b1 = Math.max(0, b1); b2 = Math.max(0, b2); const s = b0 + b1 + b2; b0 /= s; b1 /= s; b2 /= s;
    const p = [0, 1, 2].map((c) => P[0][c] * b0 + P[1][c] * b1 + P[2][c] * b2);
    let n = [0, 1, 2].map((c) => N[0][c] * b0 + N[1][c] * b1 + N[2][c] * b2); const nl = Math.hypot(...n) || 1; n = n.map((v) => v / nl);
    // cotangent frame (three's TangentUtils): T along grad u, B along grad v, both in the plane of the interpolated normal
    const q1p = cr(q2, n), q0p = cr(n, q1), sg = Math.sign(cr(q1, q2).reduce((a, v, c) => a + v * n[c], 0)) || 1;
    let Tn = [0, 1, 2].map((c) => (q1p[c] * e1[0] + q0p[c] * e2[0]) * sg), Bn = [0, 1, 2].map((c) => (q1p[c] * e1[1] + q0p[c] * e2[1]) * sg);
    const m = 1 / Math.sqrt(Math.max(Tn.reduce((a, v) => a + v * v, 0), Bn.reduce((a, v) => a + v * v, 0)) || 1);
    const lk = M.owner[I[0]] === M.locks ? [0, 1, 2].map((c) => M.lock[I[0] * 3 + c] * b0 + M.lock[I[1] * 3 + c] * b1 + M.lock[I[2] * 3 + c] * b2) : null;
    visit(y * S + x, p, n, { T: Tn.map((v) => v * m), B: Bn.map((v) => v * m), lk, side: lk && slope(P, I.map((i) => M.lock[i * 3])) }, M.owner[I[0]], ts);
  }
}

if (isMainThread && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), num = (f, d) => { const i = args.indexOf(f); return i < 0 ? d : Number(args.splice(i, 2)[1]); };
  const size = num('--size', 1024), tris = num('--tris', 16000), jobs = num('--jobs', 2);
  const want = args.filter((a) => !a.startsWith('--')), shadeOnly = args.includes('--shade');
  fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(TMP, { recursive: true });
  for (const kind of KINDS) {
    if (want.length && !want.includes(kind)) continue;
    const t0 = performance.now(), cache = path.join(TMP, `${kind}.mesh.json`);
    const T = await loadHero(kind);
    let M;
    if (shadeOnly && fs.existsSync(cache)) M = JSON.parse(fs.readFileSync(cache, 'utf8'));
    else { M = await heroMesh(kind, T.hero?.tris ?? tris, T.hero?.size ?? size); fs.writeFileSync(cache, JSON.stringify(M)); }
    const t1 = performance.now();
    await shadeAll(kind, M, jobs);
    writeHero(kind, T, M); // last, so a glb never exists without its maps
    const kb = ['.glb', '_c.avif', '_n.avif', '_m.avif'].map((e) => (fs.statSync(path.join(OUT, kind + e)).size / 1024).toFixed(0));
    console.log(`${kind.padEnd(10)} ${M.idx.length / 3} tris ${M.owner.length} verts | glb/c/n/m ${kb.join('/')} KB | mesh ${((t1 - t0) / 1000).toFixed(0)} s, paint ${((performance.now() - t1) / 1000).toFixed(0)} s`);
  }
}
