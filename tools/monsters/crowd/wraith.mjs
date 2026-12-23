// The wraith of the crowd: from above a pale cowl with a black mouth under a crown of ice, long bone arms with hooked claws, and
// a dark shroud torn into strips that stream out behind. The shroud is a deep blue and the cowl near white: it reads on snow and ash.
const ROBE = 0x1a2b4c, ROBE_DK = 0x0f1a30, COWL = 0xc4d6e4, BONE = 0xa9b7c0, VOID = 0x05080c, ICE = 0xbfefff, EYE = 0x8af0ff, CLAW = 0x2c4252, TIP = 0x283f62;

export default function wraith(c) {
  const far = c.far, n = far ? 4 : 5;
  const sweep = (y) => -0.55 * Math.min(1, Math.max(0, (1.15 - y) / 1.05)) ** 1.5;
  c.set({ rough: 0.85 });
  c.tube([{ p: [0, 0.98, -0.05], r: [0.1, 0.08], bone: 'pelvis', hex: ROBE_DK }, { p: [0, 1.2, -0.03], r: [0.125, 0.09], bone: 'spine_02', hex: ROBE }, { p: [0, 1.42, -0.01], r: [0.17, 0.11], bone: 'spine_03', hex: ROBE }, { p: [0, 1.52, 0.02], r: [0.1, 0.09], bone: 'spine_03', hex: ROBE }].filter((_, i) => !far || i !== 1), far ? 5 : 6, [0, 0, 1], { open: 3 });
  // the shroud: broad strips from the waist, narrowing to points, each on its own way back
  const strips = far ? [[0.6, 0.35], [-0.6, 0.3], [2.3, 0.06], [-2.3, 0.1], [3.14, 0.02]] : [[0.35, 0.42], [-0.5, 0.34], [1.35, 0.2], [-1.35, 0.26], [2.2, 0.05], [-2.2, 0.12], [2.85, 0.0], [-2.9, 0.18]];
  strips.forEach(([a, end], i) => {
    const w = (far ? 0.13 : 0.1) * (1 + (i % 3) * 0.12), rows = [], ys = far ? [1.14, 0.66, end] : [1.2, 0.86, 0.5, end];
    ys.forEach((y, k) => { const t = k / (ys.length - 1), r = 0.1 + 0.17 * t, b = a + 0.3 * Math.sin(i * 2.1 + k * 1.3) * t, m = [Math.sin(b) * r, y, Math.cos(b) * r * 0.8 + sweep(y)], h = w * (1 - t) ** 0.7; rows.push(k === ys.length - 1 ? [m, m] : [[m[0] - Math.cos(b) * h, y, m[2] + Math.sin(b) * h], [m[0] + Math.cos(b) * h, y - 0.03, m[2] - Math.sin(b) * h]]); });
    c.set({ rough: 0.92 }); c.sheet(rows, [Math.sin(a), 0.35, Math.cos(a)], far ? ['pelvis', 'thigh_l', 'calf_l'] : ['pelvis', 'pelvis', 'thigh_l', 'calf_l'], i % 2 ? ROBE : TIP, { fade: 0.6 });
  });
  // the cowl: high at the back, a peak over the brow, open in front
  c.set({ rough: 0.85 });
  c.tube([{ p: [0, 1.5, -0.03], r: [0.12, 0.09], bone: 'Head', hex: ROBE }, { p: [0, 1.6, 0.0], r: [0.135, 0.15], bone: 'Head', hex: COWL }, { p: [0, 1.64, 0.12], r: [0.13, 0.14], bone: 'Head', hex: COWL }, { p: [0, 1.61, 0.225], r: [0.1, 0.12], bone: 'Head', hex: COWL }].filter((_, i) => !far || i !== 0), far ? 5 : 7, [0, 1, 0], { open: 2 });
  c.set({ rough: 1 }); // the dark inside, a little below the rim, and two cold eyes
  c.spike(Array.from({ length: far ? 4 : 5 }, (_, i, t = (i / (far ? 4 : 5)) * 6.283 + 0.6) => [Math.cos(t) * 0.09, 1.6 + Math.sin(t) * 0.105, 0.222]), [0, 1.59, 0.226], 'Head', VOID);
  c.set({ rough: 0.3, glow: 1 });
  for (const s of [1, -1]) c.tri(...[[s * 0.02, 1.6, 0.236], [s * 0.065, 1.625, 0.236], [s * 0.055, 1.585, 0.236]].map((p) => c.vert(p, [0, 0.5, 1], 'Head', EYE)));
  c.set({ rough: 0.2, glow: 0.35 });
  for (let i = 0, k = far ? 3 : 6; i < k; i++) { const a = (i / (k - 1) - 0.5) * 2.7, h = 0.13 + (i % 2) * 0.05 + (1 - Math.abs(a) / 1.35) * 0.08, b = [Math.sin(a) * 0.12, 1.7 - Math.abs(a) * 0.03, 0.03 - Math.cos(a) * 0.05], q = far ? 0.045 : 0.032; c.spike([[b[0] - q, b[1], b[2]], [b[0] + q, b[1], b[2]], [b[0], b[1], b[2] + q * 1.4]], [b[0] * 1.6, b[1] + h, b[2] - 0.07], 'Head', ICE); }
  for (const [s, d] of [[1, 'l'], [-1, 'r']]) {
    c.set({ rough: 0.7 });
    c.tube([{ p: [s * 0.13, 1.47, 0], r: [0.075, 0.07], bone: `upperarm_${d}`, hex: ROBE }, { p: [s * 0.34, 1.46, 0], r: [0.06, 0.055], bone: `upperarm_${d}`, hex: ROBE }, { p: [s * 0.5, 1.48, 0], r: [0.038, 0.038], bone: `lowerarm_${d}`, hex: BONE }, { p: [s * 0.88, 1.48, 0.02], r: [0.034, 0.034], bone: `hand_${d}`, hex: BONE }, { p: [s * 0.99, 1.475, 0.03], r: [0.05, 0.065], bone: `hand_${d}`, hex: BONE }].filter((_, i) => !far || i !== 1), far ? 3 : n, [0, 1, 0]);
    if (!far) { c.set({ rough: 0.92 }); c.sheet([[[s * 0.16, 1.44, -0.05], [s * 0.42, 1.45, -0.02]], [[s * 0.24, 1.24, -0.08], [s * 0.4, 1.3, -0.05]]], [0, 0.3, -1], [`upperarm_${d}`], ROBE, { fade: 0.6 }); }
    c.set({ rough: 0.35 });
    for (const z of far ? [0.08, -0.03] : [0.1, 0.03, -0.045]) c.spike([[s * 1.0, 1.465, z - 0.018], [s * 1.0, 1.465, z + 0.022], [s * 1.0, 1.5, z]], [s * 1.23, 1.36, z * 1.7], `hand_${d}`, BONE, CLAW);
  }
}
