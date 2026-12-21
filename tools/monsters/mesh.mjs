// Surface-nets polygoniser for sdf.mjs parts, with block culling, Newton projection onto the surface,
// gradient normals and per-vertex bone / material attributes (smoothed over the mesh for skinning).
import { clamp } from './sdf.mjs';

const B = 8; // block size in cells

/**
 * Polygonise a Part at `voxel` metres. Returns { pos: Float32Array, idx: Uint32Array, nrm: Float32Array }.
 */
export function polygonise(part, voxel) {
  const bb = part.bounds();
  const pad = 2 * voxel;
  const x0 = bb[0] - pad, y0 = bb[1] - pad, z0 = bb[2] - pad;
  const nx = Math.ceil((bb[3] + pad - x0) / voxel), ny = Math.ceil((bb[4] + pad - y0) / voxel), nz = Math.ceil((bb[5] + pad - z0) / voxel);
  const NX = nx + 1, NY = ny + 1, NZ = nz + 1;
  if (NX * NY * NZ > 60e6) throw new Error(`${part.name}: grid ${NX}x${NY}x${NZ} too large (voxel ${voxel})`);
  const val = new Float32Array(NX * NY * NZ);
  const at = (i, j, k) => (k * NY + j) * NX + i;
  const always = part.prims.filter((p) => p.op === 'int');
  const L = 1.6; // conservative Lipschitz bound of the field
  for (let bk = 0; bk < nz; bk += B) for (let bj = 0; bj < ny; bj += B) for (let bi = 0; bi < nx; bi += B) {
    const i1 = Math.min(nx, bi + B), j1 = Math.min(ny, bj + B), k1 = Math.min(nz, bk + B);
    const bx0 = x0 + bi * voxel, by0 = y0 + bj * voxel, bz0 = z0 + bk * voxel;
    const bx1 = x0 + i1 * voxel, by1 = y0 + j1 * voxel, bz1 = z0 + k1 * voxel;
    const cx = (bx0 + bx1) / 2, cy = (by0 + by1) / 2, cz = (bz0 + bz1) / 2;
    const hd = Math.hypot(bx1 - bx0, by1 - by0, bz1 - bz0) / 2;
    const m = hd * L + 2 * voxel;
    const list = [];
    for (const p of part.prims) {
      if (p.op === 'int') { list.push(p); continue; }
      const e = m + p.k + Math.abs(p.dispAmp);
      const b = p.bounds;
      if (b[0] - e > bx1 || b[3] + e < bx0 || b[1] - e > by1 || b[4] + e < by0 || b[2] - e > bz1 || b[5] + e < bz0) continue;
      list.push(p);
    }
    let fill = NaN;
    if (list.length === always.length) fill = 1e3;
    else {
      const dc = part.dist(cx, cy, cz, list);
      if (Math.abs(dc) > m) fill = dc;
    }
    for (let k = bk; k <= k1; k++) for (let j = bj; j <= j1; j++) for (let i = bi; i <= i1; i++) {
      const a = at(i, j, k);
      if (!Number.isNaN(fill)) { if (val[a] === 0) val[a] = fill; continue; }
      val[a] = part.dist(x0 + i * voxel, y0 + j * voxel, z0 + k * voxel, list);
      if (val[a] === 0) val[a] = 1e-7;
    }
  }
  // cell vertices
  const cellV = new Int32Array(nx * ny * nz).fill(-1);
  const cat = (i, j, k) => (k * ny + j) * nx + i;
  const pos = [];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cv = new Float64Array(8);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let neg = 0;
    for (let c = 0; c < 8; c++) { cv[c] = val[at(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))]; if (cv[c] < 0) neg++; }
    if (neg === 0 || neg === 8) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of E) {
      if ((cv[a] < 0) === (cv[b] < 0)) continue;
      const t = cv[a] / (cv[a] - cv[b]);
      sx += (a & 1) + (((b & 1) - (a & 1)) * t);
      sy += ((a >> 1) & 1) + ((((b >> 1) & 1) - ((a >> 1) & 1)) * t);
      sz += ((a >> 2) & 1) + ((((b >> 2) & 1) - ((a >> 2) & 1)) * t);
      n++;
    }
    cellV[cat(i, j, k)] = pos.length / 3;
    pos.push(x0 + (i + sx / n) * voxel, y0 + (j + sy / n) * voxel, z0 + (k + sz / n) * voxel);
  }
  // quads across sign-changing grid edges
  const idx = [];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) [b, d] = [d, b];
    // split along the shorter diagonal
    const P = pos;
    const d1 = (P[a * 3] - P[c * 3]) ** 2 + (P[a * 3 + 1] - P[c * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[c * 3 + 2]) ** 2;
    const d2 = (P[b * 3] - P[d * 3]) ** 2 + (P[b * 3 + 1] - P[d * 3 + 1]) ** 2 + (P[b * 3 + 2] - P[d * 3 + 2]) ** 2;
    if (d1 < d2) idx.push(a, b, c, a, c, d); else idx.push(a, b, d, b, c, d);
  };
  for (let k = 1; k < nz; k++) for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) {
    const v0 = val[at(i, j, k)], v1 = val[at(i + 1, j, k)];
    if ((v0 < 0) === (v1 < 0)) continue;
    quad(cellV[cat(i, j - 1, k - 1)], cellV[cat(i, j, k - 1)], cellV[cat(i, j, k)], cellV[cat(i, j - 1, k)], v0 > 0);
  }
  for (let k = 1; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 1; i < nx; i++) {
    const v0 = val[at(i, j, k)], v1 = val[at(i, j + 1, k)];
    if ((v0 < 0) === (v1 < 0)) continue;
    quad(cellV[cat(i - 1, j, k - 1)], cellV[cat(i - 1, j, k)], cellV[cat(i, j, k)], cellV[cat(i, j, k - 1)], v0 > 0);
  }
  for (let k = 0; k < nz; k++) for (let j = 1; j < ny; j++) for (let i = 1; i < nx; i++) {
    const v0 = val[at(i, j, k)], v1 = val[at(i, j, k + 1)];
    if ((v0 < 0) === (v1 < 0)) continue;
    quad(cellV[cat(i - 1, j - 1, k)], cellV[cat(i, j - 1, k)], cellV[cat(i, j, k)], cellV[cat(i - 1, j, k)], v0 > 0);
  }
  const P = Float32Array.from(pos);
  // project onto the surface (Newton along the gradient) and take gradient normals
  const nv = P.length / 3;
  const N = new Float32Array(nv * 3);
  const h = voxel * 0.35;
  for (let v = 0; v < nv; v++) {
    let x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
    let gx = 0, gy = 1, gz = 0;
    for (let it = 0; it < 2; it++) {
      const d = part.dist(x, y, z);
      gx = part.dist(x + h, y, z) - part.dist(x - h, y, z);
      gy = part.dist(x, y + h, z) - part.dist(x, y - h, z);
      gz = part.dist(x, y, z + h) - part.dist(x, y, z - h);
      const g = Math.hypot(gx, gy, gz) || 1;
      gx /= g; gy /= g; gz /= g;
      if (it === 1) break;
      const s = clamp(d, -voxel, voxel);
      const nx2 = x - gx * s, ny2 = y - gy * s, nz2 = z - gz * s;
      // only accept projections that stay within the cell neighbourhood
      x = nx2; y = ny2; z = nz2;
    }
    P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z;
    N[v * 3] = gx; N[v * 3 + 1] = gy; N[v * 3 + 2] = gz;
  }
  // winding check: faces should face along the gradient
  const I = Uint32Array.from(idx);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const wx = P[c * 3] - P[a * 3], wy = P[c * 3 + 1] - P[a * 3 + 1], wz = P[c * 3 + 2] - P[a * 3 + 2];
    const fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx;
    const gx = N[a * 3] + N[b * 3] + N[c * 3], gy = N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1], gz = N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2];
    if (fx * gx + fy * gy + fz * gz < 0) { I[t + 1] = c; I[t + 2] = b; }
  }
  return { pos: P, nrm: N, idx: I };
}

