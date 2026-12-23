// The skeleton of the crowd: a legionary. From above: a dark iron helmet over a pale skull, pale bare ribs and arms, the big shield and the spear of the sculpt.
const BONE = 0xd2c5a6, BONE_DK = 0x4c4436, SHIN = 0x8c8069, IRON = 0x2f2b29, IRON_LT = 0x3a3633, RIBS = 0xc6b898, RAG = 0x2c211a, RED = 0x74281a, DARK = 0x17120f, BRASS = 0x5a4e38;

export default function skeleton(c) {
  const far = c.far, n = far ? 3 : 5, m = far ? 5 : 8;
  for (const [s, d] of [[1, 'l'], [-1, 'r']]) {
    c.set({ rough: 0.6 });
    c.tube([{ p: [s * 0.09, 0.94, 0], r: [0.042, 0.042], bone: `thigh_${d}`, hex: SHIN }, { p: [s * 0.1, 0.51, 0.02], r: [0.045, 0.045], bone: `calf_${d}`, hex: SHIN }, { p: [s * 0.1, 0.06, -0.02], r: [0.032, 0.032], bone: `foot_${d}`, hex: BONE_DK }], n, [0, 0, 1], { open: 3 });
    if (!far) c.spike([[s * 0.06, 0.005, -0.06], [s * 0.16, 0.005, -0.06], [s * 0.105, 0.09, -0.04]], [s * 0.12, 0.01, 0.2], `foot_${d}`, BONE_DK);
    c.tube([{ p: [s * 0.2, 1.44, 0], r: [0.042, 0.042], bone: `upperarm_${d}`, hex: BONE }, { p: [s * 0.47, 1.43, -0.02], r: [0.04, 0.04], bone: `lowerarm_${d}`, hex: BONE }, { p: [s * 0.72, 1.43, 0], r: [0.036, 0.036], bone: `hand_${d}`, hex: BONE }, { p: [s * 0.86, 1.42, 0.01], r: [0.03, 0.055], bone: `hand_${d}`, hex: BONE_DK }], n, [0, 1, 0], { open: 1 });
    // iron over the left shoulder
    c.set({ rough: 0.55, metal: 0.4 });
    if (s > 0) c.spike(Array.from({ length: far ? 4 : 6 }, (_, i, t = (i / (far ? 4 : 6)) * 6.283) => [s * (0.22 + Math.cos(t) * 0.11), 1.46 - Math.cos(t) * 0.05, Math.sin(t) * 0.11]), [s * 0.21, 1.56, 0], `clavicle_${d}`, IRON_LT, IRON);
  }
  // ribs, spine, a short skirt of grave rags
  c.set({ rough: 0.7 });
  c.tube([{ p: [0, 1.02, -0.01], r: [0.06, 0.055], bone: 'spine_01', hex: BONE_DK }, { p: [0, 1.14, -0.03], r: [0.11, 0.085], bone: 'spine_02', hex: RIBS }, { p: [0, 1.32, -0.03], r: [0.17, 0.12], bone: 'spine_03', hex: RIBS }, { p: [0, 1.5, 0], r: [0.1, 0.07], bone: 'spine_03', hex: RIBS }], m, [0, 0, 1], { open: 1 });
  c.set({ rough: 0.92 });
  c.tube([{ p: [0, 1.03, 0], r: [0.13, 0.11], bone: 'pelvis', hex: RAG }, { p: [0, 0.8, 0], r: [0.16, 0.14], bone: 'pelvis', hex: RAG, k: 0.6 }], m, [0, 0, 1], { open: 2 });
  // skull: pale face with dark sockets under the helmet
  c.set({ rough: 0.55 });
  c.tube([{ p: [0, 1.68, 0.02], r: [0.085, 0.07], bone: 'Head', hex: BONE, k: 1.1 }, { p: [0, 1.6, 0.075], r: [0.085, 0.085], bone: 'Head', hex: BONE, k: 1.1 }, { p: [0, 1.5, 0.09], r: [0.05, 0.05], bone: 'Head', hex: BONE }], far ? 5 : 7, [0, 0, 1], { open: 1 });
  if (!far) { c.set({ rough: 0.9 }); for (const s of [1, -1]) c.sheet([[[s * 0.012, 1.655, 0.165], [s * 0.06, 1.65, 0.145]], [[s * 0.02, 1.61, 0.172], [s * 0.055, 1.61, 0.155]]], [0, 0, 1], ['Head'], DARK); }
  c.set({ rough: 0.5, metal: 0.45 });
  { const k = far ? 6 : 8, ring = (r, y, z) => Array.from({ length: k }, (_, i, t = (i / k) * 6.283) => [Math.cos(t) * r, y, z + Math.sin(t) * r * 1.15]), a = ring(0.135, 1.665, 0.02), b = ring(0.1, 1.77, 0.02), v = (p, hex, up) => c.vert(p, [p[0], up, p[2] - 0.02], 'Head', hex);
    for (let i = 0; i < k; i++) { const q = (i + 1) % k; c.tri(v(a[i], BRASS, 0.02), v(a[q], BRASS, 0.02), v(b[i], IRON, 0.1)); c.tri(v(a[q], BRASS, 0.02), v(b[q], IRON, 0.1), v(b[i], IRON, 0.1)); c.tri(v(b[i], IRON, 0.1), v(b[q], IRON, 0.1), c.vert([0, 1.83, 0.02], [0, 1, 0], 'Head', IRON_LT)); } }
  // the crest: a dull red ridge from brow to nape, on the swordsmen only, one in five
  c.set({ rough: 0.92, kit: 0b1000 });
  for (const s of [1, -1]) c.sheet([[[0, 1.86, 0.17], [0, 1.95, 0.02], [0, 1.84, -0.17]], [[s * 0.035, 1.76, 0.13], [s * 0.045, 1.81, 0.02], [s * 0.035, 1.72, -0.15]]], [s, 0.7, 0], ['Head'], RED);
}
