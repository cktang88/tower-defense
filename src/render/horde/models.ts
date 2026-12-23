// Ten procedural creatures. Y-up, feet at origin, facing +Z, model's left hand on +X.
import * as THREE from 'three/webgpu';
import { ENEMY_TYPES } from '../../sim/enemies';
import { BONE, ModelBuilder, box, cloth, cone, cyl, ellip, extrude, horn, lathe, limb, shard, torus, xf, type Mat, type V3 } from './geo';
import { spec, type AnimSpec } from './spec';
import { RENDER_SCALE } from './scale';

export interface ModelDef { geom: THREE.BufferGeometry; spec: AnimSpec; height: number; radius: number }

// ---- palette (sRGB hex; ModelBuilder converts to linear)
const M = {
  gobSkin: { c: 0x6f8f3a, r: 0.62 }, gobSkinDk: { c: 0x4c6626, r: 0.7 },
  orcSkin: { c: 0x557a3a, r: 0.58 }, orcSkinDk: { c: 0x3c5628, r: 0.66 },
  ogreSkin: { c: 0xa08a68, r: 0.66 }, ogreSkinDk: { c: 0x7a6548, r: 0.72 },
  bone: { c: 0xd9cba8, r: 0.65 }, boneDk: { c: 0xa8987a, r: 0.75 }, ivory: { c: 0xeee2c4, r: 0.45 },
  leather: { c: 0x5a3b24, r: 0.75 }, leatherDk: { c: 0x352214, r: 0.8 }, fur: { c: 0x4a3626, r: 0.95 },
  iron: { c: 0x34343a, r: 0.5, m: 0.85 }, steel: { c: 0x8a8c94, r: 0.38, m: 0.9 }, rust: { c: 0x7a4a2a, r: 0.7, m: 0.4 },
  gold: { c: 0xc9962e, r: 0.32, m: 1 }, bronze: { c: 0xa0702e, r: 0.42, m: 0.9 },
  wood: { c: 0x4a3424, r: 0.85 }, woodLt: { c: 0x6e5034, r: 0.8 },
  rag: { c: 0x9c2e1c, r: 0.85 }, ragDk: { c: 0x7a1e12, r: 0.9 },
  red: { c: 0x8e1b1b, r: 0.85 }, redDk: { c: 0x4a0c0c, r: 0.9 }, purple: { c: 0x3e2c52, r: 0.85 },
  demon: { c: 0x6a1a14, r: 0.5 }, demonDk: { c: 0x3a0c0a, r: 0.6 }, horn: { c: 0x1e1a18, r: 0.45, m: 0.1 },
  black: { c: 0x0b0a0d, r: 0.9 }, mouth: { c: 0x3a0a0a, r: 0.9 },
  chitin: { c: 0x3e3024, r: 0.42, m: 0.25 }, chitinLt: { c: 0x6a5238, r: 0.5, m: 0.15 }, hulkGrey: { c: 0x6b6660, r: 0.6 },
  ghost: { c: 0x9fb8d0, r: 0.6, e: 0.12 }, ghostDk: { c: 0x50647c, r: 0.7, e: 0.08 }, ice: { c: 0x9fe7ff, r: 0.15, e: 1.4 },
  feather: { c: 0xb83a24, r: 0.8 }, featherW: { c: 0xe8dcc0, r: 0.8 }, featherK: { c: 0x1e1a1a, r: 0.8 },
  eyeGold: { c: 0xffc21a, r: 0.3, e: 1.8 }, eyeRed: { c: 0xff2a0a, r: 0.3, e: 2.2 }, eyeCyan: { c: 0x6fd8ff, r: 0.3, e: 2.6 },
  eyeAmber: { c: 0xff9a10, r: 0.3, e: 2.0 }, eyeGreen: { c: 0x6cff3a, r: 0.2, e: 2.4 }, ember: { c: 0xff5a10, r: 0.5, e: 2.0 },
  fire: { c: 0xffa030, r: 0.5, e: 4.5 }, lava: { c: 0xff4a10, r: 0.5, e: 2.2 }, rune: { c: 0xff6a20, r: 0.4, e: 2.8 },
} satisfies Record<string, Mat>;

const P = Math.PI;

// ================================================================== GOBLIN (1.1 m)
function goblin(): ModelDef {
  const b = new ModelBuilder();
  const hip: V3 = [0.085, 0.46, 0.0];
  const knee: V3 = [0.1, 0.27, 0.07];
  const ankle: V3 = [0.095, 0.07, -0.02];
  // legs (digitigrade-ish, knees forward)
  b.pair(limb(hip, knee, 0.058, 0.048, 7), M.gobSkin, { bone: BONE.legL, pivot: hip });
  b.pair(limb(knee, ankle, 0.044, 0.034, 7), M.gobSkin, { bone: BONE.shinL, pivot: knee });
  b.pair(xf(box(0.1, 0.05, 0.19, 0.02), [0.095, 0.03, 0.03], [0, 0.12, 0]), M.leatherDk, { bone: BONE.shinL, pivot: knee });
  b.pair(xf(cyl(0.05, 0.046, 0.07, 7), [0.098, 0.18, 0.03], [0.3, 0, 0]), M.leather, { bone: BONE.shinL, pivot: knee }); // shin wraps
  // pelvis, belt, loincloth
  b.add(xf(ellip(0.13, 0.08, 0.11, 8, 5), [0, 0.47, 0]), M.leatherDk);
  b.add(xf(torus(0.13, 0.022, 4, 12), [0, 0.5, 0.0], [P / 2 + 0.1, 0, 0], [1, 0.85, 1]), M.leather);
  b.add(xf(box(0.06, 0.05, 0.02, 0.008), [0, 0.5, 0.125], [0.1, 0, 0]), M.rust);
  b.add(xf(box(0.07, 0.08, 0.05, 0.015), [0.13, 0.46, 0.02], [0, 0, 0.2]), M.leather); // pouch
  b.add(xf(cloth(0.18, 0.22, 0.03, 3, 2, 0.3, 3), [0, 0.49, 0.115], [-0.1, 0, 0]), M.rag, { bone: BONE.tail, pivot: [0, 0.49, 0.11] });
  b.add(xf(cloth(0.2, 0.2, 0.03, 3, 2, 0.3, 5), [0, 0.49, -0.1], [0.1, P, 0]), M.ragDk, { bone: BONE.tail, pivot: [0, 0.49, -0.1] });
  // hunched torso
  b.add(xf(ellip(0.155, 0.19, 0.135, 10, 7), [0, 0.64, 0.035], [0.45, 0, 0]), M.gobSkin);
  b.add(xf(ellip(0.13, 0.11, 0.1, 8, 5), [0, 0.6, 0.08], [0.3, 0, 0]), M.gobSkinDk); // belly
  b.add(xf(ellip(0.16, 0.12, 0.12, 8, 5), [0, 0.76, -0.02], [0.6, 0, 0]), M.gobSkin); // hunched back
  // cross strap + shoulder pad (left)
  b.add(xf(box(0.035, 0.42, 0.29, 0.01), [0, 0.66, 0.04], [0.45, 0, 0.75], [1, 1, 1]), M.leatherDk);
  b.add(xf(ellip(0.1, 0.075, 0.1, 7, 4, 0, P / 2), [0.15, 0.77, 0.05], [0, 0, -0.5]), M.bone, { bone: BONE.armL, pivot: [0.15, 0.74, 0.06] });
  b.add(xf(ellip(0.02, 0.018, 0.012, 5, 3), [0.21, 0.77, 0.13]), M.black, { bone: BONE.armL, pivot: [0.15, 0.74, 0.06] });
  b.add(xf(cone(0.022, 0.08, 5), [0.19, 0.8, 0.05], [0, 0, -0.7]), M.iron, { bone: BONE.armL, pivot: [0.15, 0.74, 0.06] });
  // arms (long, thin)
  const sh: V3 = [0.15, 0.74, 0.06], el: V3 = [0.2, 0.55, 0.1], ha: V3 = [0.19, 0.4, 0.2];
  b.pair(limb(sh, el, 0.045, 0.038, 6), M.gobSkin, { bone: BONE.armL, pivot: sh });
  b.pair(limb(el, ha, 0.038, 0.032, 6), M.gobSkin, { bone: BONE.armL, pivot: sh });
  b.pair(xf(cyl(0.042, 0.04, 0.08, 6), [0.195, 0.44, 0.17], [0.6, 0, 0]), M.leather, { bone: BONE.armL, pivot: sh });
  b.pair(xf(ellip(0.045, 0.04, 0.05, 6, 4), ha), M.gobSkinDk, { bone: BONE.armL, pivot: sh });
  // buckler on left forearm
  b.add(xf(cyl(0.13, 0.13, 0.025, 10), [0.25, 0.47, 0.17], [0, 0, -P / 2 + 0.1]), M.wood, { bone: BONE.armL, pivot: sh });
  b.add(xf(ellip(0.04, 0.04, 0.04, 6, 4), [0.28, 0.47, 0.17]), M.rust, { bone: BONE.armL, pivot: sh });
  b.add(xf(torus(0.125, 0.012, 3, 12), [0.263, 0.47, 0.17], [0, P / 2, 0]), M.iron, { bone: BONE.armL, pivot: sh });
  // jagged cleaver-knife in right hand
  const g: V3 = [-0.19, 0.4, 0.2];
  const WP = { bone: BONE.weapon, pivot: g };
  // gear kits picked per instance by hash (variant 10 + kit bitmask): 0 bandana+cleaver, 1 bandana+spear, 2 helm+club, 3 bare+cleaver
  b.withVariant(10 + 9, () => {
    b.add(xf(cyl(0.018, 0.018, 0.12, 5), [g[0], g[1] - 0.05, g[2] - 0.02], [0.5, 0, 0]), M.leatherDk, WP);
    b.add(xf(extrude([[0, 0], [0.07, 0.02], [0.08, 0.2], [0.05, 0.26], [0.07, 0.34], [0.0, 0.46], [-0.02, 0.3], [-0.015, 0.02]], 0.014, 0.003), [g[0], g[1] + 0.02, g[2] + 0.03], [0.75, P / 2, 0]), M.rust, WP);
  });
  b.withVariant(10 + 2, () => { // crude spear
    b.add(xf(cyl(0.014, 0.012, 0.95, 5).translate(0, -0.3, 0), g, [0.55, 0, 0]), M.woodLt, WP);
    b.add(xf(shard(0.035, 0.16, 4, 0.3).translate(0, 0.64, 0), g, [0.55, 0, 0]), M.steel, WP);
    b.add(xf(cloth(0.05, 0.1, 0.01, 1, 2, 0.4, 13).translate(0, 0.6, 0), g, [0.55, 0, 0]), M.rag, WP);
  });
  b.withVariant(10 + 4, () => { // spiked club
    b.add(xf(cyl(0.02, 0.05, 0.42, 6).translate(0, -0.05, 0), g, [0.6, 0, 0]), M.wood, WP);
    for (let k = 0; k < 4; k++) b.add(xf(cone(0.012, 0.05, 4).rotateZ(-P / 2).rotateY(k * P / 2).translate(0, 0.28, 0), g, [0.6, 0, 0]), M.iron, WP);
  });
  // head: big, ears are THE silhouette
  const hp: V3 = [0, 0.82, 0.14];
  const H = { bone: BONE.head, pivot: [0, 0.76, 0.08] as V3 };
  b.add(xf(ellip(0.145, 0.125, 0.14, 10, 7), [0, 0.88, 0.14]), M.gobSkin, H);
  b.add(xf(ellip(0.11, 0.06, 0.1, 8, 4), [0, 0.8, 0.2]), M.gobSkinDk, H); // jaw
  b.add(xf(box(0.2, 0.035, 0.05, 0.012), [0, 0.92, 0.25], [0.2, 0, 0]), M.gobSkinDk, H); // brow ridge
  b.add(xf(cone(0.032, 0.13, 6), [0, 0.87, 0.26], [1.85, 0, 0]), M.gobSkin, H); // hooked nose
  b.pair(xf(ellip(0.026, 0.02, 0.016, 6, 4), [0.055, 0.895, 0.265]), M.eyeGold, H);
  b.pair(xf(cone(0.013, 0.05, 4), [0.045, 0.79, 0.27], [-0.2, 0, -0.2]), M.ivory, H); // tusks
  b.add(xf(box(0.09, 0.012, 0.02, 0.004), [0, 0.805, 0.282]), M.mouth, H);
  const ear = extrude([[0, 0.05], [0.34, 0.035], [0.36, 0.0], [0.0, -0.055]], 0.022, 0.006);
  b.pair(xf(ear, [0.115, 0.9, 0.1], [0.15, 0.55, 0.32]), M.gobSkin, H);
  b.pair(xf(extrude([[0, 0.025], [0.24, 0.018], [0.0, -0.03]], 0.01), [0.13, 0.9, 0.112], [0.15, 0.55, 0.32]), { c: 0x8a5a4a, r: 0.7 }, H);
  b.pair(xf(torus(0.018, 0.005, 3, 6), [0.21, 0.94, 0.03], [0, 0.55, 0]), M.gold, H); // earring
  b.withVariant(10 + 3, () => {
    b.add(xf(ellip(0.152, 0.132, 0.148, 10, 4, 0, P * 0.42), [0, 0.885, 0.13], [-0.25, 0, 0]), M.rag, H); // rusty-red bandana: team colour seen from above
    b.add(xf(torus(0.15, 0.016, 3, 12), [0, 0.925, 0.14], [P / 2 - 0.25, 0, 0]), M.ragDk, H);
    b.pair(xf(cloth(0.05, 0.2, 0.02, 1, 2, 0.4, 9), [0.03, 0.93, -0.0], [0.5, P + 0.3, 0]), M.rag, H);
  });
  b.withVariant(10 + 4, () => { // dented iron pot-helm with a spike
    b.add(xf(ellip(0.165, 0.14, 0.16, 10, 4, 0, P * 0.48), [0, 0.89, 0.13], [-0.15, 0, 0]), { c: 0x6e7078, r: 0.45, m: 0.8 }, H);
    b.add(xf(torus(0.163, 0.018, 3, 12), [0, 0.9, 0.13], [P / 2 - 0.15, 0, 0]), M.rust, H);
    b.add(xf(cone(0.03, 0.14, 5), [0, 1.02, 0.11], [-0.2, 0, 0]), M.iron, H);
    b.add(xf(box(0.025, 0.09, 0.02, 0.005), [0, 0.88, 0.28], [0.15, 0, 0]), M.iron, H);
  });
  b.add(xf(horn([[0, 0.99, 0.12], [0, 1.06, 0.06], [0, 1.08, -0.04]], 0.03, 0.005, 5, 5), [0, 0, 0]), M.leatherDk, { ...H, variant: 10 + 11 }); // topknot (not under the helm)
  // banner-bearer (variant 30, ~1 in 25 by hash): tall tattered war banner strapped to the back
  b.withVariant(30, () => {
    const BP: V3 = [0.05, 0.62, -0.16];
    b.add(xf(cyl(0.018, 0.015, 1.75, 5), [BP[0], BP[1] - 0.15, BP[2]], [-0.08, 0, 0]), M.woodLt);
    b.add(xf(box(0.5, 0.03, 0.03, 0.008), [BP[0], 2.1, BP[2] - 0.13]), M.woodLt);
    b.add(xf(cloth(0.46, 0.72, 0.05, 3, 4, 0.45, 23), [BP[0], 2.09, BP[2] - 0.14], [0, P, 0]), M.rag, { bone: BONE.tail, pivot: [BP[0], 2.09, BP[2] - 0.14] });
    b.add(xf(ellip(0.07, 0.08, 0.06, 6, 4), [BP[0], 2.2, BP[2] - 0.14]), M.bone); // skull finial
    b.add(xf(cone(0.03, 0.12, 4), [BP[0], 2.26, BP[2] - 0.14]), M.iron);
  });
  void hp;
  return { geom: b.build(), height: 1.1, radius: 0.45, spec: spec({ weather: true, skins: true, scarf: 2, kits: [0.26, 0.48, 0.7, 0.85, 0.964, 1], hip: [0.46, 0], shoulder: [0.74, 0.06], neck: [0.76, 0.08], leg: 0.65, knee: 0.9, arm: 0.6, bob: 0.035, lean: 0.12, sway: 0.06, twist: 0.12, nod: 0.08, look: 0.35, weapon: 0.25, weaponHz: 2.3, tail: 0.25, rim: 0xc8ff6a, headK: 1.3, weaponK: 1.7, atkHz: 1.3, rimK: 0.75 }) };
}

