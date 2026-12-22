// The hex shaman of the crowd: a hunched teal figure under a pale fur, a big bone mask with red hair, a crooked staff with
// a green flame as tall as itself.
const SKIN = 0x4fa09a, SKIN_DK = 0x2f6462, ROBE = 0x4a3226, ROBE_DK = 0x2c1e18, FUR = 0x8a7454, FUR_LT = 0xbca67e, BONE = 0xe0d2aa, HAIR = 0xc8461c, WOOD = 0x9a7a50, RAG = 0x8a2413, GLOW = 0x9aff5a;
const UP = [0.95, 0.31, 0.02];

export default function shaman(c) {
  const far = c.far, n = far ? 3 : 5, m = far ? 6 : 8;
  for (const [s, d] of [[1, 'l'], [-1, 'r']]) {
    c.set({ rough: 0.65 });
    c.tube([{ p: [s * 0.1, 0.95, 0], r: [0.07, 0.07], bone: `thigh_${d}`, hex: SKIN }, { p: [s * 0.12, 0.53, 0.07], r: [0.05, 0.05], bone: `calf_${d}`, hex: SKIN }, { p: [s * 0.12, 0.05, -0.02], r: [0.035, 0.05], bone: `foot_${d}`, hex: SKIN_DK }], n, [0, 0, 1], { open: 3 });
    c.spike([[s * 0.07, 0.005, -0.06], [s * 0.18, 0.005, -0.06], [s * 0.12, 0.1, -0.04]], [s * 0.13, 0.01, 0.2], `foot_${d}`, SKIN_DK);
    c.tube([{ p: [s * 0.18, 1.48, 0.05], r: [0.09, 0.09], bone: `upperarm_${d}`, hex: ROBE }, { p: [s * 0.4, 1.48, 0.03], r: [0.055, 0.055], bone: `upperarm_${d}`, hex: SKIN }, { p: [s * 0.6, 1.48, 0.02], r: [0.05, 0.05], bone: `lowerarm_${d}`, hex: SKIN }, { p: [s * 0.94, 1.47, 0.04], r: [0.045, 0.06], bone: `hand_${d}`, hex: SKIN }].filter((_, i) => !far || i !== 2), n, [0, 1, 0], { open: 1 });
  }
  c.set({ rough: 0.85 });
  c.tube([{ p: [0, 0.6, -0.02], r: [0.21, 0.19], bone: 'pelvis', hex: ROBE_DK }, { p: [0, 1.02, -0.02], r: [0.14, 0.12], bone: 'pelvis', hex: ROBE }, { p: [0, 1.3, 0.01], r: [0.18, 0.14], bone: 'spine_02', hex: ROBE }, { p: [0, 1.55, 0.09], r: [0.11, 0.09], bone: 'spine_03', hex: ROBE }], m, [0, 0, 1], { open: 1 });
  // the fur over neck and shoulders
  { const k = far ? 6 : 10, a = [], b = []; for (let i = 0; i < k; i++) { const t = (i / k) * 6.283, j = i % 2 ? 0.05 : 0; a.push([Math.cos(t) * 0.09, 1.62, 0.1 + Math.sin(t) * 0.08]); b.push([Math.cos(t) * (0.27 + j), 1.43 - j, 0.02 + Math.sin(t) * (0.22 + j)]); }
    const v = (p, hex) => c.vert(p, [p[0], 0.4, p[2] - 0.05], 'spine_03', hex); for (let i = 0; i < k; i++) { const q = (i + 1) % k; c.tri(v(a[i], FUR), v(a[q], FUR), v(b[i], FUR_LT)); c.tri(v(a[q], FUR), v(b[q], FUR_LT), v(b[i], FUR_LT)); } }
  // bone mask, larger than the head; red hair behind it
  c.set({ rough: 0.55 });
  c.tube([{ p: [0, 1.75, 0.12], r: [0.12, 0.12], bone: 'Head', hex: BONE }, { p: [0, 1.74, 0.26], r: [0.15, 0.14], bone: 'Head', hex: BONE }, { p: [0, 1.62, 0.44], r: [0.06, 0.06], bone: 'Head', hex: BONE }], m, [0, 1, 0]);
  for (const s of [1, -1]) c.spike([[s * 0.1, 1.78, 0.16], [s * 0.1, 1.86, 0.18], [s * 0.12, 1.8, 0.25]], [s * 0.34, 1.98, 0.1], 'Head', BONE);
  c.set({ rough: 0.85 });
  c.spike([[-0.09, 1.82, 0.14], [0.09, 1.82, 0.14], [0, 1.9, 0.18]], [0, 1.6, -0.24], 'Head', HAIR);
  c.set({ rough: 0.92 }); c.sheet([[[-0.09, 1.02, 0.13], [0.09, 1.02, 0.13]], [[-0.08, 0.5, 0.19], [0.09, 0.56, 0.19]]], [0, 0.2, 1], ['pelvis'], RAG, { fade: 0.7 });
  // the staff
  const G = [c.at('hand_r')[0] - 0.08, c.at('hand_r')[1] - 0.01, c.at('hand_r')[2] + 0.02], held = (u, z = 0) => G.map((v, e) => v + UP[e] * u + (e === 2 ? z : 0));
  c.set({ rough: 0.85 });
  c.tube([{ p: held(-0.95), r: [0.034, 0.034], bone: 'hand_r', hex: WOOD }, { p: held(0.75), r: [0.04, 0.04], bone: 'hand_r', hex: WOOD }], far ? 4 : 5, [0, 0, 1], { open: 3 });
  c.spike([held(0.7, -0.05), held(0.7, 0.05), held(0.8)], held(1.02, 0.16), 'hand_r', WOOD, BONE);
  c.set({ glow: true });
  { const e = held(0.86), ring = [[0, -0.05, -0.06], [0, -0.05, 0.06], [0, 0.08, 0]].map((o) => e.map((v, i) => v + o[i])); c.spike(ring, held(1.2), 'hand_r', GLOW, 0xd8ff90); c.spike(ring, held(0.76), 'hand_r', GLOW); }
}
