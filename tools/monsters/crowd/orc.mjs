// The orc of the crowd: a broad green brute. From above: dark fur over the shoulders, iron on the left one, a bare green
// skull with a black topknot pushed forward, thick green arms, a red cloth at the belt.
const SKIN = 0x5b6b38, SKIN_DK = 0x404f28, FUR = 0x3b2c20, FUR_LT = 0x6a5238, IRON = 0x44464c, IRON_LT = 0x64666b, TROUSER = 0x2c241d, RAG = 0x74261a, BELT = 0x7a5230, HAIR = 0x17120f, TUSK = 0xe0d2a6;

export default function orc(c) {
  const far = c.far, n = far ? 3 : 6, m = far ? 6 : 8;
  for (const [s, d] of [[1, 'l'], [-1, 'r']]) {
    c.set({ rough: 0.8 });
    c.tube([{ p: [s * 0.11, 0.93, 0], r: [0.12, 0.13], bone: `thigh_${d}`, hex: TROUSER }, { p: [s * 0.135, 0.47, 0.05], r: [0.085, 0.09], bone: `calf_${d}`, hex: FUR }, { p: [s * 0.14, 0.05, -0.02], r: [0.075, 0.08], bone: `foot_${d}`, hex: FUR }], n, [0, 0, 1], { open: 3 });
    c.spike([[s * 0.07, 0.005, -0.09], [s * 0.225, 0.005, -0.09], [s * 0.145, 0.13, -0.05]], [s * 0.17, 0.01, 0.27], `foot_${d}`, FUR);
    c.set({ rough: 0.62 });
    c.tube([{ p: [s * 0.27, 1.44, 0.03], r: [0.15, 0.15], bone: `upperarm_${d}`, hex: SKIN }, { p: [s * 0.46, 1.45, 0.01], r: [0.12, 0.125], bone: `upperarm_${d}`, hex: SKIN }, { p: [s * 0.62, 1.44, 0], r: [0.085, 0.09], bone: `lowerarm_${d}`, hex: SKIN }, { p: [s * 0.72, 1.44, 0.01], r: [0.105, 0.105], bone: `lowerarm_${d}`, hex: s > 0 ? IRON : FUR }, { p: [s * 0.87, 1.44, 0.02], r: [0.08, 0.08], bone: `hand_${d}`, hex: SKIN_DK }, { p: [s * 1.04, 1.42, 0.03], r: [0.075, 0.1], bone: `hand_${d}`, hex: SKIN_DK }].filter((_, i) => !far || (i !== 1 && i !== 3)), n, [0, 1, 0], { open: 1 });
  }
  c.set({ rough: 0.75 });
  c.tube([{ p: [0, 0.86, -0.02], r: [0.2, 0.17], bone: 'pelvis', hex: TROUSER }, { p: [0, 0.98, -0.01], r: [0.19, 0.17], bone: 'pelvis', hex: BELT }, { p: [0, 1.05, 0], r: [0.2, 0.18], bone: 'spine_01', hex: SKIN_DK }, { p: [0, 1.28, 0.03], r: [0.3, 0.22], bone: 'spine_02', hex: SKIN }, { p: [0, 1.5, 0.08], r: [0.2, 0.15], bone: 'spine_03', hex: SKIN }], m, [0, 0, 1], { open: 1 });
  // fur over neck and shoulders, lighter tips
  c.set({ rough: 0.8 });
  { const k = far ? 6 : 10, ring = (rx, rz, y, zz, jag) => Array.from({ length: k }, (_, i) => { const t = (i / k) * 6.283, j = i % 2 ? jag : 0; return [Math.cos(t) * (rx + j), y - j * 0.8, zz + Math.sin(t) * (rz + j)]; }), a = ring(0.13, 0.11, 1.6, 0.09, 0), b = ring(0.33, 0.25, 1.46, 0.02, 0.05);
    for (let i = 0; i < k; i++) { const q = (i + 1) % k, up = (p) => [p[0], 0.45, p[2] - 0.05], v = (p, hex) => c.vert(p, up(p), 'spine_03', hex); c.tri(v(a[i], FUR), v(a[q], FUR), v(b[i], FUR_LT)); c.tri(v(a[q], FUR), v(b[q], FUR_LT), v(b[i], FUR_LT)); } }
  // head: pushed forward, heavy jaw with tusks, topknot
  c.set({ rough: 0.6, bald: true });
  c.tube([{ p: [0, 1.6, 0.1], r: [0.09, 0.1], bone: 'Head', hex: SKIN }, { p: [0, 1.65, 0.2], r: [0.13, 0.135], bone: 'Head', hex: SKIN, k: 1.1 }, { p: [0, 1.62, 0.32], r: [0.125, 0.125], bone: 'Head', hex: SKIN, k: 1.1 }, { p: [0, 1.54, 0.41], r: [0.085, 0.07], bone: 'Head', hex: SKIN, k: 0.9 }].filter((_, i) => !far || i !== 0), far ? 5 : 7, [0, 1, 0]);
  for (const s of [1, -1]) {
    c.spike([[s * 0.11, 1.6, 0.2], [s * 0.11, 1.68, 0.18], [s * 0.1, 1.63, 0.26]], [s * 0.27, 1.7, 0.12], 'Head', SKIN_DK);
    c.set({ rough: 0.5 }); c.spike([[s * 0.04, 1.51, 0.4], [s * 0.085, 1.51, 0.37], [s * 0.06, 1.5, 0.43]], [s * 0.085, 1.65, 0.46], 'Head', TUSK); c.set({ rough: 0.6 });
  }
  c.set({ rough: 0.8 }); c.spike([[-0.04, 1.755, 0.12], [0.04, 1.755, 0.12], [0, 1.77, 0.3]], [0.03, 1.72, -0.3], 'Head', HAIR); // lies back: standing up, the camera saw it end-on, as a hole in the head
  // iron on the left shoulder, with a spike; a strap on the right
  c.set({ rough: 0.5, metal: 0.5 });
  { const k = far ? 5 : 7, rim = Array.from({ length: k }, (_, i, t = (i / k) * 6.283) => [0.36 + Math.cos(t) * 0.16, 1.51 - Math.cos(t) * 0.07, 0.03 + Math.sin(t) * 0.17]); c.spike(rim, [0.37, 1.65, 0.03], 'clavicle_l', IRON_LT, IRON); }
  c.spike([[0.33, 1.6, -0.02], [0.41, 1.58, -0.02], [0.37, 1.59, 0.07]], [0.43, 1.8, 0.02], 'clavicle_l', IRON, IRON_LT);
  c.set({ rough: 0.92 });
  c.sheet([[[-0.12, 1.0, 0.17], [0.12, 1.0, 0.17]], [[-0.1, 0.55, 0.2], [0.1, 0.6, 0.2]]], [0, 0.2, 1], ['pelvis'], RAG, { fade: 0.7 });
  c.sheet([[[-0.15, 1.01, -0.18], [0.15, 1.01, -0.18]], [[-0.13, 0.52, -0.27], [0.15, 0.58, -0.25]]], [0, 0.35, -1], ['pelvis'], RAG, { fade: 0.7, round: 0.8 });
}