// ================================================================== ORC BRUTE (1.9 m)
function orc(): ModelDef {
  const b = new ModelBuilder();
  const hip: V3 = [0.16, 0.95, 0], knee: V3 = [0.17, 0.53, 0.06], ankle: V3 = [0.17, 0.13, -0.01];
  b.pair(limb(hip, knee, 0.13, 0.11, 8), M.leatherDk, { bone: BONE.legL, pivot: hip });
  b.pair(limb(knee, ankle, 0.1, 0.085, 8), M.orcSkin, { bone: BONE.shinL, pivot: knee });
  b.pair(xf(cyl(0.12, 0.11, 0.3, 8), [0.17, 0.2, 0.02], [0.1, 0, 0]), M.leather, { bone: BONE.shinL, pivot: knee });
  b.pair(xf(box(0.2, 0.13, 0.32, 0.04), [0.17, 0.065, 0.05]), M.iron, { bone: BONE.shinL, pivot: knee });
  b.pair(xf(ellip(0.1, 0.07, 0.07, 6, 4), [0.17, 0.55, 0.12]), M.iron, { bone: BONE.shinL, pivot: knee }); // knee cop
  // pelvis, belt, loincloth, tassets
  b.add(xf(box(0.5, 0.24, 0.34, 0.06), [0, 0.98, 0]), M.leatherDk);
  b.add(xf(cyl(0.29, 0.28, 0.12, 12), [0, 1.04, 0], [0, 0, 0], [1, 1, 0.78]), M.leather);
  b.add(xf(box(0.15, 0.13, 0.04, 0.02), [0, 1.1, 0.24]), M.gold);
  b.add(xf(ellip(0.05, 0.06, 0.03, 6, 4), [0, 1.1, 0.265]), M.bone);
  b.add(xf(cloth(0.3, 0.5, 0.05, 3, 3, 0.25, 2), [0, 1.0, 0.2], [-0.05, 0, 0]), M.red, { bone: BONE.tail, pivot: [0, 1.0, 0.2] });
  b.add(xf(cloth(0.34, 0.45, 0.05, 3, 3, 0.25, 4), [0, 1.0, -0.18], [0.05, P, 0]), M.red, { bone: BONE.tail, pivot: [0, 1.0, -0.18] });
  b.pair(xf(box(0.2, 0.24, 0.05, 0.02), [0.26, 0.86, 0.02], [0, 0.0, 0.25]), M.iron);
  // torso: inverted trapezoid + pecs + belly
  b.add(xf(ellip(0.4, 0.3, 0.27, 12, 8), [0, 1.38, 0.02]), M.orcSkin); // ribcage
  b.add(xf(ellip(0.28, 0.24, 0.23, 10, 7), [0, 1.13, 0.03]), M.orcSkin); // abdomen
  b.pair(xf(ellip(0.16, 0.26, 0.2, 8, 6), [0.24, 1.3, -0.08], [0, 0, 0.25]), M.orcSkinDk); // lats
  b.add(xf(box(0.06, 0.4, 0.06, 0.02), [0, 1.34, -0.25]), M.orcSkinDk); // spine groove
  b.pair(xf(ellip(0.19, 0.14, 0.1, 8, 5), [0.15, 1.42, 0.17]), M.orcSkin);
  b.add(xf(ellip(0.24, 0.2, 0.16, 8, 6), [0, 1.18, 0.12]), M.orcSkinDk);
  b.add(xf(box(0.06, 0.8, 0.05, 0.015), [0, 1.3, 0.24], [0.06, 0, 0.72]), M.leatherDk); // chest strap
  for (let i = 0; i < 4; i++) b.add(xf(ellip(0.022, 0.022, 0.015, 5, 3), [-0.18 + i * 0.12, 1.08 + i * 0.13 + 0.03, 0.27]), M.steel);
  b.add(xf(ellip(0.42, 0.18, 0.28, 8, 5), [0, 1.56, -0.04]), M.orcSkin); // trapezius mass
  // head: small, low, underbite + tusks
  const H = { bone: BONE.head, pivot: [0, 1.6, 0.05] as V3 };
  b.add(xf(ellip(0.14, 0.15, 0.15, 9, 7), [0, 1.7, 0.13]), M.orcSkin, H);
  b.add(xf(box(0.24, 0.11, 0.17, 0.04), [0, 1.6, 0.18]), M.orcSkinDk, H);
  b.add(xf(box(0.27, 0.05, 0.07, 0.02), [0, 1.76, 0.23], [0.3, 0, 0]), M.orcSkinDk, H);
  b.pair(xf(ellip(0.025, 0.018, 0.015, 6, 4), [0.06, 1.725, 0.265]), M.eyeRed, H);
  b.pair(horn([[0.075, 1.6, 0.25], [0.085, 1.68, 0.28], [0.065, 1.74, 0.27]], 0.026, 0.004, 5, 5), M.ivory, H);
  b.pair(xf(extrude([[0, 0.03], [0.13, 0.0], [0, -0.03]], 0.02), [0.12, 1.72, 0.08], [0, 0.5, 0.3]), M.orcSkin, H);
  b.add(horn([[0, 1.84, 0.06], [0, 1.93, 0.0], [0, 1.9, -0.12], [0, 1.78, -0.2]], 0.05, 0.015, 7, 6), M.black, H); // topknot
  b.add(xf(torus(0.04, 0.012, 4, 8), [0, 1.86, 0.03], [P / 2, 0, 0]), M.gold, H);
  // pauldrons with spikes
  const sh: V3 = [0.36, 1.5, 0];
  const A = { bone: BONE.armL, pivot: sh };
  b.pair(xf(ellip(0.22, 0.16, 0.22, 9, 5, 0, P / 2), [0.42, 1.55, 0], [0, 0, -0.45]), M.iron, A);
  b.pair(xf(torus(0.21, 0.02, 4, 12), [0.42, 1.55, 0], [P / 2, 0, -0.45]), M.rust, A);
  for (let i = 0; i < 3; i++) b.pair(xf(cone(0.035, 0.17, 5), [0.43 + i * 0.03, 1.66 - i * 0.04, -0.09 + i * 0.09], [0, 0, -0.75]), M.steel, A);
  // arms
  const el: V3 = [0.48, 1.17, 0.04], ha: V3 = [0.46, 0.88, 0.18];
  b.pair(limb(sh, el, 0.115, 0.1, 8), M.orcSkin, A);
  b.pair(limb(el, ha, 0.1, 0.09, 8), M.orcSkin, A);
  b.pair(xf(cyl(0.11, 0.1, 0.2, 8), [0.475, 0.95, 0.13], [0.45, 0, 0]), M.leatherDk, A);
  b.pair(xf(torus(0.105, 0.015, 3, 8), [0.47, 1.05, 0.08], [P / 2 + 0.45, 0, 0]), M.iron, A);
  b.pair(xf(ellip(0.09, 0.085, 0.1, 7, 5), ha), M.orcSkinDk, A);
  // great cleaver-axe in right hand (local frame: grip at origin, haft along +Y)
  const g: V3 = [-0.46, 0.88, 0.18];
  const W = { bone: BONE.weapon, pivot: g };
  b.withFrame(g, [0.5, 0, 0.35], () => {
    b.add(cyl(0.03, 0.03, 1.2, 6).translate(0, -0.3, 0), M.wood, W);
    b.add(cyl(0.037, 0.037, 0.2, 6).translate(0, -0.08, 0), M.leatherDk, W);
    b.add(xf(ellip(0.045, 0.045, 0.045, 6, 4), [0, -0.32, 0]), M.iron, W);
    b.add(xf(extrude([[0, -0.1], [0.12, -0.17], [0.42, -0.24], [0.47, 0.0], [0.44, 0.24], [0.12, 0.15], [0, 0.1]], 0.05, 0.012), [0, 0.72, 0], [0, P / 2, 0]), M.steel, W);
    b.add(xf(extrude([[0.38, -0.23], [0.47, 0.0], [0.44, 0.23], [0.4, 0.22], [0.42, 0.0], [0.34, -0.22]], 0.056, 0.004), [0, 0.72, 0], [0, P / 2, 0]), { c: 0xb8bcc4, r: 0.25, m: 1 }, W);
    b.add(xf(extrude([[0, -0.06], [-0.18, -0.02], [-0.22, 0.0], [-0.18, 0.02], [0, 0.06]], 0.04, 0.008), [0, 0.72, 0], [0, P / 2, 0]), M.iron, W);
    b.add(cone(0.04, 0.22, 5).translate(0, 0.9, 0), M.iron, W);
  });
  return { geom: b.build(), height: 1.9, radius: 0.7, spec: spec({ weather: true, hip: [0.95, 0], shoulder: [1.5, 0], neck: [1.6, 0.05], leg: 0.48, knee: 0.75, arm: 0.35, bob: 0.05, lean: 0.12, sway: 0.07, twist: 0.12, nod: 0.05, weapon: 0.12, weaponHz: 1.1, tail: 0.18, rim: 0xc8ff6a, headK: 1.15, weaponK: 1.3, atkHz: 0.95, rimK: 0.7, tone: 1.3 }) };
}