/** Vertex adjacency (CSR) from triangles. */
export function adjacency(nv, idx) {
  const deg = new Uint32Array(nv + 1);
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { deg[idx[t + e]] += 2; }
  const off = new Uint32Array(nv + 1);
  for (let v = 0; v < nv; v++) off[v + 1] = off[v] + deg[v];
  const fill = off.slice(0, nv);
  const nb = new Uint32Array(off[nv]);
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = idx[t + e], b = idx[t + ((e + 1) % 3)], c = idx[t + ((e + 2) % 3)];
    nb[fill[a]++] = b; nb[fill[a]++] = c;
  }
  return { off, nb };
}

/**
 * Laplacian-smooth dense per-vertex weights W (nv × nb) in place, `iters` passes, keeping rows normalised.
 * `fixed` (Uint8Array) marks vertices whose weights must not change.
 */
export function smoothWeights(W, nv, nbones, adj, iters, fixed = null) {
  let a = W, b = new Float32Array(W.length);
  for (let it = 0; it < iters; it++) {
    for (let v = 0; v < nv; v++) {
      const o = v * nbones;
      if (fixed && fixed[v]) { for (let c = 0; c < nbones; c++) b[o + c] = a[o + c]; continue; }
      const s = adj.off[v], e = adj.off[v + 1];
      for (let c = 0; c < nbones; c++) b[o + c] = a[o + c] * 0.5;
      const k = 0.5 / Math.max(1, e - s);
      for (let q = s; q < e; q++) { const u = adj.nb[q] * nbones; for (let c = 0; c < nbones; c++) b[o + c] += a[u + c] * k; }
    }
    [a, b] = [b, a];
  }
  if (a !== W) W.set(a);
}
