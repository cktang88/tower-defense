// The ogre of the crowd: a hill of olive muscle with a bear skin over the hump, a small head slung in front, iron on one
// shoulder, arms down to the knees; the club of the sculpt.
const SKIN = 0x5c5a3a, SKIN_LT = 0x726e4c, SKIN_DK = 0x434128, FUR = 0x4a2e1b, FUR_LT = 0x7a5232, IRON = 0x4a4a4e, IRON_LT = 0x6c6d72, LEATHER = 0x2e2118, RAG = 0x54402c, BELT = 0x6a4628, TUSK = 0xe0d2a6;

export default function ogre(c) {
  const far = c.far, n = far ? 4 : 7, m = far ? 7 : 11;
  for (const [s, d] of [[1, 'l'], [-1, 'r']]) {
    c.set({ rough: 0.85 });
    c.tube([{ p: [s * 0.3, 1.35, -0.03], r: [0.3, 0.32], bone: `thigh_${d}`, hex: LEATHER }, { p: [s * 0.37, 0.78, 0.1], r: [0.2, 0.22], bone: `calf_${d}`, hex: SKIN_DK }, { p: [s * 0.38, 0.12, -0.03], r: [0.17, 0.18], bone: `foot_${d}`, hex: SKIN_DK }], n, [0, 0, 1], { open: 3 });
    c.spike([[s * 0.2, 0.01, -0.18], [s * 0.6, 0.01, -0.18], [s * 0.39, 0.24, -0.1]], [s * 0.42, 0.02, 0.55], `foot_${d}`, SKIN_DK);
    c.tube([{ p: [s * 0.55, 2.48, 0.1], r: [0.34, 0.34], bone: `upperarm_${d}`, hex: SKIN_LT }, { p: [s * 0.95, 2.52, 0.07], r: [0.27, 0.28], bone: `upperarm_${d}`, hex: SKIN }, { p: [s * 1.4, 2.49, 0.04], r: [0.19, 0.2], bone: `lowerarm_${d}`, hex: SKIN }, { p: [s * 1.7, 2.5, 0.05], r: [0.24, 0.24], bone: `lowerarm_${d}`, hex: LEATHER }, { p: [s * 2.0, 2.49, 0.08], r: [0.18, 0.18], bone: `hand_${d}`, hex: SKIN_DK }, { p: [s * 2.4, 2.44, 0.1], r: [0.15, 0.22], bone: `hand_${d}`, hex: SKIN_DK }].filter((_, i) => !far || i !== 1), n, [0, 1, 0], { open: 1 });
  }
  c.tube([{ p: [0, 1.15, -0.03], r: [0.46, 0.4], bone: 'pelvis', hex: LEATHER }, { p: [0, 1.42, 0.02], r: [0.47, 0.44], bone: 'pelvis', hex: BELT }, { p: [0, 1.54, 0.06], r: [0.49, 0.48], bone: 'spine_01', hex: SKIN }, { p: [0, 2.0, 0.06], r: [0.6, 0.48], bone: 'spine_02', hex: SKIN }, { p: [0, 2.45, 0.06], r: [0.6, 0.42], bone: 'spine_03', hex: SKIN }, { p: [0, 2.8, 0.1], r: [0.3, 0.24], bone: 'spine_03', hex: SKIN }], m, [0, 0, 1], { open: 1 });
  // bear skin: over the hump and down the back, ragged at the edge
  { const cols = far ? 4 : 6, P = (u, v) => { const t = (u - 0.5) * 2.5, w = 0.52 + 0.24 * Math.sin(Math.min(1, v * 1.4) * 1.9), y = 3.0 - v * 1.35 - 0.16 * t * t * (1 - v); return [Math.sin(t) * w * (1 - 0.25 * Math.max(0, v - 0.6)), y - (v === 1 ? 0.16 * (Math.round(u * cols) % 2) : 0), 0.24 - Math.cos(t) * (0.52 + 0.28 * Math.sin(Math.min(1, v * 1.3) * 2)) * (v ? 1 : 0.5)]; };
    const rows = far ? [0, 0.4, 1] : [0, 0.25, 0.6, 1], ids = rows.map((v, r) => Array.from({ length: cols + 1 }, (_, k) => { const p = P(k / cols, v); return c.vert(p, [p[0], 0.45 - v * 0.2, p[2] - 0.2], r === rows.length - 1 ? 'spine_01' : r === rows.length - 2 && r ? 'spine_02' : 'spine_03', r === rows.length - 1 ? FUR_LT : FUR); }));
    for (let r = 0; r + 1 < rows.length; r++) for (let k = 0; k < cols; k++) { c.tri(ids[r][k], ids[r][k + 1], ids[r + 1][k]); c.tri(ids[r][k + 1], ids[r + 1][k + 1], ids[r + 1][k]); } }
  // head
  c.set({ rough: 0.8 });
  c.tube([{ p: [0, 2.78, 0.3], r: [0.2, 0.2], bone: 'Head', hex: SKIN_LT }, { p: [0, 2.77, 0.48], r: [0.23, 0.22], bone: 'Head', hex: SKIN_LT }, { p: [0, 2.68, 0.68], r: [0.21, 0.2], bone: 'Head', hex: SKIN_LT }, { p: [0, 2.52, 0.8], r: [0.14, 0.11], bone: 'Head', hex: SKIN }], far ? 6 : 8, [0, 1, 0], { open: 1 });
  for (const s of [1, -1]) {
    c.spike([[s * 0.19, 2.66, 0.44], [s * 0.19, 2.82, 0.42], [s * 0.17, 2.74, 0.54]], [s * 0.38, 2.82, 0.34], 'Head', SKIN);
    c.spike([[s * 0.07, 2.46, 0.76], [s * 0.15, 2.46, 0.72], [s * 0.11, 2.45, 0.83]], [s * 0.15, 2.74, 0.88], 'Head', TUSK);
  }
  // iron plate on the left shoulder with a spike
  c.set({ rough: 0.75, metal: 0.2 });
  { const k = far ? 6 : 8, rim = Array.from({ length: k }, (_, i, t = (i / k) * 6.283) => [0.66 + Math.cos(t) * 0.32, 2.72 - Math.cos(t) * 0.12, 0.1 + Math.sin(t) * 0.36]); c.spike(rim, [0.66, 2.98, 0.1], 'clavicle_l', IRON_LT, IRON); }
  c.spike([[0.6, 2.88, 0.02], [0.74, 2.85, 0.02], [0.67, 2.86, 0.17]], [0.78, 3.2, 0.08], 'clavicle_l', IRON, IRON_LT);
  c.set({ rough: 0.92 });
  c.sheet([[[-0.28, 1.42, 0.45], [0.28, 1.42, 0.45]], [[-0.22, 0.7, 0.5], [0.24, 0.8, 0.5]]], [0, 0.2, 1], ['pelvis'], RAG, { fade: 0.7 });
  c.sheet([[[-0.3, 1.44, -0.43], [0.3, 1.44, -0.43]], [[-0.26, 0.66, -0.52], [0.28, 0.78, -0.5]]], [0, 0.3, -1], ['pelvis'], RAG, { fade: 0.7, round: 0.7 });
}
