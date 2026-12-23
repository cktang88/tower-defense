// Per-type animation + look parameters baked into each type's TSL material as constants.
export type AnimMode = 'walk' | 'fly' | 'worm' | 'float' | 'quad';

export interface AnimSpec {
  mode: AnimMode;
  /** hip pivot (y, z) for body lean and shin parenting */
  hip: [number, number];
  /** shoulder pivot (y, z) for weapon parenting */
  shoulder: [number, number];
  /** neck pivot (y, z) for jaw parenting */
  neck: [number, number];
  leg: number; // thigh swing amplitude (rad)
  knee: number; // shin bend amplitude (rad)
  arm: number; // arm swing (rad)
  bob: number; // body bob (m)
  lean: number; // constant forward lean (rad)
  sway: number; // side-to-side roll (rad)
  twist: number; // shoulder twist per step (rad)
  nod: number; // head nod (rad)
  look: number; // idle head turn (rad)
  weapon: number; // weapon extra swing (rad)
  weaponHz: number;
  wing: number; // wing flap amplitude (rad)
  wingHz: number;
  tail: number; // tail/cloth sway (rad)
  tailHz: number;
  jaw: number; // jaw open (rad)
  /** quantise animation to N steps per radian of phase (skeleton jerkiness), 0 = smooth */
  jerky: number;
  /** extra render height above eY (flyers) */
  hover: number;
  /** faction rim colour and strength */
  rim: number;
  rimK: number;
  /** crowd meshes: albedo scale that brings a dark-painted type to 3:1 on the roads (close-ups keep their painted maps) */
  tone?: number;
  ghost?: boolean; // translucent body
  /** the gear kit that wears its cloth in wine red */
  scarf?: number;
  /** dirt, mud and damp skin near the lens (material.ts, weather) */
  weather?: boolean;
  /** shares of its gear kits, as rising limits up to 1; without it four kits in equal parts */
  kits?: number[];
  /** dark and heavy: next to no edge light and no lift, or its iron turns pale at game zoom */
  dim?: boolean;
  /** its individuals are born in different skins (material.ts, goblinSkin) */
  skins?: boolean;
  /** readability exaggeration: head (+jaw) scaled about the neck, weapon scaled about its grip */
  headK: number;
  weaponK: number;
  /** render-only scale boost for small units (hit logic untouched) */
  boost: number;
  /** attack cycle rate (Hz) when attacking the gate; overhead chop amplitude (rad) */
  atkHz: number;
  atk: number;
  /** variant-1 parts get emissive lava cracks (act-3 boss) */
  cracks?: boolean;
  /** keep the faction rim warm in every biome (ignore the inferno cool shift) */
  warmRim?: boolean;
  /** weapon thickening: inflate weapon-bone vertices along their normals (m, before instance scale) */
  weaponFat?: number;
}

export const DEFAULT_SPEC: AnimSpec = {
  mode: 'walk', hip: [0.5, 0], shoulder: [1, 0], neck: [1.2, 0],
  leg: 0.55, knee: 0.7, arm: 0.45, bob: 0.03, lean: 0.08, sway: 0.04, twist: 0.08, nod: 0.06, look: 0.25,
  weapon: 0.1, weaponHz: 1.3, wing: 0, wingHz: 0, tail: 0.15, tailHz: 1.7, jaw: 0, jerky: 0, hover: 0,
  rim: 0xc8ff6a, rimK: 0.7,
  headK: 1, weaponK: 1, boost: 1, atkHz: 0.9, atk: 2.3,
};

export function spec(o: Partial<AnimSpec>): AnimSpec {
  return { ...DEFAULT_SPEC, ...o };
}