// ================================================================== SKELETON LEGIONARY (1.75 m)
function skeleton(): ModelDef {
  const b = new ModelBuilder();
  // warm aged bone + dark rust tabard: separates from snow and from grey stone
  const SB = { c: 0xd4bf98, r: 0.62 }, SBD = { c: 0x6e5a40, r: 0.75 }, TAB = { c: 0x3c140a, r: 0.88 }; // dark trim (ribs, jaw, sockets) for value contrast
  const hip: V3 = [0.11, 0.92, 0], knee: V3 = [0.12, 0.5, 0.04], ankle: V3 = [0.12, 0.08, -0.01];
  b.pair(limb(hip, knee, 0.038, 0.032, 6), SB, { bone: BONE.legL, pivot: hip });
  b.pair(xf(ellip(0.05, 0.05, 0.05, 6, 4), knee), SB, { bone: BONE.shinL, pivot: knee });
  b.pair(limb(knee, ankle, 0.03, 0.026, 6), SB, { bone: BONE.shinL, pivot: knee });
  b.pair(xf(lathe([[0.065, 0], [0.072, 0.12], [0.06, 0.26], [0.045, 0.3]], 7, -0.9, P + 1.8), [0.12, 0.17, 0.02]), M.bronze, { bone: BONE.shinL, pivot: knee }); // greave
  b.pair(xf(box(0.09, 0.04, 0.17, 0.012), [0.12, 0.03, 0.04]), M.leatherDk, { bone: BONE.shinL, pivot: knee });
  // pelvis + pteruges + tattered tunic
  b.add(xf(ellip(0.15, 0.07, 0.1, 8, 4), [0, 0.95, 0]), SBD);
  b.add(xf(cyl(0.18, 0.17, 0.09, 12), [0, 1.0, 0], [0, 0, 0], [1, 1, 0.75]), M.leatherDk);
  b.add(xf(cloth(0.42, 0.4, 0.13, 5, 2, 0.35, 7), [0, 1.0, 0.05], [0, 0, 0]), TAB, { bone: BONE.tail, pivot: [0, 1.0, 0.05] });
  b.add(xf(cloth(0.4, 0.38, 0.12, 5, 2, 0.35, 9), [0, 1.0, -0.06], [0, P, 0]), TAB, { bone: BONE.tail, pivot: [0, 1.0, -0.06] });
  for (let i = 0; i < 9; i++) {
    const a = -1.3 + (i / 8) * 2.6;
    b.add(xf(box(0.05, 0.22, 0.012, 0.004), [Math.sin(a) * 0.19, 0.88, Math.cos(a) * 0.15], [0, a, 0]), M.leather, { bone: BONE.tail, pivot: [Math.sin(a) * 0.19, 0.98, Math.cos(a) * 0.15] });
    b.add(xf(ellip(0.012, 0.012, 0.008, 4, 3), [Math.sin(a) * 0.195, 0.79, Math.cos(a) * 0.155]), M.bronze, { bone: BONE.tail, pivot: [Math.sin(a) * 0.19, 0.98, Math.cos(a) * 0.15] });
  }
  // spine + ribcage (negative space)
  b.add(horn([[0, 0.98, -0.04], [0, 1.2, -0.07], [0, 1.45, -0.04], [0, 1.53, 0.0]], 0.028, 0.022, 6, 5), SBD);
  for (let i = 0; i < 5; i++) {
    const y = 1.17 + i * 0.065, R = 0.12 + Math.sin((i / 4) * P * 0.8) * 0.04;
    b.add(xf(torus(R, 0.014, 3, 10, P * 1.25), [0, y, -0.03], [P / 2, 0, P / 2 - P * 0.62 + P], [1, 0.9, 1]), i % 2 ? SB : SBD);
  }
  b.add(xf(box(0.04, 0.24, 0.025, 0.01), [0, 1.3, 0.11], [-0.1, 0, 0]), SB);
  b.add(xf(box(0.36, 0.04, 0.06, 0.015), [0, 1.48, -0.01]), SB); // clavicles
  // segmentata shoulder guards (layered curved strips)
  const sh: V3 = [0.19, 1.46, -0.01];
  const A = { bone: BONE.armL, pivot: sh };
  for (let i = 0; i < 3; i++) b.pair(xf(torus(0.11 - i * 0.012, 0.022, 3, 8, P * 0.9), [0.2 + i * 0.018, 1.5 - i * 0.055, 0], [0, P / 2, P * 0.95 - 0.35], [1, 1, 1.25]), M.rust, A);
  // arms
  const el: V3 = [0.26, 1.18, 0.02], ha: V3 = [0.24, 0.94, 0.16];
  b.pair(limb(sh, el, 0.03, 0.026, 6), SB, A);
  b.pair(limb(el, ha, 0.025, 0.022, 6), SB, A);
  b.pair(xf(ellip(0.04, 0.05, 0.03, 5, 4), ha), SBD, A);
  b.pair(xf(cyl(0.034, 0.03, 0.12, 6), [0.25, 1.06, 0.09], [0.5, 0, 0]), M.leatherDk, A); // dark bracer
  // scutum on left forearm: three bent panels, boss, bronze trim
  {
    const sc = new THREE.Matrix4().compose(new THREE.Vector3(0.38, 1.02, 0.17), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.95, 0)), new THREE.Vector3(0.8, 0.8, 0.8));
    const put = (g: THREE.BufferGeometry, m: Mat) => b.add(g.applyMatrix4(sc), m, A);
    for (const k of [-1, 0, 1]) {
      put(xf(box(0.2, 0.86, 0.04, 0.01), [k * 0.19, 0, -Math.abs(k) * 0.035], [0, -k * 0.35, 0]), TAB);
      put(xf(box(0.205, 0.04, 0.05, 0.01), [k * 0.19, 0.43, -Math.abs(k) * 0.035], [0, -k * 0.35, 0]), M.bronze);
      put(xf(box(0.205, 0.04, 0.05, 0.01), [k * 0.19, -0.43, -Math.abs(k) * 0.035], [0, -k * 0.35, 0]), M.bronze);
    }
    put(xf(box(0.03, 0.8, 0.03, 0.008), [0, 0, 0.03]), M.gold);
    put(xf(box(0.5, 0.03, 0.03, 0.008), [0, 0, 0.03]), M.gold);
    put(xf(ellip(0.08, 0.08, 0.05, 8, 5), [0, 0, 0.03]), M.bronze);
    put(xf(torus(0.09, 0.018, 4, 10), [0, 0, 0.03]), M.bronze);
  }
  // pilum (spear) in right hand
  const g: V3 = [-0.24, 0.94, 0.16];
  const W = { bone: BONE.weapon, pivot: g };
  b.add(xf(cyl(0.02, 0.02, 1.5, 5), [g[0], g[1] - 0.55, g[2] - 0.06], [0.08, 0, 0]), M.wood, W);
  b.add(xf(cyl(0.012, 0.012, 0.5, 4), [g[0], g[1] + 0.94, g[2] + 0.02], [0.08, 0, 0]), M.iron, W);
  b.add(xf(shard(0.035, 0.14, 4), [g[0], g[1] + 1.43, g[2] + 0.06], [0.08, 0, 0]), M.steel, W);
  b.add(xf(ellip(0.03, 0.05, 0.03, 5, 4), [g[0], g[1] + 0.93, g[2] + 0.02]), M.iron, W);
  // skull + galea with transverse crest
  const H = { bone: BONE.head, pivot: [0, 1.5, 0.0] as V3 };
  b.add(xf(ellip(0.1, 0.11, 0.115, 9, 7), [0, 1.62, 0.03]), SB, H);
  b.add(xf(box(0.13, 0.06, 0.1, 0.02), [0, 1.53, 0.08]), SBD, H); // dark jaw
  b.add(xf(box(0.1, 0.012, 0.02, 0.004), [0, 1.555, 0.13]), M.black, H);
  b.pair(xf(ellip(0.036, 0.034, 0.024, 6, 4), [0.042, 1.625, 0.127]), M.black, H); // deep sockets
  b.pair(xf(ellip(0.013, 0.013, 0.01, 4, 3), [0.042, 1.625, 0.138]), M.eyeCyan, H);
  b.add(xf(ellip(0.125, 0.105, 0.135, 10, 5, 0, P / 2), [0, 1.65, 0.02]), M.bronze, H);
  b.add(xf(torus(0.127, 0.014, 3, 14), [0, 1.65, 0.02], [P / 2, 0, 0], [1, 1.07, 1]), M.iron, H);
  b.add(xf(box(0.2, 0.02, 0.06, 0.008), [0, 1.665, 0.15], [-0.15, 0, 0]), M.bronze, H); // brow guard
  b.pair(xf(box(0.015, 0.13, 0.08, 0.006), [0.12, 1.58, 0.06], [0, 0, 0.1]), M.bronze, H); // cheek guards
  b.add(xf(lathe([[0.1, 0], [0.15, -0.06]], 8, P * 0.6, P * 0.8), [0, 1.6, 0.02]), M.bronze, H); // neck flare
  b.add(xf(box(0.03, 0.06, 0.03, 0.006), [0, 1.765, 0.02]), M.iron, H);
  b.add(xf(extrude([[-0.17, 0], [0.17, 0], [0.15, 0.08], [0.08, 0.14], [-0.08, 0.14], [-0.15, 0.08]], 0.05, 0.01), [0, 1.78, 0.02], [0, P / 2, 0]), { c: 0xa01e18, r: 0.95 }, H);
  b.add(xf(cloth(0.34, 0.6, 0.06, 3, 3, 0.3, 17), [0, 1.42, 0.16], [-0.08, 0, 0]), TAB, { bone: BONE.tail, pivot: [0, 1.42, 0.16] });
  b.add(xf(cloth(0.36, 0.62, 0.06, 3, 3, 0.3, 19), [0, 1.42, -0.14], [0.08, P, 0]), TAB, { bone: BONE.tail, pivot: [0, 1.42, -0.14] });
  b.add(xf(ellip(0.07, 0.08, 0.02, 6, 4), [0, 1.3, 0.2]), M.gold);
  return { geom: b.build(), height: 1.75, radius: 0.5, spec: spec({ weather: true, kits: [0.27, 0.54, 0.8, 1], hip: [0.92, 0], shoulder: [1.46, -0.01], neck: [1.5, 0], leg: 0.5, knee: 0.6, arm: 0.3, bob: 0.03, lean: 0.03, sway: 0.05, twist: 0.1, nod: 0.12, look: 0.4, weapon: 0.05, tail: 0.25, jerky: 2.2, rim: 0xffcf8a, headK: 1.25, weaponK: 1.35, atkHz: 1.0, rimK: 0.8, tone: 1.2 }) };
}

