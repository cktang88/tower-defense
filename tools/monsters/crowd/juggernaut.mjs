// The Juggernaut of the crowd: from above, shoulders of spiked iron wider than the back, a narrow ridge of overlapping plates
// with fire between them, and in front of it all a steel helmet with a burning visor between pale ram's horns. The hammer
// is the sculpt's: it breaks the round outline on one side.
const HIDE = 0x46341f, HIDE_DK = 0x2c2116, IRON = 0x383b42, IRON_LT = 0xc8cbd0, IRON_DK = 0x26272b, HELM = 0x8c9098, HORN = 0xbcab80, BONE = 0xd6c8a2, FIRE = 0xff6a1c, RAG = 0x6a2016;

export default function juggernaut(c) {
  const far = c.far, n = far ? 5 : 7, m = far ? 7 : 11, iron = { rough: 0.75, metal: 0.3, how: 'iron' }, fire = { glow: true, rough: 0.5 };
  for (const [s, d] of [[1, 'l'], [-1, 'r']]) {
    c.set({ rough: 0.8 });
    c.tube([{ p: [s * 0.36, 1.45, -0.24], r: [0.33, 0.36], bone: `thigh_${d}`, hex: HIDE }, { p: [s * 0.44, 0.86, 0.02], r: [0.26, 0.28], bone: `calf_${d}`, hex: IRON_DK }, { p: [s * 0.46, 0.14, -0.08], r: [0.23, 0.25], bone: `foot_${d}`, hex: HIDE_DK }], n, [0, 0, 1], { open: 3 });
    c.spike([[s * 0.24, 0.01, -0.28], [s * 0.7, 0.01, -0.28], [s * 0.47, 0.26, -0.16]], [s * 0.5, 0.02, 0.5], `foot_${d}`, HIDE_DK);
    c.tube([{ p: [s * 0.62, 2.34, 0.32], r: [0.32, 0.32], bone: `upperarm_${d}`, hex: HIDE }, { p: [s * 1.0, 2.34, 0.31], r: [0.25, 0.26], bone: `upperarm_${d}`, hex: HIDE }, { p: [s * 1.36, 2.34, 0.3], r: [0.21, 0.21], bone: `lowerarm_${d}`, hex: HIDE }, { p: [s * 1.96, 2.34, 0.34], r: [0.23, 0.23], bone: `lowerarm_${d}`, hex: HIDE }, { p: [s * 2.28, 2.3, 0.35], r: [0.2, 0.22], bone: `hand_${d}`, hex: HIDE_DK }], n, [0, 1, 0], { open: 1 });
    c.set(iron); c.tube([{ p: [s * 1.56, 2.34, 0.32], r: [0.29, 0.29], bone: `lowerarm_${d}`, hex: IRON_LT }, { p: [s * 1.63, 2.34, 0.32], r: [0.29, 0.29], bone: `lowerarm_${d}`, hex: IRON }, { p: [s * 1.94, 2.34, 0.34], r: [0.25, 0.25], bone: `lowerarm_${d}`, hex: IRON }], n, [0, 1, 0], { open: 3 });
    c.set(fire); c.tube([{ p: [s * 1.36, 2.34, 0.3], r: [0.245, 0.245], bone: `lowerarm_${d}`, hex: FIRE }, { p: [s * 1.47, 2.34, 0.31], r: [0.265, 0.265], bone: `lowerarm_${d}`, hex: FIRE }], n, [0, 1, 0], { open: 3 });
    // the shoulder: a dome with a light rim and three spikes
    c.set(iron);
    { const k = far ? 7 : 9, C = [0.76, 2.62, 0.2], at = (t, r, y) => [s * (C[0] + Math.cos(t) * r + y * 0.35), C[1] + y - Math.cos(t) * r * 0.4, C[2] + Math.sin(t) * r * 1.06], ring = (r, y) => Array.from({ length: k }, (_, i) => at((i / k) * 6.283, r, y)), a = ring(0.52, -0.02), b = ring(0.4, 0.13);
      c.patch(0.5 * 6.3, 0.2, `clavicle_${d}`, 'iron');
      a.forEach((p, i) => { const q = (i + 1) % k, o = [C[0] * s, C[1] - 0.35, C[2]], v = (x, u, w) => c.spot(c.vert(x, x.map((y, e) => y - o[e]), `clavicle_${d}`, IRON_LT), (u / k) * 3.15, w); c.tri(v(p, i, 0), v(a[q], i + 1, 0), v(b[i], i, 0.2)); c.tri(v(a[q], i + 1, 0), v(b[q], i + 1, 0.2), v(b[i], i, 0.2)); });
      c.spike(b, at(0, 0, 0.24), `clavicle_${d}`, IRON);
      for (const [x, z, X, Z] of [[0.78, 0.46, 1.3, 0.68], [1.0, 0.16, 1.62, 0.12], [0.78, -0.12, 1.26, -0.46]]) c.spike([[s * x, 2.62, z - 0.1], [s * x, 2.62, z + 0.1], [s * (x - 0.1), 2.84, z]], [s * X, 3.02, Z], `clavicle_${d}`, IRON_DK, IRON); }
    // ram's horns, wide and pale
    c.set({ rough: 0.6, how: 'wood' });
    c.tube([{ p: [s * 0.16, 2.34, 0.9], r: [0.14, 0.14], bone: 'Head', hex: HORN }, { p: [s * 0.58, 2.46, 0.78], r: [0.125, 0.125], bone: 'Head', hex: HORN }, { p: [s * 0.88, 2.24, 0.96], r: [0.1, 0.1], bone: 'Head', hex: HORN }, { p: [s * 0.8, 2.12, 1.28], r: [0.07, 0.07], bone: 'Head', hex: BONE }, { p: [s * 0.62, 2.2, 1.52], r: [0.02, 0.02], bone: 'Head', hex: BONE }], far ? 4 : 5, [0, 1, 0], { open: 3 });
  }
  c.set({ rough: 0.8 });
  c.tube([{ p: [0, 1.22, -0.26], r: [0.48, 0.4], bone: 'pelvis', hex: HIDE_DK }, { p: [0, 1.62, -0.24], r: [0.54, 0.48], bone: 'pelvis', hex: HIDE }, { p: [0, 2.05, 0.02], r: [0.64, 0.56], bone: 'spine_02', hex: HIDE }, { p: [0, 2.5, 0.04], r: [0.66, 0.52], bone: 'spine_03', hex: HIDE }, { p: [0, 2.78, 0.0], r: [0.38, 0.32], bone: 'spine_03', hex: HIDE_DK }], m, [0, 0, 1], { open: 1 });
  c.tube([{ p: [0, 2.44, 0.3], r: [0.36, 0.3], bone: 'neck_01', hex: HIDE }, { p: [0, 2.26, 0.82], r: [0.24, 0.22], bone: 'neck_01', hex: HIDE_DK }], n, [0, 1, 0], { open: 3 });
  // the ridge: plates shingled from nape to loins, each with a light lifted edge, fire in the gap below it
  { const T = [[2.68, 0.46, 0.75, 0.65], [2.96, 0.1, 0.98, 0.2], [2.86, -0.42, 0.72, -0.7], [2.42, -0.66, 0.3, -0.95], [1.94, -0.76, 0.1, -1], [1.5, -0.8, 0, -1]], W = [0.3, 0.42, 0.5, 0.46, 0.4, 0.34], B = ['spine_03', 'spine_03', 'spine_03', 'spine_02', 'spine_01', 'pelvis'], k = far ? 4 : 6;
    const row = (i, lift, slip, w) => { const [y0, z0, uy, uz] = T[i], L = Math.hypot(uy, uz), u = [0, uy / L, uz / L], a = T[Math.min(i + 1, 5)], b = T[Math.max(i - 1, 0)], g = [0, a[0] - b[0], a[1] - b[1]], gl = Math.hypot(...g); return Array.from({ length: k + 1 }, (_, j) => { const t = (j / k - 0.5) * 2.3, x = Math.sin(t) * W[i] * w * 1.1, dn = (1 - Math.cos(t)) * W[i] * 0.75; return { p: [x, y0 + u[1] * (lift - dn) + (g[1] / gl) * slip, z0 + u[2] * (lift - dn) + (g[2] / gl) * slip], n: [Math.sin(t), u[1] * Math.cos(t), u[2] * Math.cos(t)] }; }); };
    const strip = (r0, r1, b0, b1, h0, h1) => { const d = (a, b) => Math.hypot(...a.p.map((v, e) => v - b.p[e])), wide = r0.slice(1).reduce((q, p, j) => q + d(p, r0[j]), 0), long = d(r0[k >> 1], r1[k >> 1]); c.patch(wide, long, b0, 'iron'); const A = r0.map((q, j) => c.spot(c.vert(q.p, q.n, b0, h0), (j / k) * wide, 0)), Z = r1.map((q, j) => c.spot(c.vert(q.p, q.n, b1, h1), (j / k) * wide, long)); for (let j = 0; j < k; j++) { c.tri(A[j], A[j + 1], Z[j]); c.tri(A[j + 1], Z[j + 1], Z[j]); } };
    for (let i = 0; i < 5; i++) {
      c.set(iron); strip(row(i, 0.02, 0, 1), row(i + 1, 0.1, -0.08, 1.04), B[i], B[i + 1], IRON_DK, IRON);
      strip(row(i + 1, 0.1, -0.08, 1.04), row(i + 1, 0.13, 0.03, 1.1), B[i + 1], B[i + 1], IRON_LT, IRON_LT);
      if (i > 0 && i < 4) { c.set(fire); strip(row(i + 1, 0.035, 0.01, 0.8), row(i + 1, 0.05, 0.18, 0.85), B[i + 1], B[i + 1], FIRE, FIRE); }
      if (i < 4) { c.set(iron); const [y, z, uy, uz] = T[i + 1], h = [0.5, 0.52, 0.4, 0.3][i]; c.spike([[-0.09, y, z - 0.06], [0.09, y, z - 0.06], [0, y + 0.02, z + 0.12]], [0, y + uy * h, z + uz * h - 0.2], B[i + 1], IRON_DK, IRON); }
    } }
  // helmet over the ram's skull: steel dome, burning visor, bone snout
  c.set({ rough: 0.6 });
  c.tube([{ p: [0, 2.16, 1.0], r: [0.19, 0.17], bone: 'Head', hex: BONE }, { p: [0, 2.08, 1.42], r: [0.1, 0.09], bone: 'Head', hex: BONE }], far ? 5 : 6, [0, 1, 0], { open: 1 });
  c.set(iron);
  c.tube([{ p: [0, 2.32, 0.66], r: [0.2, 0.14], bone: 'Head', hex: HELM }, { p: [0, 2.33, 0.86], r: [0.29, 0.21], bone: 'Head', hex: HELM }, { p: [0, 2.29, 1.12], r: [0.27, 0.19], bone: 'Head', hex: HELM }], far ? 6 : 8, [0, 1, 0]);
  c.set(fire); c.sheet([[[-0.25, 2.42, 1.09], [0, 2.5, 1.12], [0.25, 2.42, 1.09]], [[-0.24, 2.3, 1.2], [0, 2.35, 1.27], [0.24, 2.3, 1.2]]], [0, 0.7, 0.7], ['Head'], FIRE);
  c.set({ rough: 0.92 });
  c.sheet([[[-0.27, 1.5, 0.2], [0.27, 1.5, 0.2]], [[-0.22, 0.86, 0.3], [0.24, 0.94, 0.3]]], [0, 0.2, 1], ['pelvis'], RAG, { fade: 0.7 });
}
