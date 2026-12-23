// The goblin of the crowd: a big light head with long ears over a dark jerkin, a ragged cape in the band's colour, a blade.
// Head, ears, hands and gear are larger than on the sculpt; the legs, which nobody sees from above, are kept cheap.
const SKIN = 0x747a46, SKIN_LT = 0x6f7344, SKIN_DK = 0x5c6338, HAIR = 0x1a1512, EAR = 0x86673e, JERKIN = 0x33241a, TROUSER = 0x2a221c, RAG = 0x74200f, WINE = 0x7a1a26, HIDE = 0x5b4129, BONE = 0x6e5f45, BELT = 0x7a5230, IRON = 0x34343a, WOOD = 0x6a4a2c;
/** up and a little forward, seen from the fist in the bind pose: the mean over the walk and the run */
const UP = [0.65, 0.2, 0.73];
/** kits the recipe makes itself: shield, torch, banner */
export const kits = [0b000010, 0b010000, 0b100000];
export const weapon = (c) => ({ about: [c.at('hand_r')[0] - 0.06, c.at('hand_r')[1], c.at('hand_r')[2]], by: 1.4, up: UP, shine: 2.3 });

export default function goblin(c) {
  const far = c.far, n = far ? 3 : 5, m = far ? 5 : 7;
  // legs: short dark trousers, bare green shins and feet
  for (const [s, d] of [[1, 'l'], [-1, 'r']]) {
    c.set({ rough: 0.8 });
    c.tube([{ p: [s * 0.075, 0.56, -0.01], r: [0.058, 0.062], bone: `thigh_${d}`, hex: TROUSER }, { p: [s * 0.09, 0.29, 0.035], r: [0.042, 0.044], bone: `calf_${d}`, hex: SKIN_DK }, { p: [s * 0.095, 0.06, -0.02], r: [0.026, 0.03], bone: `foot_${d}`, hex: SKIN_DK }], n, [0, 0, 1], { open: 3 });
    c.spike([[s * 0.05, 0.005, -0.05], [s * 0.145, 0.005, -0.05], [s * 0.095, 0.085, -0.03]], [s * 0.11, 0.01, 0.2], `foot_${d}`, SKIN_DK);
    // arms: bare, long, with big hands
    c.set({ rough: 0.65 });
    c.tube([{ p: [s * 0.1, 0.85, 0.085], r: [0.056, 0.056], bone: `upperarm_${d}`, hex: SKIN_DK }, { p: [s * 0.25, 0.85, 0.085], r: [0.046, 0.046], bone: `upperarm_${d}`, hex: SKIN }, { p: [s * 0.35, 0.845, 0.085], r: [0.036, 0.036], bone: `lowerarm_${d}`, hex: SKIN }, { p: [s * 0.55, 0.845, 0.085], r: [0.046, 0.042], bone: `hand_${d}`, hex: SKIN }, { p: [s * 0.7, 0.835, 0.085], r: [0.034, 0.05], bone: `hand_${d}`, hex: SKIN, k: 0.8 }].filter((_, i) => !far || i !== 2), n, [0, 1, 0], { open: 1 });
  }
  // body: a dark jerkin over the hunched back, belly skin in front of a pale belt
  c.set({ rough: 0.8 });
  c.tube([{ p: [0, 0.5, -0.02], r: [0.1, 0.085], bone: 'pelvis', hex: JERKIN, k: 0.8 }, { p: [0, 0.585, 0], r: [0.09, 0.08], bone: 'pelvis', hex: BELT }, { p: [0, 0.62, 0.01], r: [0.088, 0.078], bone: 'spine_01', hex: JERKIN }, { p: [0, 0.75, 0.045], r: [0.135, 0.1], bone: 'spine_02', hex: JERKIN, k: 1.1 }, { p: [0, 0.875, 0.1], r: [0.085, 0.06], bone: 'spine_03', hex: JERKIN, k: 1.3 }], m, [0, 0, 1], { open: 1 });
  // head: a wide skull, a pointed jaw and nose, light on top; the ears stand out to both sides
  c.set({ rough: 0.6 });
  c.tube([{ p: [0, 0.95, 0.08], r: [0.055, 0.06], bone: 'Head', hex: SKIN, k: 0.85 }, { p: [0, 0.965, 0.16], r: [0.118, 0.098], bone: 'Head', hex: SKIN }, { p: [0, 0.94, 0.27], r: [0.1, 0.08], bone: 'Head', hex: SKIN }, { p: [0, 0.88, 0.4], r: [0.045, 0.038], bone: 'Head', hex: SKIN, k: 0.9 }].filter((_, i) => !far || i !== 0), far ? 5 : 7, [0, 1, 0]);
  c.spike([[-0.03, 0.9, 0.33], [0.03, 0.9, 0.33], [0, 0.955, 0.3]], [0, 0.835, 0.54], 'Head', SKIN, EAR);
  // the shield bearers wear a small iron cap, two kits a crest of black hair from brow to nape
  c.set({ rough: 0.8, kit: 0b000010, how: 'iron' });
  c.spike(Array.from({ length: far ? 5 : 7 }, (_, i, t = (i / (far ? 5 : 7)) * 6.283 + 0.785) => [Math.cos(t) * 0.128, 1.0, 0.18 + Math.sin(t) * 0.13]), [0, 1.11, 0.17], 'Head', IRON, IRON, 1);
  c.set({ rough: 0.85, kit: 0b001001, how: 'fur' });
  for (const s of [1, -1]) c.sheet([[[0, 1.08, 0.3], [0, 1.14, 0.18], [0, 1.08, 0.05], [0, 0.98, 0.0]], [[s * 0.022, 1.02, 0.29], [s * 0.036, 1.045, 0.18], [s * 0.034, 1.02, 0.07], [s * 0.03, 0.95, 0.02]]], [s * 0.8, 0.7, 0], ['Head'], HAIR);
  c.set({ rough: 0.6 });
  for (const s of [1, -1]) {
    // they lie flat, so that both are seen from above: a leaf, light on top, red below
    const a = [s * 0.08, 0.985, 0.09], b = [s * 0.075, 0.955, 0.25], back = [s * 0.2, 1.02, 0.03], front = [s * 0.2, 0.95, 0.165], tip = [s * 0.35, 1.03, -0.03];
    c.set({ rough: 0.6, how: 'ear' }); c.sheet([[a, b], [back, front], [tip, tip]], [0, 1, 0.45], ['Head'], SKIN_LT, { fade: 0.85 });
    if (!far) c.sheet([[a, b], [back, front], [tip, tip]], [0, -1, 0.3], ['Head'], EAR);
  }
  // the cape over the back and the cloth between the legs: wine red for the spearmen, nearly one in four, else hide; red, dyed for each foe in the shader, only for who carries the banner
  for (const [hex, kit, w] of [[WINE, 0b000100, 0.8], [RAG, 0b100000, 0.9]]) { // one in four, short and torn: a cape on every back hides the bodies
    if (far && kit === 0b100000) continue; // 3 in 100 carry it, and far off the banner says it
    c.set({ rough: hex === WINE ? 0.82 : 0.92, kit }); // from 0.84 up red is dyed anew for each foe (ragDye)
    c.sheet([[[-0.1 * w, 0.9, 0.06], [0, 0.93, 0.03], [0.1 * w, 0.9, 0.06]], [[-0.12 * w, 0.72, -0.055], [0, 0.79, -0.105], [0.12 * w, 0.75, -0.045]], [[-0.075, 0.6, -0.085], [0.015, 0.72, -0.115], [0.07, 0.64, -0.075]]], [0, 0.6, -1], ['spine_03', 'spine_02', 'spine_01'], hex, { fade: 0.45, round: 1.1 });
  }
  c.set({ rough: 0.92 });
  c.sheet([[[-0.055, 0.58, 0.09], [0.055, 0.58, 0.09]], [[-0.045, 0.34, 0.12], [0.05, 0.37, 0.12]]], [0, 0.2, 1], ['pelvis'], HIDE, { fade: 0.7 });
  // a pauldron of bone on the left shoulder
  c.set({ rough: 0.55 });
  c.spike([[0.09, 0.89, 0.04], [0.19, 0.86, 0.03], [0.15, 0.88, 0.15]], [0.2, 0.96, 0.06], 'clavicle_l', BONE);
  // ---- gear of single foes
  const G = [c.at('hand_r')[0] - 0.06, c.at('hand_r')[1], c.at('hand_r')[2]], F = [c.at('hand_l')[0] - 0.1, c.at('hand_l')[1], c.at('hand_l')[2]];
  const L = Math.hypot(...UP), up = UP.map((v) => v / L), side = [up[2], 0, -up[0]].map((v) => v / Math.hypot(up[0], up[2])), back = [up[1] * side[2] - up[2] * side[1], up[2] * side[0] - up[0] * side[2], up[0] * side[1] - up[1] * side[0]];
  const held = (u, s, b) => [0, 1, 2].map((e) => G[e] + up[e] * u + side[e] * s + back[e] * b);
  { // a round board of planks on the left forearm, turned outward and up: an iron boss, one half painted
    const k = far ? 6 : 8, R = 0.15, n = [-0.52, 0.84, 0.1], a = [0.85, 0.53, 0], b = [-0.05, 0.085, -0.995], M = F.map((v, e) => v + n[e] * 0.08), at = (i, d) => { const t = (i / k) * 6.283; return M.map((v, e) => v + (a[e] * Math.cos(t) + b[e] * Math.sin(t)) * R - n[e] * d); }, top = M.map((v, e) => v + n[e] * 0.05);
    for (let i = 0; i < k; i++) { const red = i * 2 < k; c.set({ rough: red ? 0.92 : 0.8, kit: kits[0], how: 'wood' }); c.tri(...[at(i, 0), at(i + 1, 0), top].map((p) => c.vert(p, p.map((v, e) => (v - M[e]) * 2 + n[e] * 0.35), 'lowerarm_l', red ? 0x3f3a36 : 0x5a4630))); }
    c.set({ rough: 0.8, kit: kits[0], how: 'wood' }); for (let i = 1; i < k - 1; i++) c.tri(...[at(0, 0), at(i, 0), at(i + 1, 0)].map((p) => c.vert(p, n.map((v) => -v), 'lowerarm_l', JERKIN)));
  }
  const stick = (from, to, r) => c.tube([{ p: held(from, 0, 0), r: [r, r], bone: 'hand_r', hex: WOOD }, { p: held(to, 0, 0), r: [r, r], bone: 'hand_r', hex: WOOD }], 3, [0, 1, 0], { open: 3 });
  c.set({ rough: 0.85, kit: kits[1], how: 'wood' }); stick(-0.1, 0.42, 0.022);
  c.set({ glow: true, kit: kits[1] });
  { const base = [held(0.44, -0.055, -0.03), held(0.44, 0.055, -0.03), held(0.44, 0, 0.065)]; c.spike(base, held(0.74, 0.02, 0), 'hand_r', 0xffc040, 0xff5a10); c.spike(base, held(0.36, 0, 0), 'hand_r', 0xffc040, 0xff7a18); }
  c.set({ rough: 0.85, kit: kits[2], how: 'wood' }); stick(-0.3, 1.25, 0.02);
  c.set({ rough: 0.8, kit: kits[2] });
  c.set({ rough: 0.92, kit: kits[2], how: 'banner' });
  c.sheet([[held(1.22, 0, 0), held(1.2, 0.46, 0.03)], [held(0.95, 0, 0), held(0.92, 0.4, -0.03)], [held(0.62, 0, 0), held(0.7, 0.24, 0)]], back, ['hand_r'], 0x6a1c12, { both: true, fade: 0.8 });
}