// ================================================================== CINDER IMP (1.0 m, flyer)
function imp(): ModelDef {
  const b = new ModelBuilder();
  const skin: Mat = { c: 0x8a2216, r: 0.5 };
  const skinDk: Mat = { c: 0x4a0f0a, r: 0.6 };
  const hip: V3 = [0.08, 0.42, -0.02], knee: V3 = [0.1, 0.27, 0.09], ankle: V3 = [0.1, 0.12, -0.05];
  b.pair(limb(hip, knee, 0.055, 0.04, 6), skin, { bone: BONE.legL, pivot: hip });
  b.pair(limb(knee, ankle, 0.035, 0.025, 6), skinDk, { bone: BONE.shinL, pivot: knee });
  b.pair(xf(cone(0.035, 0.06, 5), [0.1, 0.06, -0.04], [0.3, 0, 0]), M.horn, { bone: BONE.shinL, pivot: knee });
  // pot-bellied hunched body with ember cracks
  b.add(lathe([[0.0, 0.36], [0.1, 0.38], [0.15, 0.47], [0.15, 0.58], [0.12, 0.68], [0.07, 0.74], [0, 0.75]], 10), skin);
  b.add(xf(ellip(0.12, 0.12, 0.1, 8, 6), [0, 0.5, 0.06]), skinDk);
  for (let i = 0; i < 4; i++) b.add(xf(box(0.11 - i * 0.015, 0.008, 0.01, 0.003), [0, 0.46 + i * 0.05, 0.155 - Math.abs(i - 1.5) * 0.01], [0.2, 0, (i % 2 ? 0.3 : -0.3)]), M.ember);
  b.add(xf(ellip(0.1, 0.07, 0.03, 6, 4), [0, 0.42, 0.1]), M.leatherDk); // rag
  // head with swept horns and grin
  const H = { bone: BONE.head, pivot: [0, 0.72, 0.03] as V3 };
  b.add(xf(ellip(0.12, 0.11, 0.12, 9, 7), [0, 0.83, 0.07]), skin, H);
  b.add(xf(ellip(0.09, 0.045, 0.07, 7, 4), [0, 0.77, 0.12]), skinDk, H);
  b.add(xf(box(0.1, 0.012, 0.03, 0.005), [0, 0.785, 0.175], [0, 0, 0]), M.ember, H); // ember grin
  b.pair(xf(ellip(0.024, 0.017, 0.014, 6, 4), [0.045, 0.85, 0.175]), M.eyeAmber, H);
  b.pair(horn([[0.06, 0.9, 0.08], [0.12, 0.97, 0.02], [0.15, 1.0, -0.1], [0.13, 0.98, -0.18]], 0.032, 0.004, 7, 5), M.horn, H);
  b.pair(xf(extrude([[0, 0.03], [0.14, 0.0], [0, -0.03]], 0.015), [0.11, 0.84, 0.05], [0, 0.4, 0.25]), skin, H);
  // arms + trident
  const sh: V3 = [0.13, 0.66, 0.05], el: V3 = [0.17, 0.53, 0.12], ha: V3 = [0.14, 0.47, 0.22];
  b.pair(limb(sh, el, 0.035, 0.03, 6), skin, { bone: BONE.armL, pivot: sh });
  b.pair(limb(el, ha, 0.03, 0.025, 6), skin, { bone: BONE.armL, pivot: sh });
  for (let i = -1; i <= 1; i++) b.pair(xf(cone(0.01, 0.06, 4), [ha[0] + i * 0.015, ha[1], ha[2] + 0.02], [1.6, 0, 0]), M.horn, { bone: BONE.armL, pivot: sh });
  const g: V3 = [-0.14, 0.47, 0.22];
  const W = { bone: BONE.weapon, pivot: g };
  b.add(xf(cyl(0.012, 0.012, 0.8, 5), [g[0], g[1] - 0.25, g[2] - 0.1], [0.4, 0, 0]), M.iron, W);
  const tt: V3 = [g[0], g[1] + 0.52, g[2] + 0.22];
  b.add(xf(box(0.16, 0.025, 0.025, 0.005), tt, [0.4, 0, 0]), M.iron, W);
  for (const dx of [-0.07, 0, 0.07]) b.add(xf(cone(0.016, 0.13, 4), [tt[0] + dx, tt[1], tt[2]], [0.4, 0, 0]), M.fire, W);
  // bat wings: finger spars + scalloped membrane
  const wr: V3 = [0.08, 0.66, -0.08];
  const WG = { bone: BONE.wing, pivot: wr };
  const mem = extrude([[0, 0], [0.22, 0.17], [0.5, 0.24], [0.8, 0.12], [0.68, 0.0], [0.62, -0.12], [0.5, -0.06], [0.42, -0.24], [0.3, -0.12], [0.18, -0.24], [0.08, -0.1]], 0.012, 0);
  b.pair(xf(mem, [wr[0], wr[1], wr[2]], [-0.6, -0.35, 0.25]), { c: 0x5a1210, r: 0.7, e: 0.05 }, WG);
  const spar = (p: [number, number][]): THREE.BufferGeometry => xf(horn([[0, 0, 0], ...p.map(([x, y]) => [x, y, 0] as V3)], 0.018, 0.006, 4, 4), [wr[0], wr[1], wr[2]], [-0.6, -0.35, 0.25]);
  b.pair(spar([[0.22, 0.17], [0.5, 0.24], [0.8, 0.13]]), M.horn, WG);
  b.pair(spar([[0.4, 0.05], [0.62, -0.12]]), M.horn, WG);
  b.pair(spar([[0.25, -0.05], [0.42, -0.24]]), M.horn, WG);
  b.pair(spar([[0.12, -0.08], [0.18, -0.24]]), M.horn, WG);
  // tail with spade tip
  const tp: V3 = [0, 0.4, -0.12];
  const TL = { bone: BONE.tail, pivot: tp };
  b.add(horn([tp, [0, 0.3, -0.3], [0, 0.32, -0.5], [0, 0.45, -0.62]], 0.03, 0.01, 8, 5), skin, TL);
  b.add(xf(extrude([[0, 0], [0.06, -0.02], [0, 0.12], [-0.06, -0.02]], 0.015), [0, 0.46, -0.64], [0.7, 0, 0]), M.horn, TL);
  b.add(xf(ellip(0.07, 0.07, 0.07, 6, 5), [0, 0.47, -0.66]), { c: 0xffb040, r: 0.4, e: 6 }, TL); // ember tail tip: reads in clumps
  return { geom: b.build(), height: 1.0, radius: 0.45, spec: spec({ weather: true, mode: 'fly', hip: [0.42, 0], shoulder: [0.66, 0.05], neck: [0.72, 0.03], leg: 0.25, knee: 0.9, arm: 0.35, bob: 0.07, lean: 0.35, sway: 0.08, nod: 0.1, wing: 0.85, wingHz: 11, tail: 0.35, tailHz: 2.1, weapon: 0.2, weaponHz: 1.7, hover: 3.2, rim: 0xffa040, headK: 1.3, weaponK: 1.4, atkHz: 1.4, atk: 1.6, rimK: 0.45, warmRim: true, tone: 1.2 }) };
}

// ================================================================== MOUNTAIN OGRE (3.8 m)
function ogre(): ModelDef {
  const b = new ModelBuilder();
  const S = M.ogreSkin, SD = M.ogreSkinDk;
  const hip: V3 = [0.38, 1.35, 0], knee: V3 = [0.44, 0.75, 0.1], ankle: V3 = [0.44, 0.18, 0];
  b.pair(limb(hip, knee, 0.32, 0.27, 10), S, { bone: BONE.legL, pivot: hip });
  b.pair(limb(knee, ankle, 0.27, 0.21, 10), S, { bone: BONE.shinL, pivot: knee });
  b.pair(xf(box(0.42, 0.2, 0.6, 0.08), [0.45, 0.1, 0.1]), SD, { bone: BONE.shinL, pivot: knee });
  for (let i = 0; i < 3; i++) b.pair(xf(ellip(0.07, 0.07, 0.08, 6, 4), [0.33 + i * 0.11, 0.08, 0.38]), M.bone, { bone: BONE.shinL, pivot: knee });
  b.pair(xf(cyl(0.25, 0.24, 0.16, 10), [0.44, 0.24, 0.0]), M.fur, { bone: BONE.shinL, pivot: knee }); // ankle fur wrap
  // gut + chest (belly-dominant)
  b.add(xf(ellip(0.88, 0.92, 0.78, 14, 10), [0, 1.9, 0.18]), S);
  b.add(xf(ellip(0.06, 0.05, 0.03, 5, 3), [0, 1.82, 0.95]), SD);
  b.add(xf(ellip(0.85, 0.62, 0.62, 12, 8), [0, 2.6, -0.02]), S);
  b.pair(xf(ellip(0.36, 0.24, 0.2, 8, 5), [0.32, 2.62, 0.42], [0.3, 0, 0]), SD);
  b.add(xf(ellip(0.75, 0.38, 0.5, 10, 6), [0, 2.95, -0.18]), S); // hunched shoulders
  // rope belt with skull trophies, loincloth
  b.add(xf(torus(0.82, 0.06, 5, 18), [0, 1.42, 0.12], [P / 2 + 0.12, 0, 0], [1, 0.92, 1]), M.leather);
  for (const a of [-0.9, -0.3, 0.45]) {
    const x = Math.sin(a) * 0.82, z = Math.cos(a) * 0.74 + 0.12;
    b.add(xf(ellip(0.1, 0.11, 0.1, 7, 5), [x, 1.28, z]), M.bone);
    b.add(xf(box(0.08, 0.03, 0.04, 0.01), [x, 1.22, z + 0.07]), M.bone);
    for (const sx of [-0.035, 0.035]) b.add(xf(ellip(0.025, 0.025, 0.012, 4, 3), [x + sx, 1.3, z + 0.085]), M.black);
  }
  b.add(xf(cloth(0.7, 0.75, 0.12, 4, 3, 0.25, 11), [0, 1.42, 0.82], [-0.1, 0, 0]), M.fur, { bone: BONE.tail, pivot: [0, 1.42, 0.8] });
  b.add(xf(cloth(0.9, 0.7, 0.15, 4, 3, 0.25, 13), [0, 1.45, -0.55], [0.1, P, 0]), M.fur, { bone: BONE.tail, pivot: [0, 1.45, -0.55] });
  b.add(xf(ellip(0.86, 0.25, 0.76, 12, 5), [0, 1.28, 0.1]), M.leatherDk);
  // fur pelt over left shoulder + chest strap
  b.add(xf(ellip(0.45, 0.3, 0.5, 9, 6), [0.55, 3.02, -0.05], [0, 0, -0.4]), M.fur);
  b.add(xf(box(0.14, 1.6, 0.08, 0.03), [0.0, 2.55, 0.5], [0.35, 0, -0.62]), M.leatherDk);
  // head: tiny, forward, underbite, stubby horns
  const H = { bone: BONE.head, pivot: [0, 3.05, 0.3] as V3 };
  b.add(xf(ellip(0.28, 0.28, 0.27, 10, 8), [0, 3.25, 0.48]), S, H);
  b.add(xf(box(0.44, 0.2, 0.3, 0.08), [0, 3.07, 0.58]), SD, H);
  b.add(xf(box(0.46, 0.07, 0.12, 0.03), [0, 3.36, 0.7], [0.3, 0, 0]), SD, H); // unibrow
  b.pair(xf(ellip(0.035, 0.025, 0.02, 6, 4), [0.1, 3.3, 0.745]), M.eyeGold, H);
  b.add(xf(ellip(0.07, 0.08, 0.08, 6, 5), [0, 3.24, 0.76]), SD, H); // nose
  b.pair(horn([[0.14, 3.05, 0.7], [0.17, 3.2, 0.76], [0.14, 3.3, 0.74]], 0.05, 0.01, 5, 5), M.ivory, H);
  b.pair(xf(extrude([[0, 0.08], [0.22, 0.02], [0.24, -0.04], [0, -0.08]], 0.05, 0.015), [0.24, 3.25, 0.42], [0, 0.3, 0.2]), S, H);
  b.pair(horn([[0.14, 3.47, 0.4], [0.2, 3.62, 0.36], [0.19, 3.75, 0.26]], 0.07, 0.015, 5, 6), M.horn, H);
  // arms: long, thick, big fists
  const sh: V3 = [0.82, 2.85, 0], el: V3 = [1.02, 2.1, 0.12], ha: V3 = [0.98, 1.38, 0.38];
  const A = { bone: BONE.armL, pivot: sh };
  b.pair(limb(sh, el, 0.3, 0.26, 10), S, A);
  b.pair(limb(el, ha, 0.26, 0.24, 10), S, A);
  b.pair(xf(cyl(0.27, 0.26, 0.28, 10), [1.0, 1.6, 0.3], [0.35, 0, 0]), M.leatherDk, A);
  b.pair(xf(torus(0.28, 0.04, 4, 12), [1.01, 1.82, 0.22], [P / 2 + 0.35, 0, 0]), M.iron, A);
  b.pair(xf(torus(0.31, 0.04, 4, 12), [0.94, 2.45, 0.06], [P / 2 + 0.2, 0, 0]), M.gold, A);
  b.pair(xf(ellip(0.27, 0.25, 0.28, 9, 7), ha), SD, A);
  // iron pauldron (right) w/ spikes
  const AR = { bone: BONE.armR, pivot: [-0.82, 2.85, 0] as V3 };
  b.add(xf(ellip(0.45, 0.3, 0.45, 10, 5, 0, P / 2), [-0.9, 2.95, 0], [0, 0, 0.45]), M.iron, AR);
  for (let i = 0; i < 3; i++) b.add(xf(cone(0.07, 0.35, 5), [-1.0 - i * 0.05, 3.15 - i * 0.08, -0.2 + i * 0.2], [0, 0, 0.7]), M.steel, AR);
  // spiked club (right)
  const g: V3 = [-0.98, 1.38, 0.38];
  const W = { bone: BONE.weapon, pivot: g };
  const club = lathe([[0.0, -0.3], [0.1, -0.28], [0.11, 0.0], [0.17, 0.7], [0.27, 1.4], [0.3, 1.75], [0.22, 1.95], [0.0, 2.0]], 9);
  b.add(xf(club, g, [0.75, 0, 0]), M.woodLt, W);
  for (let i = 0; i < 10; i++) {
    const t = 1.05 + (i % 5) * 0.17, a = i * 2.4;
    const lp = new THREE.Vector3(Math.cos(a) * 0.25, t, Math.sin(a) * 0.25).applyEuler(new THREE.Euler(0.75, 0, 0));
    const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).applyEuler(new THREE.Euler(0.75, 0, 0));
    const sp = cone(0.05, 0.2, 4);
    sp.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    b.add(xf(sp, [g[0] + lp.x, g[1] + lp.y, g[2] + lp.z]), M.iron, W);
  }
  b.add(xf(torus(0.2, 0.035, 4, 10), [0, 0.55, 0], [P / 2, 0, 0]).applyMatrix4(new THREE.Matrix4().makeRotationX(0.75)).translate(g[0], g[1], g[2]), M.iron, W);
  return { geom: b.build(), height: 3.8, radius: 1.4, spec: spec({ weather: true, hip: [1.35, 0], shoulder: [2.85, 0], neck: [3.05, 0.3], leg: 0.38, knee: 0.55, arm: 0.28, bob: 0.1, lean: 0.06, sway: 0.08, twist: 0.1, nod: 0.06, look: 0.3, weapon: 0.12, weaponHz: 0.8, tail: 0.12, tailHz: 1.0, rim: 0xffc78a, headK: 1.1, weaponK: 1.15, atkHz: 0.6, rimK: 0.6, tone: 1.34 }) };
}

