// The cinder imp of the crowd: a small orange body between two wide wings. The wings are dark red with a bright bony edge,
// fire burns in both hands and at the tip of the tail, pale horns.
const SKIN = 0xc8683a, SKIN_LT = 0xe08a50, SKIN_DK = 0x7a3420, WING = 0x84302a, WING_DK = 0x4a1a1c, EDGE = 0xd8a878, HORN = 0xe6d6b0, FIRE = 0xffc040, EMBER = 0xff6a18;

export default function imp(c) {
  const far = c.far, n = far ? 3 : 5, m = far ? 5 : 7;
  c.set({ rough: 0.6 });
  for (const [s, d] of [[1, 'l'], [-1, 'r']]) {
    c.tube([{ p: [s * 0.065, 0.5, 0], r: [0.05, 0.055], bone: `thigh_${d}`, hex: SKIN_DK }, { p: [s * 0.085, 0.31, 0.09], r: [0.032, 0.034], bone: `calf_${d}`, hex: SKIN_DK }, { p: [s * 0.1, 0.03, 0], r: [0.02, 0.03], bone: `foot_${d}`, hex: SKIN_DK }], 3, [0, 0, 1], { open: 1 });
    c.tube([{ p: [s * 0.08, 0.755, 0.05], r: [0.045, 0.045], bone: `upperarm_${d}`, hex: SKIN_LT }, { p: [s * 0.27, 0.755, 0.04], r: [0.032, 0.032], bone: `lowerarm_${d}`, hex: SKIN }, { p: [s * 0.46, 0.75, 0.05], r: [0.035, 0.04], bone: `hand_${d}`, hex: SKIN_DK }], n, [0, 1, 0], { open: 1 });
    c.set({ glow: true });
    c.spike([[s * 0.45, 0.76, 0.0], [s * 0.53, 0.76, 0.04], [s * 0.46, 0.76, 0.11]], [s * 0.48, 0.93, 0.07], `hand_${d}`, FIRE, EMBER);
    // wing: three fingers, a skin between them, a bright edge all along the front
    c.set({ rough: 0.65 });
    const root = [s * 0.05, 0.76, -0.06], bend = [s * 0.24, 1.0, -0.11], tip = [s * 0.62, 0.95, -0.2], f1 = [s * 0.5, 0.62, -0.25], f2 = [s * 0.27, 0.5, -0.24], low = [s * 0.06, 0.5, -0.11], w = `wing_${d}`;
    for (const side of [1, -1]) { const N = [0, 0.25 * side, -side], v = (p, hex) => c.vert(p, N, w, hex), fan = [root, tip, f1, f2, low]; for (let i = 1; i < 4; i++) c.tri(v(i === 1 ? bend : root, WING_DK), v(fan[i], WING), v(fan[i + 1], WING)); c.tri(v(root, WING_DK), v(bend, WING), v(f1, WING)); }
    const strip = (a, b, r) => c.tube([{ p: a, r: [r, r], bone: w, hex: EDGE }, { p: b, r: [r * 0.6, r * 0.6], bone: w, hex: EDGE }], 3, [0, 0, 1], { open: 3 });
    strip(root, bend, 0.024); strip(bend, tip, 0.022); if (!far) { strip(bend, f1, 0.012); strip(bend, f2, 0.012); }
    c.set({ rough: 0.5 });
    c.spike([[s * 0.03, 0.95, 0.13], [s * 0.09, 0.93, 0.12], [s * 0.06, 0.95, 0.19]], [s * 0.13, 1.12, 0.06], 'Head', HORN);
    c.set({ rough: 0.6 });
    c.spike([[s * 0.08, 0.86, 0.12], [s * 0.08, 0.93, 0.12], [s * 0.07, 0.89, 0.17]], [s * 0.2, 0.93, 0.08], 'Head', SKIN);
  }
  c.tube([{ p: [0, 0.45, -0.02], r: [0.065, 0.06], bone: 'pelvis', hex: SKIN_DK }, { p: [0, 0.6, 0], r: [0.06, 0.055], bone: 'spine_01', hex: SKIN }, { p: [0, 0.72, 0.05], r: [0.105, 0.08], bone: 'spine_03', hex: SKIN_LT }, { p: [0, 0.81, 0.09], r: [0.045, 0.045], bone: 'neck_01', hex: SKIN_LT }], m, [0, 0, 1], { open: 2 });
  c.tube([{ p: [0, 0.91, 0.08], r: [0.07, 0.07], bone: 'Head', hex: SKIN_LT }, { p: [0, 0.91, 0.16], r: [0.095, 0.085], bone: 'Head', hex: SKIN_LT }, { p: [0, 0.85, 0.26], r: [0.045, 0.04], bone: 'Head', hex: SKIN }], m, [0, 1, 0]);
  c.tube([{ p: [0, 0.47, -0.05], r: [0.03, 0.03], bone: 'tail_01', hex: SKIN_DK }, { p: [0, 0.38, -0.24], r: [0.02, 0.02], bone: 'tail_02', hex: SKIN_DK }, { p: [0, 0.34, -0.48], r: [0.014, 0.014], bone: 'tail_04', hex: SKIN_DK }], 3, [0, 1, 0], { open: 3 });
  c.set({ glow: true });
  c.spike([[-0.03, 0.32, -0.47], [0.03, 0.32, -0.47], [0, 0.38, -0.47]], [0, 0.36, -0.64], 'tail_04', FIRE, EMBER);
}
