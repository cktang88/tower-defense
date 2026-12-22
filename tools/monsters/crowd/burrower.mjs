// The burrower of the crowd: a beetle with a dark plated back (three plates, each with a worn pale rim), rust-red legs with
// dark claws, two bone sickles in front and a glowing maw.
const PLATE = 0x3a2a22, PLATE_LT = 0x5a4030, RIM = 0x6e543c, BELLY = 0x2a1e18, LEG = 0x8a4626, SHIN = 0x5c3a26, CLAW = 0xb8ab8c, BONE = 0xd8cdaf, MAW = 0x3fd0b0;

export default function burrower(c) {
  const far = c.far, n = 3, m = far ? 6 : 10;
  // the hull; its rings give the outline, the colour steps give the plates
  c.set({ rough: 0.55 });
  c.tube([{ p: [0, 0.66, -0.74], r: [0.04, 0.04], bone: 'pelvis', hex: PLATE }, { p: [0, 0.66, -0.6], r: [0.17, 0.17], bone: 'pelvis', hex: RIM }, { p: [0, 0.66, -0.55], r: [0.2, 0.19], bone: 'pelvis', hex: PLATE }, { p: [0, 0.66, -0.34], r: [0.28, 0.23], bone: 'pelvis', hex: RIM }, { p: [0, 0.655, -0.29], r: [0.26, 0.21], bone: 'pelvis', hex: PLATE_LT }, { p: [0, 0.62, -0.08], r: [0.25, 0.2], bone: 'pelvis', hex: RIM }, { p: [0, 0.61, -0.04], r: [0.23, 0.18], bone: 'spine_01', hex: PLATE }, { p: [0, 0.61, 0.2], r: [0.3, 0.17], bone: 'spine_03', hex: PLATE }, { p: [0, 0.61, 0.42], r: [0.2, 0.13], bone: 'spine_03', hex: RIM }, { p: [0, 0.6, 0.5], r: [0.12, 0.1], bone: 'Head', hex: PLATE_LT }, { p: [0, 0.59, 0.76], r: [0.1, 0.085], bone: 'Head', hex: PLATE_LT }], m, [0, 1, 0], { open: 0 });
  c.set({ glow: true });
  c.spike([[-0.085, 0.63, 0.77], [0.085, 0.63, 0.77], [0.07, 0.53, 0.77], [-0.07, 0.53, 0.77]], [0, 0.58, 0.83], 'Head', MAW);
  for (const [s, d] of [[1, 'l'], [-1, 'r']]) {
    for (const [leg, shin, root, knee, foot] of [['leg_f', 'shin_f', [0.15, 0.56, 0.32], [0.42, 0.82, 0.5], [0.6, 0.01, 0.7]], ['leg_m', 'shin_m', [0.15, 0.52, 0.05], [0.45, 0.82, 0.06], [0.69, 0, 0.09]], ['leg_r', 'shin_r', [0.15, 0.52, -0.2], [0.42, 0.8, -0.36], [0.6, 0.01, -0.6]]]) {
      const at = (p) => [p[0] * s, p[1], p[2]];
      c.set({ rough: 0.6 });
      c.tube([{ p: at(root), r: [0.05, 0.055], bone: `${leg}_${d}`, hex: LEG }, { p: at(knee), r: [0.05, 0.055], bone: `${shin}_${d}`, hex: LEG }], n, [0, 0, 1], { open: 3 });
      const mid = knee.map((v, e) => v + (foot[e] - v) * 0.6);
      c.tube([{ p: at(knee), r: [0.05, 0.055], bone: `${shin}_${d}`, hex: SHIN }, { p: at(mid), r: [0.03, 0.034], bone: `${shin}_${d}`, hex: CLAW }, { p: at(foot), r: [0.006, 0.006], bone: `${shin}_${d}`, hex: CLAW }], n, [0, 0, 1], { open: 2 });
    }
    // the sickles: arm, then a raised hooked blade
    c.tube([{ p: [s * 0.16, 0.64, 0.38], r: [0.04, 0.04], bone: `upperarm_${d}`, hex: LEG }, { p: [s * 0.42, 0.7, 0.42], r: [0.045, 0.045], bone: `lowerarm_${d}`, hex: LEG }, { p: [s * 0.44, 0.76, 0.72], r: [0.04, 0.04], bone: `hand_${d}`, hex: LEG }], n, [0, 1, 0], { open: 1 });
    c.set({ rough: 0.4 });
    c.spike([[s * 0.4, 0.74, 0.68], [s * 0.49, 0.76, 0.7], [s * 0.44, 0.8, 0.78]], [s * 0.36, 1.05, 0.72], `hand_${d}`, BONE);
    c.spike([[s * 0.4, 0.96, 0.68], [s * 0.43, 0.92, 0.74], [s * 0.38, 0.9, 0.76]], [s * 0.2, 1.23, 0.5], `hand_${d}`, BONE);
  }
}