// ================================================================== DELVE MAW (burrower: armoured worm + umber-hulk front)
function burrower(): ModelDef {
  const b = new ModelBuilder();
  const T = { bone: BONE.tail, pivot: [0, 0.5, 0] as V3 };
  // segmented armoured worm body trailing behind
  const n = 7;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const z = -0.15 - t * 2.3, r = 0.52 - t * 0.33, y = r * 0.95;
    b.add(xf(ellip(r, r * 0.95, 0.24, 10, 6), [0, y, z]), M.chitinLt, T);
    b.add(xf(ellip(r * 1.08, r * 1.0, 0.2, 10, 5, 0, P * 0.55), [0, y + 0.02, z + 0.03], [-0.15, 0, 0]), M.chitin, T);
    b.add(xf(cone(0.05 * (1 - t * 0.5), 0.2 * (1 - t * 0.4), 4), [0, y + r * 0.95, z], [-0.5, 0, 0]), M.ivory, T);
    if (i < n - 2) b.pair(xf(cone(0.03, 0.14, 4), [r * 0.9, y * 0.6, z], [0, 0, -1.9]), M.horn, T); // little legs/spurs
  }
  b.add(xf(cone(0.08, 0.35, 5), [0, 0.2, -2.55], [-1.75, 0, 0]), M.chitin, T); // stinger tail
  // hulking front torso + carapace
  b.add(xf(ellip(0.62, 0.58, 0.55, 12, 8), [0, 0.78, 0.12]), M.chitinLt);
  b.add(xf(ellip(0.7, 0.55, 0.62, 12, 6, 0, P * 0.55), [0, 0.88, 0.02], [-0.25, 0, 0]), M.chitin);
  for (let i = 0; i < 4; i++) b.add(xf(torus(0.62 - i * 0.02, 0.035, 4, 14, P * 0.9), [0, 0.92 + i * 0.02, -0.25 + i * 0.17], [0.2, 0, P * 0.05 + P / 2 - P * 0.45 + P * 0.5 - P / 2], [1, 0.85, 1]), M.chitin);
  for (let i = 0; i < 3; i++) b.add(xf(cone(0.07, 0.3, 5), [0, 1.35 - i * 0.07, -0.1 + i * 0.25], [-0.4, 0, 0]), M.ivory);
  b.pair(xf(cone(0.06, 0.28, 5), [0.45, 1.15, -0.05], [-0.3, 0, -0.6]), M.ivory);
  // broad bushel-basket head with four eyes, mandibles, lamprey maw
  const H = { bone: BONE.head, pivot: [0, 0.95, 0.45] as V3 };
  b.add(xf(box(0.72, 0.42, 0.42, 0.12), [0, 0.98, 0.68]), M.hulkGrey, H);
  b.add(xf(ellip(0.4, 0.2, 0.25, 9, 5, 0, P / 2), [0, 1.16, 0.62]), M.chitin, H);
  b.pair(xf(ellip(0.05, 0.04, 0.035, 7, 5), [0.19, 1.08, 0.885]), M.eyeGold, H);
  b.pair(xf(ellip(0.028, 0.024, 0.02, 6, 4), [0.29, 1.12, 0.875]), M.eyeGold, H);
  b.add(xf(torus(0.15, 0.05, 6, 12), [0, 0.88, 0.89]), M.mouth, H);
  b.add(xf(cyl(0.13, 0.05, 0.04, 10), [0, 0.88, 0.86], [P / 2, 0, 0]), { c: 0x8a1a0a, r: 0.6, e: 1.2 }, H);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * P * 2;
    b.add(xf(cone(0.022, 0.09, 4), [Math.cos(a) * 0.14, 0.88 + Math.sin(a) * 0.14, 0.9], [0, 0, a + P / 2]), M.ivory, H);
  }
  b.pair(horn([[0.22, 0.85, 0.85], [0.36, 0.82, 1.08], [0.26, 0.78, 1.3], [0.1, 0.8, 1.35]], 0.06, 0.01, 8, 5), M.ivory, { bone: BONE.jaw, pivot: [0.22, 0.85, 0.85] });
  // ape-like arms with huge claws (claw-walk)
  const sh: V3 = [0.55, 1.0, 0.25], el: V3 = [0.82, 0.62, 0.45], ha: V3 = [0.7, 0.18, 0.78];
  const A = { bone: BONE.armL, pivot: sh };
  b.pair(limb(sh, el, 0.2, 0.16, 8), M.hulkGrey, A);
  b.pair(limb(el, ha, 0.16, 0.14, 8), M.hulkGrey, A);
  b.pair(xf(ellip(0.28, 0.18, 0.28, 8, 5, 0, P / 2), [0.6, 1.08, 0.25], [0, 0, -0.6]), M.chitin, A);
  b.pair(xf(ellip(0.18, 0.12, 0.2, 7, 5, 0, P / 2), [0.82, 0.55, 0.52], [0.5, 0, -0.9]), M.chitin, A);
  b.pair(xf(ellip(0.16, 0.12, 0.16, 7, 5), ha), M.chitin, A);
  for (let i = -1; i <= 1; i++) b.pair(horn([[ha[0] + i * 0.08, ha[1], ha[2] + 0.08], [ha[0] + i * 0.11, ha[1] - 0.05, ha[2] + 0.28], [ha[0] + i * 0.1, ha[1] - 0.17, ha[2] + 0.38]], 0.045, 0.006, 5, 5), M.ivory, A);
  return { geom: b.build(), height: 1.4, radius: 0.9, spec: spec({ weather: true, mode: 'worm', hip: [0.6, 0], shoulder: [1.0, 0.25], neck: [0.95, 0.45], leg: 0, knee: 0, arm: 0.5, bob: 0.06, lean: 0.0, sway: 0.05, twist: 0.12, nod: 0.08, look: 0.3, tail: 0.28, jaw: 0.0, rim: 0xe8c26a, headK: 1.15, atkHz: 1.1, atk: 0.8, rimK: 0.7 }) };
}

// ================================================================== HEX SHAMAN (1.6 m)
function shaman(): ModelDef {
  const b = new ModelBuilder();
  const S = { c: 0x5e7a3a, r: 0.6 }, SD = { c: 0x445a28, r: 0.7 };
  const hip: V3 = [0.1, 0.62, 0], knee: V3 = [0.11, 0.36, 0.06], ankle: V3 = [0.11, 0.08, -0.01];
  b.pair(limb(hip, knee, 0.06, 0.05, 6), S, { bone: BONE.legL, pivot: hip });
  b.pair(limb(knee, ankle, 0.05, 0.04, 6), S, { bone: BONE.shinL, pivot: knee });
  b.pair(xf(box(0.1, 0.05, 0.18, 0.02), [0.11, 0.03, 0.03]), SD, { bone: BONE.shinL, pivot: knee });
  b.pair(xf(torus(0.05, 0.015, 3, 8), [0.11, 0.14, 0], [P / 2, 0, 0]), M.bone, { bone: BONE.shinL, pivot: knee });
  // robe: upper bell + split tabards that sway
  b.add(lathe([[0.27, 0.62], [0.24, 0.8], [0.2, 1.0], [0.19, 1.12], [0.0, 1.14]], 12), M.purple);
  b.add(xf(cloth(0.32, 0.55, 0.1, 4, 3, 0.3, 21), [0, 0.8, 0.18], [-0.12, 0, 0]), M.purple, { bone: BONE.tail, pivot: [0, 0.8, 0.18] });
  b.add(xf(cloth(0.42, 0.62, 0.14, 4, 3, 0.3, 23), [0, 0.85, -0.17], [0.12, P, 0]), M.purple, { bone: BONE.tail, pivot: [0, 0.85, -0.17] });
  b.pair(xf(cloth(0.2, 0.45, 0.05, 2, 3, 0.3, 25), [0.23, 0.78, 0.0], [0, P / 2, 0.1]), { c: 0x2e2040, r: 0.85 }, { bone: BONE.tail, pivot: [0.23, 0.78, 0] });
  b.add(xf(torus(0.22, 0.025, 4, 12), [0, 0.8, 0], [P / 2, 0, 0], [1, 0.85, 1]), M.red);
  for (let i = 0; i < 3; i++) b.add(xf(ellip(0.04, 0.05, 0.03, 5, 4), [0.12 + i * 0.07, 0.72, 0.17 - i * 0.05]), [M.bone, M.gold, M.bone][i]); // fetishes
  // hunched torso, bead necklace, feather mantle
  b.add(xf(ellip(0.2, 0.22, 0.17, 9, 7), [0, 1.17, 0.03], [0.4, 0, 0]), S);
  b.add(xf(ellip(0.26, 0.12, 0.22, 10, 5), [0, 1.3, -0.03]), M.fur);
  for (let i = 0; i < 9; i++) {
    const a = -1.2 + i * 0.3;
    b.add(xf(ellip(0.025, 0.03, 0.02, 4, 3), [Math.sin(a) * 0.17, 1.22 - Math.cos(a) * 0.05, Math.cos(a) * 0.17 + 0.03]), i % 3 === 1 ? M.ivory : M.red);
  }
  for (let i = 0; i < 6; i++) {
    const a = -2.2 + (i / 5) * 4.4;
    b.add(xf(extrude([[0, 0], [0.04, -0.05], [0.03, -0.22], [0, -0.26], [-0.03, -0.22], [-0.04, -0.05]], 0.012), [Math.sin(a) * 0.24, 1.33, Math.cos(a) * 0.2 - 0.03], [0.4 * Math.cos(a), a, 0]), i % 2 ? M.featherK : M.feather);
  }
  // head: skull mask with feather headdress
  const H = { bone: BONE.head, pivot: [0, 1.3, 0.08] as V3 };
  b.add(xf(ellip(0.13, 0.13, 0.13, 9, 7), [0, 1.42, 0.12]), S, H);
  b.add(xf(ellip(0.12, 0.16, 0.06, 8, 6, 0, P), [0, 1.41, 0.22]), M.bone, H);
  b.pair(horn([[0.1, 1.5, 0.22], [0.16, 1.58, 0.2], [0.17, 1.66, 0.12]], 0.025, 0.004, 5, 4), M.ivory, H);
  b.pair(xf(ellip(0.045, 0.038, 0.02, 6, 4), [0.048, 1.45, 0.272], [0, 0, 0.4]), M.black, H);
  b.pair(xf(ellip(0.016, 0.014, 0.01, 4, 3), [0.045, 1.45, 0.29]), M.eyeGreen, H);
  b.add(xf(box(0.11, 0.015, 0.02, 0.005), [0, 1.36, 0.285]), M.black, H);
  for (let i = 0; i < 5; i++) b.add(xf(box(0.016, 0.035, 0.015, 0.004), [-0.04 + i * 0.02, 1.345, 0.283]), M.ivory, H);
  b.add(xf(box(0.012, 0.16, 0.012, 0.004), [0, 1.43, 0.29]), M.red, H); // painted stripe
  b.pair(xf(extrude([[0, 0.025], [0.16, 0.0], [0, -0.025]], 0.015), [0.11, 1.43, 0.1], [0, 0.5, 0.3]), S, H);
  for (let i = 0; i < 7; i++) {
    const a = -1.1 + (i / 6) * 2.2;
    const L = 0.36 + (i === 3 ? 0.12 : 0) - Math.abs(a) * 0.06;
    const fe = extrude([[0, 0], [0.04, 0.06], [0.045, L * 0.8], [0, L], [-0.045, L * 0.8], [-0.04, 0.06]], 0.012);
    b.add(xf(fe, [Math.sin(a) * 0.1, 1.5, 0.05 - Math.cos(a) * 0.02], [-0.45, 0, -a * 0.8]), [M.feather, M.featherW, M.featherK][i % 3], H);
  }
  b.pair(horn([[0.09, 1.52, 0.06], [0.2, 1.62, 0.02], [0.24, 1.78, -0.04]], 0.022, 0.006, 6, 4), M.boneDk, H); // antlers
  b.pair(horn([[0.19, 1.63, 0.02], [0.28, 1.68, 0.05]], 0.012, 0.004, 3, 4), M.boneDk, H);
  // arms
  const sh: V3 = [0.2, 1.24, 0.05], el: V3 = [0.26, 1.04, 0.1], ha: V3 = [0.22, 0.92, 0.24];
  b.pair(limb(sh, el, 0.05, 0.043, 6), S, { bone: BONE.armL, pivot: sh });
  b.pair(limb(el, ha, 0.043, 0.036, 6), S, { bone: BONE.armL, pivot: sh });
  b.pair(xf(cone(0.08, 0.2, 7, true), [0.25, 1.06, 0.12], [2.6, 0, 0]), M.purple, { bone: BONE.armL, pivot: sh });
  b.add(xf(ellip(0.05, 0.05, 0.05, 6, 4), [0.22, 0.92, 0.24]), SD, { bone: BONE.armL, pivot: sh });
  b.add(xf(ellip(0.045, 0.045, 0.045, 6, 4), [0.23, 0.97, 0.3]), M.eyeGreen, { bone: BONE.armL, pivot: sh }); // hex orb
  // staff with bound skull totem & glowing crystal
  const g: V3 = [-0.22, 0.92, 0.24];
  const W = { bone: BONE.weapon, pivot: g };
  b.add(horn([[g[0], 0.08, g[2] - 0.06], [g[0] + 0.02, 0.7, g[2] - 0.01], [g[0] - 0.02, 1.3, g[2] + 0.04], [g[0], 1.85, g[2] + 0.07]], 0.03, 0.022, 8, 5), M.wood, W);
  const t: V3 = [g[0], 1.86, g[2] + 0.07];
  b.add(xf(ellip(0.075, 0.08, 0.085, 7, 5), [t[0], t[1] + 0.06, t[2]]), M.bone, W);
  b.pair(xf(ellip(0.02, 0.02, 0.012, 4, 3), [0.025, t[1] + 0.07, t[2] + 0.075]).translate(t[0], 0, 0), M.eyeGreen, W);
  for (let i = 0; i < 3; i++) {
    const a = i * 2.09;
    b.add(horn([[t[0], t[1] + 0.12, t[2]], [t[0] + Math.cos(a) * 0.09, t[1] + 0.22, t[2] + Math.sin(a) * 0.09], [t[0] + Math.cos(a) * 0.05, t[1] + 0.36, t[2] + Math.sin(a) * 0.05]], 0.015, 0.006, 4, 4), M.wood, W);
  }
  b.add(xf(shard(0.06, 0.26, 5), [t[0], t[1] + 0.15, t[2]]), M.eyeGreen, W);
  b.add(xf(torus(0.045, 0.01, 3, 8), [t[0], t[1] - 0.04, t[2]], [P / 2, 0, 0]), M.red, W);
  for (let i = 0; i < 3; i++) {
    b.add(horn([[t[0] + 0.04 - i * 0.04, t[1] - 0.04, t[2]], [t[0] + 0.05 - i * 0.05, t[1] - 0.2, t[2] + 0.02]], 0.004, 0.004, 2, 3), M.leatherDk, W);
    b.add(xf(extrude([[0, 0], [0.02, -0.03], [0.015, -0.12], [0, -0.14], [-0.015, -0.12], [-0.02, -0.03]], 0.008), [t[0] + 0.05 - i * 0.05, t[1] - 0.2, t[2] + 0.02]), i === 1 ? M.featherW : M.feather, W);
  }
  return { geom: b.build(), height: 1.6, radius: 0.55, spec: spec({ weather: true, hip: [0.62, 0], shoulder: [1.24, 0.05], neck: [1.3, 0.08], leg: 0.45, knee: 0.7, arm: 0.25, bob: 0.03, lean: 0.12, sway: 0.06, twist: 0.08, nod: 0.08, look: 0.45, weapon: 0.08, weaponHz: 1.0, tail: 0.22, rim: 0x7cff4f, headK: 1.2, weaponK: 1.35, atkHz: 0.8, atk: 1.8, rimK: 0.6 }) };
}

// ================================================================== ABYSSAL WARLORD (boss, 7.5 m)
/** the largest by far: 35 ms in one go, so it is made in steps */
function* boss(): Generator<undefined, ModelDef, undefined> {
  const b = new ModelBuilder();
  const D = { c: 0x7a2016, r: 0.5 }, DD = { c: 0x3e100c, r: 0.6 }; // lifted hide: reads on dark inferno ground
  const BI = { c: 0x6a6a74, r: 0.42, m: 0.85 }; // brighter gunmetal armour
  // digitigrade legs
  const hip: V3 = [0.62, 3.35, 0], knee: V3 = [0.72, 2.15, 0.55], ankle: V3 = [0.74, 0.8, -0.3], toe: V3 = [0.74, 0.12, 0.15];
  b.pair(limb(hip, knee, 0.46, 0.36, 10), D, { bone: BONE.legL, pivot: hip });
  b.pair(limb(knee, ankle, 0.32, 0.24, 9), DD, { bone: BONE.shinL, pivot: knee });
  b.pair(limb(ankle, toe, 0.22, 0.2, 8), DD, { bone: BONE.shinL, pivot: knee });
  b.pair(xf(box(0.48, 0.3, 0.55, 0.08), [0.74, 0.15, 0.25]), M.horn, { bone: BONE.shinL, pivot: knee });
  b.pair(xf(lathe([[0.34, 0], [0.38, 0.5], [0.3, 1.1]], 9, -1.2, 2.4), [0.73, 1.0, -0.15], [-0.55, 0, 0]), BI, { bone: BONE.shinL, pivot: knee }); // greave
  b.pair(xf(cone(0.09, 0.45, 5), [0.73, 2.15, 0.85], [1.3, 0, 0]), M.steel, { bone: BONE.shinL, pivot: knee }); // knee spike
  b.pair(xf(ellip(0.33, 0.27, 0.3, 8, 5), [0.72, 2.16, 0.6]), BI, { bone: BONE.shinL, pivot: knee });
  yield;
  // armoured belt, skull buckle, tassets
  b.add(xf(cyl(0.95, 0.9, 0.5, 14), [0, 3.25, 0], [0, 0, 0], [1, 1, 0.72]), BI);
  b.add(xf(torus(0.93, 0.05, 4, 16), [0, 3.5, 0], [P / 2, 0, 0], [1, 0.72, 1]), M.gold);
  b.add(xf(ellip(0.26, 0.3, 0.2, 9, 7), [0, 3.3, 0.7]), M.bone);
  b.pair(xf(ellip(0.07, 0.07, 0.04, 6, 4), [0.09, 3.36, 0.86]), M.fire);
  b.add(xf(box(0.22, 0.08, 0.1, 0.03), [0, 3.1, 0.8]), M.bone);
  for (let i = 0; i < 4; i++) {
    const a = -0.9 + i * 0.6;
    b.add(xf(box(0.45, 1.1, 0.07, 0.03), [Math.sin(a) * 0.9, 2.65, Math.cos(a) * 0.66], [-0.08, a, 0]), BI, { bone: BONE.tail, pivot: [Math.sin(a) * 0.9, 3.2, Math.cos(a) * 0.66] });
    b.add(xf(box(0.47, 0.06, 0.09, 0.02), [Math.sin(a) * 0.9, 2.12, Math.cos(a) * 0.69], [-0.08, a, 0]), M.gold, { bone: BONE.tail, pivot: [Math.sin(a) * 0.9, 3.2, Math.cos(a) * 0.66] });
  }
  b.add(xf(cloth(1.0, 1.9, 0.2, 4, 4, 0.3, 31), [0, 3.3, 0.72], [-0.08, 0, 0]), M.redDk, { bone: BONE.tail, pivot: [0, 3.3, 0.72] });
  yield;
  // V-taper torso with lava cracks
  b.add(xf(extrude([[-0.62, 0], [0.62, 0], [1.25, 1.55], [1.05, 2.05], [-1.05, 2.05], [-1.25, 1.55]], 1.1, 0.2), [0, 3.4, 0]), D);
  b.pair(xf(ellip(0.62, 0.42, 0.28, 10, 6), [0.48, 4.9, 0.42], [0.15, 0, 0]), D);
  for (let i = 0; i < 3; i++) b.pair(xf(ellip(0.2, 0.15, 0.1, 6, 4), [0.2, 3.75 + i * 0.33, 0.5]), DD);
  const cracks: [V3, number, number][] = [[[0.35, 4.3, 0.58], 0.9, 0.6], [[-0.4, 4.6, 0.6], 0.8, -0.5], [[0.6, 4.95, 0.68], 0.5, 1.2], [[-0.15, 3.8, 0.6], 0.55, 0.2], [[-0.65, 5.0, 0.66], 0.45, -1.1]];
  for (const [p, l, r] of cracks) b.add(xf(box(0.06, l, 0.04, 0.01), p, [0, 0, r]), M.lava);
  b.add(xf(ellip(1.1, 0.6, 0.75, 12, 7), [0, 5.45, -0.12]), D); // trapezius hump
  yield;
  // pauldrons: stacked plates with skulls and spikes
  const sh: V3 = [1.2, 5.25, 0];
  const A = { bone: BONE.armL, pivot: sh };
  for (let i = 0; i < 3; i++) b.pair(xf(ellip(0.72 - i * 0.12, 0.42 - i * 0.05, 0.7 - i * 0.1, 11, 5, 0, P / 2), [1.32 + i * 0.08, 5.5 - i * 0.28, 0], [0, 0, -0.5 - i * 0.15]), i === 0 ? BI : M.horn, A);
  b.pair(xf(torus(0.7, 0.05, 4, 16), [1.32, 5.5, 0], [P / 2, 0, -0.5]), M.gold, A);
  b.pair(xf(ellip(0.2, 0.22, 0.2, 7, 5), [1.6, 5.4, 0.42]), M.bone, A);
  for (let i = 0; i < 3; i++) b.pair(xf(cone(0.17, 1.55 - i * 0.3, 5), [1.3 + i * 0.12, 5.85 - i * 0.12, -0.35 + i * 0.3], [-0.15, 0, -0.32 - i * 0.12]), M.horn, A); // tall shoulder spikes break the top-down outline
  yield;
  // arms
  const el: V3 = [1.55, 4.0, 0.15], ha: V3 = [1.5, 3.0, 0.65];
  b.pair(limb(sh, el, 0.42, 0.36, 10), D, A);
  b.pair(limb(el, ha, 0.36, 0.3, 10), D, A);
  b.pair(xf(cyl(0.38, 0.34, 0.65, 10), [1.53, 3.2, 0.5], [0.5, 0, 0]), BI, A);
  for (let i = 0; i < 3; i++) b.pair(xf(cone(0.06, 0.3, 4), [1.88, 3.35 + i * 0.18, 0.35 - i * 0.12], [0, 0, -1.5]), M.steel, A);
  b.pair(xf(ellip(0.32, 0.3, 0.34, 9, 7), ha), DD, A);
  for (let i = -1; i <= 1; i++) b.pair(xf(cone(0.05, 0.3, 4), [ha[0] + i * 0.12, ha[1] - 0.12, ha[2] + 0.28], [1.9, 0, 0]), M.horn, A);
  b.add(xf(ellip(0.32, 0.32, 0.32, 10, 8), [1.55, 3.5, 0.95]), M.fire, A); // hellfire orb in left hand
  yield;
  // head: elongated skull, jaw, burning crown, great horns
  const H = { bone: BONE.head, pivot: [0, 5.8, 0.2] as V3 };
  b.add(xf(ellip(0.42, 0.48, 0.5, 11, 8), [0, 6.3, 0.35]), DD, H);
  b.add(xf(box(0.78, 0.14, 0.26, 0.06), [0, 6.48, 0.78], [0.35, 0, 0]), DD, H);
  b.pair(xf(ellip(0.1, 0.06, 0.05, 6, 4), [0.17, 6.38, 0.82]), M.fire, H);
  b.add(xf(ellip(0.1, 0.12, 0.1, 6, 4), [0, 6.2, 0.86]), D, H);
  b.pair(horn([[0.3, 6.55, 0.3], [0.95, 6.8, 0.25], [1.6, 7.3, 0.12], [1.9, 8.05, 0.0], [1.75, 8.7, -0.1]], 0.25, 0.03, 14, 7), M.horn, H); // great horns sweep up and out
  b.pair(xf(torus(0.2, 0.04, 3, 10), [1.25, 7.0, 0.18], [0, 0.9, 0.6]), M.gold, H);
  b.pair(horn([[0.2, 6.7, 0.1], [0.35, 7.1, -0.2], [0.3, 7.35, -0.6]], 0.1, 0.02, 7, 6), M.horn, H);
  yield;
  // act 1: gold war-crown
  b.withVariant(1, () => {
    b.add(xf(torus(0.42, 0.06, 4, 16), [0, 6.72, 0.3], [P / 2 - 0.15, 0, 0]), M.gold, H);
    for (let i = 0; i < 7; i++) {
      const a = -1.4 + (i / 6) * 2.8;
      const x = Math.sin(a) * 0.42, z = 0.3 + Math.cos(a) * 0.42;
      b.add(xf(cone(0.06, 0.35 + (i === 3 ? 0.2 : 0), 4), [x, 6.72, z], [0.15, 0, 0]), M.gold, H);
      b.add(xf(shard(0.1, 0.5 + (i % 2) * 0.25, 4), [x, 6.85, z]), { c: 0xffc040, r: 0.4, e: 6.0 }, H);
    }
  });
  yield;
  // act 3: burning iron crown of tall blades + a third, forward-sweeping horn pair
  b.withVariant(2, () => {
    b.add(xf(torus(0.46, 0.08, 4, 16), [0, 6.74, 0.3], [P / 2 - 0.15, 0, 0]), BI, H);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * P * 2;
      const x = Math.sin(a) * 0.46, z = 0.3 + Math.cos(a) * 0.46;
      const tall = 0.6 + (i % 2) * 0.35 + (i === 0 ? 0.35 : 0);
      b.add(xf(shard(0.09, tall, 4, 0.2), [x, 6.72, z], [Math.cos(a) * 0.25, 0, -Math.sin(a) * 0.25]), BI, H);
      b.add(xf(shard(0.13, tall * 1.25, 5, 0.3), [x * 1.05, 6.8, z], [Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.3]), M.fire, H);
    }
    b.pair(horn([[0.35, 6.3, 0.55], [0.8, 6.2, 0.9], [1.0, 6.45, 1.35], [0.85, 6.8, 1.6]], 0.14, 0.02, 10, 6), M.horn, H);
  });
  yield;
  const J = { bone: BONE.jaw, pivot: [0, 6.15, 0.35] as V3 };
  b.add(xf(box(0.55, 0.16, 0.5, 0.06), [0, 6.0, 0.6]), DD, J);
  b.pair(xf(cone(0.05, 0.22, 4), [0.2, 6.04, 0.82]), M.ivory, J);
  b.add(xf(box(0.42, 0.05, 0.08, 0.02), [0, 6.1, 0.82]), M.fire, J);
  // floating sigil ring behind head
  b.add(xf(torus(0.9, 0.04, 4, 24), [0, 6.6, -0.65], [0.1, 0, 0]), M.rune, H);
  for (let i = 0; i < 6; i++) b.add(xf(shard(0.07, 0.22, 4), [Math.cos(i * 1.047) * 0.9, 6.6 + Math.sin(i * 1.047) * 0.9, -0.65], [0, 0, i * 1.047 - P / 2]), M.rune, H);
  yield;
  // tattered cape
  b.add(xf(cloth(1.6, 3.1, 0.45, 5, 4, 0.4, 41), [0, 5.55, -0.62], [0.12, P, 0]), M.redDk, { bone: BONE.tail, pivot: [0, 5.55, -0.62] });
  b.add(xf(box(2.3, 0.18, 0.2, 0.05), [0, 5.6, -0.6]), M.gold);
  yield;
  // huge cleaver (right hand), local frame: grip at origin, blade up +Y
  const g: V3 = [-1.5, 3.0, 0.65];
  const W = { bone: BONE.weapon, pivot: g };
  b.withFrame(g, [0.35, 0, 0.5], () => {
    b.add(cyl(0.09, 0.09, 1.5, 7).translate(0, -0.85, 0), M.leatherDk, W);
    b.add(xf(ellip(0.16, 0.16, 0.16, 6, 4), [0, -0.9, 0]), M.gold, W);
    b.add(xf(box(0.75, 0.16, 0.26, 0.04), [0, 0.6, 0]), M.gold, W);
    b.add(xf(cone(0.06, 0.3, 4), [0.38, 0.6, 0], [0, 0, -P / 2]), M.gold, W);
    b.add(xf(cone(0.06, 0.3, 4), [-0.38, 0.6, 0], [0, 0, P / 2]), M.gold, W);
    const blade = extrude([[-0.12, 0], [0.38, 0], [0.62, 0.6], [0.7, 2.4], [0.4, 3.2], [0.15, 3.3], [0.25, 2.8], [-0.05, 2.6], [-0.15, 1.5], [-0.1, 0.6]], 0.16, 0.05);
    b.add(xf(blade, [0, 0.65, 0], [0, P / 2, 0]), { c: 0x4a4a52, r: 0.45, m: 0.9 }, W);
    const edge = extrude([[0.6, 0.62], [0.7, 0.62], [0.78, 2.4], [0.45, 3.28], [0.4, 3.2], [0.7, 2.4]], 0.18, 0.02);
    b.add(xf(edge, [0, 0.65, 0], [0, P / 2, 0]), { c: 0xff7a2a, r: 0.3, m: 0.6, e: 1.6 }, W);
    for (let k = 0; k < 4; k++) for (const sd of [-1, 1]) b.add(xf(box(0.03, 0.22, 0.2, 0.01), [sd * 0.085, 1.0 + k * 0.45, -0.25]), M.rune, W);
  });
  // ---- hero detail (both acts): spine ridge, chest core, rune bands, belt trophies, chains
  for (let i = 0; i < 7; i++) b.add(xf(cone(0.14 - i * 0.008, 0.75 - Math.abs(i - 2) * 0.08, 5), [0, 5.95 - i * 0.36, -0.55 - Math.sin(i * 0.4) * 0.12], [-1.0 - i * 0.05, 0, 0]), M.horn);
  b.add(xf(lathe([[0, 0], [0.3, 0.02], [0.34, 0.1], [0.22, 0.2], [0, 0.22]], 8), [0, 4.55, 0.68], [P / 2, 0, 0]), M.gold);
  b.add(xf(shard(0.3, 0.8, 6, 0.5), [0, 4.2, 0.86], [0, 0, 0]), { c: 0xff5a18, r: 0.3, e: 7.0 });
  for (const sd of [1, -1]) {
    for (let k = 0; k < 2; k++) b.add(xf(torus(0.37, 0.035, 3, 12), [sd * 1.52, 3.55 + k * 0.22, 0.42], [P / 2 + 0.5, 0, 0]), M.rune, { bone: sd > 0 ? BONE.armL : BONE.armR, pivot: [sd * 1.2, 5.25, 0] });
    b.add(xf(torus(0.4, 0.035, 3, 12), [sd * 0.69, 2.75, 0.3], [P / 2 + 0.4, 0, 0]), M.rune, { bone: sd > 0 ? BONE.legL : BONE.legR, pivot: [sd * 0.62, 3.35, 0] });
  }
  for (let i = 0; i < 4; i++) {
    const a = -1.3 + i * 0.85 + (i > 1 ? 0.35 : 0);
    const x = Math.sin(a) * 0.98, z = Math.cos(a) * 0.72;
    const T = { bone: BONE.tail, pivot: [x, 3.2, z] as V3 };
    b.add(horn([[x, 3.2, z], [x * 1.02, 2.95, z * 1.04], [x * 1.03, 2.7, z * 1.05]], 0.025, 0.025, 3, 4), BI, T);
    b.add(xf(ellip(0.15, 0.17, 0.16, 7, 5), [x * 1.04, 2.52, z * 1.07]), M.bone, T);
    for (const e of [-0.055, 0.055]) b.add(xf(ellip(0.04, 0.04, 0.03, 5, 3), [x * 1.04 + e * Math.cos(a), 2.55, z * 1.07 + 0.13 - e * Math.sin(a)]), M.black, T);
  }
  b.add(horn([[1.0, 3.1, 0.5], [0.6, 2.75, 0.85], [0, 2.6, 0.92], [-0.6, 2.75, 0.85], [-1.0, 3.1, 0.5]], 0.04, 0.04, 12, 4), BI);
  // spiked iron gorget over the hump: dark value break between the red shoulders, seen from above
  b.add(xf(ellip(1.0, 0.4, 0.7, 12, 5, 0, P / 2), [0, 5.75, -0.15]), BI);
  for (let i = 0; i < 5; i++) b.add(xf(cone(0.1, 0.55, 4), [-0.6 + i * 0.3, 6.0, -0.35], [-0.5, 0, (i - 2) * -0.25]), M.steel);
  b.pair(xf(ellip(0.28, 0.2, 0.2, 7, 5), [1.0, 5.8, -0.6]), M.gold);

  // ---- act 3 only: second pair of arms wielding flame swords
  b.withVariant(2, () => {
    const ls: V3 = [0.95, 4.35, 0.25], le: V3 = [1.6, 3.75, 0.75], lh: V3 = [1.5, 3.55, 1.45];
    const LA = { bone: BONE.armL, pivot: ls };
    b.pair(xf(ellip(0.4, 0.3, 0.4, 8, 5, 0, P / 2), [1.0, 4.5, 0.25], [0, 0, -0.6]), M.horn, LA);
    b.pair(limb(ls, le, 0.3, 0.25, 9), D, LA);
    b.pair(limb(le, lh, 0.25, 0.21, 9), D, LA);
    b.pair(xf(cyl(0.27, 0.24, 0.45, 9), [1.56, 3.67, 1.0], [1.3, 0, 0]), M.rune, LA);
    b.pair(xf(ellip(0.23, 0.22, 0.25, 8, 6), lh), DD, LA);
    const F = (g: THREE.BufferGeometry) => xf(g, lh, [1.05, 0, 0]);
    b.pair(F(xf(box(0.42, 0.1, 0.16, 0.03), [0, 0.15, 0])), BI, LA);
    b.pair(F(cyl(0.06, 0.06, 0.5, 6).translate(0, -0.3, 0)), M.leatherDk, LA);
    b.pair(F(xf(extrude([[-0.12, 0], [0.12, 0], [0.16, 1.6], [0.05, 2.3], [0, 2.4], [-0.16, 1.6]], 0.08, 0.02), [0, 0.2, 0])), { c: 0xffb040, r: 0.3, m: 0.4, e: 3.2 }, LA);
    b.pair(F(xf(extrude([[-0.2, 0.1], [0.2, 0.1], [0.26, 1.5], [0, 2.7], [-0.26, 1.5]], 0.02), [0, 0.2, 0])), { c: 0xff4a10, r: 0.5, e: 2.4 }, LA);
  });

  return { geom: b.build(), height: 7.5, radius: 2.6, spec: spec({ weather: true, hip: [3.35, 0], shoulder: [5.25, 0], neck: [5.8, 0.2], leg: 0.32, knee: 0.4, arm: 0.2, bob: 0.14, lean: 0.06, sway: 0.05, twist: 0.08, nod: 0.05, look: 0.2, weapon: 0.15, weaponHz: 0.6, tail: 0.14, tailHz: 0.9, jaw: 0.35, rim: 0xff2a2a, headK: 1.12, weaponK: 1.15, atkHz: 0.45, atk: 2.2, rimK: 0.3, cracks: true, tone: 1.35 }) };
}

// ================================================================== RIME WRAITH (1.8 m flyer, translucent)
function wraith(): ModelDef {
  const b = new ModelBuilder();
  // robe body tapering into nothing
  b.add(lathe([[0.02, 0.15], [0.22, 0.35], [0.33, 0.75], [0.34, 1.05], [0.3, 1.3], [0.22, 1.42], [0.0, 1.44]], 12), M.ghost);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * P * 2 + 0.2;
    const r = 0.3;
    b.add(xf(cloth(0.22, 0.75 + (i % 3) * 0.18, 0.04, 2, 4, 0.5, 50 + i), [Math.sin(a) * r, 0.75, Math.cos(a) * r], [0.12, a, 0]), i % 2 ? M.ghost : M.ghostDk, { bone: BONE.tail, pivot: [Math.sin(a) * r, 0.9, Math.cos(a) * r] });
  }
  b.add(xf(torus(0.3, 0.02, 3, 14), [0, 1.0, 0], [P / 2, 0, 0]), { c: 0x6a7a8a, r: 0.4, m: 0.8 });
  // hood with void face and glowing eyes
  const H = { bone: BONE.head, pivot: [0, 1.4, 0.0] as V3 };
  b.add(xf(lathe([[0.0, 0.0], [0.17, 0.05], [0.22, 0.2], [0.2, 0.35], [0.12, 0.44], [0.02, 0.5]], 10, P * 0.18, P * 1.64), [0, 1.36, 0.0], [0.25, P, 0]), M.ghostDk, H);
  b.add(xf(horn([[0, 1.75, -0.08], [0, 1.72, -0.25], [0, 1.6, -0.35]], 0.06, 0.01, 4, 5), [0, 0, 0]), M.ghostDk, H);
  b.add(xf(ellip(0.14, 0.17, 0.1, 8, 6), [0, 1.56, 0.06]), M.black, H);
  b.pair(xf(ellip(0.03, 0.018, 0.015, 6, 4), [0.05, 1.6, 0.15], [0, 0, -0.25]), M.eyeCyan, H);
  for (let i = 0; i < 5; i++) b.add(xf(shard(0.035, 0.2 + (i === 2 ? 0.12 : 0), 4), [(i - 2) * 0.07, 1.74 - Math.abs(i - 2) * 0.03, 0.02], [-0.3, 0, (i - 2) * -0.3]), M.ice, H);
  // shoulders with ice shards
  b.pair(xf(ellip(0.14, 0.09, 0.14, 7, 5), [0.25, 1.32, 0]), M.ghostDk);
  for (let i = 0; i < 3; i++) b.pair(xf(shard(0.04, 0.25 - i * 0.05, 4), [0.27 + i * 0.03, 1.36, -0.05 + i * 0.06], [0, 0, -0.7 - i * 0.2]), M.ice);
  // reaching arms: wide sleeves + skeletal claws
  const sh: V3 = [0.26, 1.28, 0.02];
  const A = { bone: BONE.armL, pivot: sh };
  b.pair(xf(cyl(0.07, 0.15, 0.5, 8, true), [0.28, 1.25, 0.05], [1.25, 0, -0.15]), M.ghost, A);
  b.pair(xf(cyl(0.14, 0.13, 0.04, 8), [0.33, 1.13, 0.5], [1.25, 0, -0.15]), M.ghostDk, A);
  for (let i = -1; i <= 1; i++) b.pair(horn([[0.33 + i * 0.03, 1.12, 0.53], [0.34 + i * 0.05, 1.08, 0.66], [0.35 + i * 0.06, 0.98, 0.72]], 0.016, 0.004, 4, 4), M.bone, A);
  // frost lantern on a chain (left hand)
  b.add(horn([[0.36, 1.06, 0.6], [0.37, 0.86, 0.62], [0.36, 0.7, 0.6]], 0.008, 0.008, 4, 3), M.iron, A);
  b.add(xf(box(0.12, 0.16, 0.12, 0.02), [0.36, 0.6, 0.6]), M.iron, A);
  b.add(xf(ellip(0.07, 0.09, 0.07, 6, 5), [0.36, 0.6, 0.6]), { c: 0xbff4ff, r: 0.2, e: 5 }, A);
  return { geom: b.build(), height: 1.8, radius: 0.5, spec: spec({ mode: 'float', hip: [1.0, 0], shoulder: [1.28, 0.02], neck: [1.4, 0], leg: 0, knee: 0, arm: 0.18, bob: 0.12, lean: 0.18, sway: 0.08, twist: 0.12, nod: 0.08, look: 0.35, tail: 0.3, tailHz: 2.4, hover: 2.6, rim: 0x9fe7ff, ghost: true, headK: 1.2, atkHz: 1.0, atk: 1.4, rimK: 1.0 }) };
}

// ================================================================== SIEGE JUGGERNAUT (4.2 m quad construct)
function juggernaut(): ModelDef {
  const b = new ModelBuilder();
  const R0 = () => ({ bone: BONE.weapon, pivot: [0, 5.0, -0.2] as V3 }); // turret ballista (sways on the weapon bone)
  // four mechanical legs: FL+BR (bone 4), FR+BL (bone 5)
  const legs: [number, number, number][] = [[1, 1, BONE.legL], [-1, 1, BONE.legR], [1, -1, BONE.legR], [-1, -1, BONE.legL]];
  for (const [sx, sz, bone] of legs) {
    const hp: V3 = [sx * 1.05, 2.05, sz * 1.05];
    const L = { bone, pivot: hp };
    b.add(xf(box(0.5, 0.9, 0.55, 0.08), [hp[0] + sx * 0.12, hp[1] - 0.35, hp[2]], [0, 0, sx * -0.15]), M.iron, L);
    b.add(xf(cyl(0.2, 0.2, 0.62, 8), [hp[0], hp[1] - 0.15, hp[2]], [0, 0, P / 2]).translate(-sx * 0.31, 0, 0), M.bronze, L);
    b.add(xf(cyl(0.2, 0.26, 1.15, 8), [hp[0] + sx * 0.18, 0.25, hp[2]]), M.iron, L);
    b.add(xf(cyl(0.48, 0.42, 0.3, 10), [hp[0] + sx * 0.18, 0.0, hp[2]]), M.horn, L);
    for (let k = 0; k < 4; k++) b.add(xf(cone(0.08, 0.22, 4), [hp[0] + sx * 0.18 + Math.cos(k * 1.57) * 0.4, 0.05, hp[2] + Math.sin(k * 1.57) * 0.4], [0, 0, 0], [1, 1, 1]), M.steel, L);
    b.add(xf(ellip(0.3, 0.3, 0.3, 7, 5), [hp[0] + sx * 0.18, 1.3, hp[2]]), M.bronze, L);
  }
  // hull: timber core, iron carapace with ribs, layered side skirts
  b.add(xf(box(2.0, 1.1, 3.3, 0.15), [0, 2.45, 0]), M.wood, { grad: 0.4 });
  b.add(xf(ellip(1.3, 1.05, 1.95, 14, 8, 0, P / 2), [0, 2.85, -0.05]), M.iron);
  for (let i = 0; i < 5; i++) {
    const z = -1.5 + i * 0.72, k = Math.sqrt(Math.max(0, 1 - (z / 1.95) ** 2));
    b.add(xf(torus(1.0, 0.07, 4, 14, P), [0, 2.85, z], [0, 0, 0], [1.3 * k + 0.03, 1.05 * k + 0.03, 1]), M.bronze);
    for (let r = 0; r < 5; r++) { const a = 0.35 + r * 0.6; b.add(xf(ellip(0.045, 0.045, 0.045, 4, 3), [Math.cos(a) * (1.3 * k + 0.06), 2.85 + Math.sin(a) * (1.05 * k + 0.06), z]), M.steel); }
  }
  for (let i = 0; i < 6; i++) b.add(xf(cone(0.1, 0.45 - Math.abs(i - 2.5) * 0.05, 4), [0, 3.85 - Math.abs(i - 2.5) * 0.04, -1.45 + i * 0.58], [-0.2, 0, 0]), M.steel);
  for (let i = 0; i < 4; i++) b.pair(xf(box(0.1, 0.95, 0.95, 0.03), [1.12, 2.2, -1.25 + i * 0.83], [0, 0, 0.22]), i % 2 ? M.rust : M.iron);
  for (let i = 0; i < 4; i++) b.pair(xf(ellip(0.06, 0.06, 0.04, 5, 3), [1.04, 2.62, -1.25 + i * 0.83], [0, P / 2, 0]), M.steel);
  // furnace glow vents on flanks + smokestacks + rear grate
  for (let i = 0; i < 3; i++) b.pair(xf(box(0.05, 0.08, 0.5, 0.01), [1.25, 3.05 + i * 0.15, -0.9 + i * 0.05], [0, 0, -0.75]), M.lava);
  b.pair(xf(cyl(0.18, 0.14, 1.3, 8), [0.55, 3.3, -1.35], [-0.15, 0, 0]), M.iron);
  b.pair(xf(torus(0.15, 0.045, 4, 8), [0.55, 4.58, -1.55], [P / 2 - 0.15, 0, 0]), M.ember);
  b.add(xf(box(1.0, 0.5, 0.1, 0.02), [0, 2.6, -1.68]), M.lava);
  for (let i = 0; i < 5; i++) b.add(xf(box(0.05, 0.55, 0.12, 0.01), [-0.4 + i * 0.2, 2.6, -1.72]), M.iron);
  // armoured collar behind the head
  b.add(xf(extrude([[-1.15, -0.6], [1.15, -0.6], [1.0, 0.5], [0.4, 0.85], [-0.4, 0.85], [-1.0, 0.5]], 0.4, 0.08), [0, 2.85, 1.45], [-0.35, 0, 0]), M.iron);
  // armoured beast head on a short neck: horned skull, iron faceplate, glowing maw, tusks; the skull is the ram
  const HD = { bone: BONE.head, pivot: [0, 2.7, 1.7] as V3 };
  const JW = { bone: BONE.jaw, pivot: [0, 2.45, 2.2] as V3 };
  b.add(xf(cyl(0.62, 0.7, 1.0, 10), [0, 2.6, 1.55], [P / 2 - 0.2, 0, 0]), M.chitin, HD); // neck
  for (let i = 0; i < 3; i++) b.add(xf(torus(0.66 - i * 0.03, 0.06, 4, 12), [0, 2.62 + i * 0.03, 1.7 + i * 0.28], [-0.2, 0, 0]), M.bronze, HD);
  b.add(xf(ellip(0.82, 0.7, 1.0, 12, 8), [0, 2.75, 2.75]), M.ivory, HD); // skull dome
  b.add(xf(ellip(0.6, 0.45, 0.75, 10, 6), [0, 2.55, 3.45]), M.bone, HD); // snout
  b.add(xf(extrude([[-0.75, -0.2], [0.75, -0.2], [0.6, 0.55], [0.2, 0.8], [-0.2, 0.8], [-0.6, 0.55]], 0.25, 0.06), [0, 2.95, 3.5], [-0.75, 0, 0]), M.iron, HD); // faceplate
  for (let i = 0; i < 3; i++) b.add(xf(cone(0.1, 0.45 - i * 0.08, 5), [0, 3.45 - i * 0.05, 3.0 - i * 0.45], [-0.5, 0, 0]), M.steel, HD); // crest spikes
  b.pair(xf(ellip(0.13, 0.09, 0.08, 6, 4), [0.42, 2.98, 3.62], [0, 0.4, -0.3]), M.fire, HD); // eyes
  b.pair(xf(box(0.36, 0.08, 0.12, 0.02), [0.42, 3.1, 3.62], [0, 0.4, -0.35]), M.iron, HD); // brow
  b.pair(horn([[0.62, 3.1, 2.6], [1.25, 3.3, 2.35], [1.65, 3.05, 2.75], [1.55, 2.55, 3.2], [1.3, 2.5, 3.55]], 0.27, 0.05, 16, 8), M.horn, HD); // ram horns
  b.pair(torus(0.27, 0.035, 3, 10).rotateY(0.6).translate(1.0, 3.2, 2.45), M.gold, HD);
  b.add(xf(box(0.9, 0.3, 0.2, 0.06), [0, 2.4, 4.08], [0.1, 0, 0]), M.iron, HD); // ram plate
  for (let i = -1; i <= 1; i++) b.add(xf(cone(0.09, 0.3, 4), [i * 0.3, 2.42, 4.15], [P / 2, 0, 0]), M.steel, HD);
  b.add(xf(box(0.9, 0.2, 0.9, 0.05), [0, 2.3, 3.4]), { c: 0xff5010, r: 0.5, e: 3.0 }, HD); // furnace maw glow
  b.add(xf(box(1.0, 0.25, 1.15, 0.08), [0, 2.07, 3.35]), M.chitin, JW); // lower jaw
  for (let i = 0; i < 5; i++) b.pair(xf(cone(0.05, 0.2, 4), [0.12 + i * 0.09, 2.2, 3.85 - i * 0.18]), M.ivory, JW);
  b.pair(horn([[0.42, 2.1, 3.6], [0.65, 2.0, 4.2], [0.75, 2.35, 4.7], [0.62, 2.8, 4.85]], 0.14, 0.03, 10, 6), M.ivory, JW); // tusks
  // siege tower on the back: crenellated timber fort, iron-shod, with a mounted ballista and skull trophies
  b.add(xf(box(1.8, 1.0, 1.9, 0.06), [0, 4.2, -0.45]), M.woodLt, { grad: 0.35 });
  b.add(xf(box(1.95, 0.14, 2.05, 0.04), [0, 4.72, -0.45]), M.iron);
  for (let i = 0; i < 4; i++) for (const [x, z] of [[-0.82 + i * 0.55, 0.5], [-0.82 + i * 0.55, -1.4], [0.85, -0.85 + i * 0.47], [-0.85, -0.85 + i * 0.47]] as [number, number][]) {
    if (i === 3 && Math.abs(z) > 1) continue;
    b.add(xf(box(0.3, 0.32, 0.3, 0.03), [x, 4.95, z]), i % 2 ? M.wood : M.woodLt);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(xf(box(0.08, 1.2, 0.08, 0.02), [sx * 0.92, 4.2, -0.45 + sz * 0.97]), M.iron);
  b.add(xf(box(0.14, 0.14, 1.4, 0.03), [0, 5.0, 0.3]), M.wood, R0());
  b.add(xf(box(1.5, 0.08, 0.1, 0.02), [0, 5.05, 0.75], [0, 0, 0]), M.woodLt, R0());
  b.add(xf(cone(0.06, 0.4, 4), [0, 5.05, 1.0], [P / 2, 0, 0]), M.steel, R0());
  b.pair(horn([[0.72, 5.05, 0.75], [0.5, 5.05, 0.25], [0.0, 5.05, 0.0]], 0.012, 0.012, 3, 3), M.bone, R0());
  for (let i = 0; i < 3; i++) b.add(xf(ellip(0.13, 0.15, 0.13, 6, 4), [-0.5 + i * 0.5, 3.95, 0.52]), M.bone);
  for (const sx of [-1, 1]) b.add(horn([[sx * 1.15, 3.7, 1.0], [sx * 1.25, 3.2, 0.2], [sx * 1.18, 3.7, -0.6]], 0.035, 0.035, 10, 4), M.iron); // hanging chains
  // shoulder plates over the front legs
  b.pair(xf(ellip(0.75, 0.55, 0.85, 10, 5, 0, P / 2), [1.1, 2.75, 1.05], [0, 0, -0.55]), M.iron);
  b.pair(xf(torus(0.72, 0.05, 4, 14), [1.1, 2.75, 1.05], [P / 2, 0, -0.55], [1, 1.15, 1]), M.bronze);
  for (let i = 0; i < 3; i++) b.pair(xf(cone(0.09, 0.5, 5), [1.35 + i * 0.05, 3.05 - i * 0.12, 0.7 + i * 0.35], [0, 0, -0.9]), M.steel);
  // war banner at the back
  b.add(xf(cyl(0.04, 0.04, 2.0, 5), [-0.7, 3.5, -1.6]), M.wood);
  b.add(xf(box(0.9, 0.06, 0.06, 0.02), [-0.7, 5.35, -1.6]), M.wood);
  b.add(xf(cloth(0.85, 1.4, 0.06, 3, 4, 0.3, 61), [-0.7, 5.33, -1.62], [0, P, 0]), M.red, { bone: BONE.tail, pivot: [-0.7, 5.33, -1.62] });
  b.add(xf(ellip(0.15, 0.17, 0.05, 6, 5), [-0.7, 4.9, -1.66]), M.gold);
  return { geom: b.build(), height: 4.2, radius: 2.0, spec: spec({ weather: true, dim: true, mode: 'quad', hip: [2.05, 0], shoulder: [5.0, -0.2], neck: [2.7, 1.7], leg: 0.3, knee: 0, arm: 0, nod: 0.06, look: 0.18, jaw: 0.3, headK: 1.1, atk: 0.15, bob: 0.08, lean: 0, sway: 0.04, twist: 0.03, weapon: 0.12, weaponHz: 1.4, tail: 0.2, rim: 0xffb24a, atkHz: 0.55, rimK: 0.6, tone: 1.32 }) };
}

const BUILDERS = [goblin, orc, skeleton, imp, ogre, burrower, shaman, boss, wraith, juggernaut];
const cache: (ModelDef | undefined)[] = [];

export function getModel(type: number): ModelDef {
  const job = modelJob(type); let r = job.next(); while (!r.done) r = job.next();
  return r.value;
}
/** the same in steps of a few milliseconds */
export function* modelJob(type: number): Generator<undefined, ModelDef, undefined> {
  if (cache[type]) return cache[type]!;
  const made = BUILDERS[type](), m = 'next' in made ? yield* made : made;
  if (cache[type]) return cache[type]!; // somebody needed it meanwhile
  const def = ENEMY_TYPES[type];
  if (def) { m.height = def.height; m.radius = def.radius; }
  m.spec.boost = RENDER_SCALE[type] ?? 1;
  return (cache[type] = m);
}
export const MODEL_COUNT = BUILDERS.length;
