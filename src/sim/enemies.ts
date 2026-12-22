// The horde. Index order is the `type` value stored in World.eType and the order the
// renderer builds instanced meshes in, so keep ENEMY_TYPES append-only.
import type { ElementId } from './components';

export type EnemyKind = 'goblin' | 'orc' | 'skeleton' | 'imp' | 'ogre' | 'burrower' | 'shaman' | 'boss' | 'wraith' | 'juggernaut';

export interface EnemyDef {
  kind: EnemyKind;
  name: string;
  hp: number;
  speed: number; // m/s
  armor: number; // share of each tower hit it stops, 0..1; the same all run long. Lightning, burns, poison and bleeding pass it
  mass: number; // knockback divisor; >= 6 cannot be lifted by gravity
  radius: number; // collision / hit radius in metres
  height: number; // model height (m), used for hit point, health bars and VFX anchors
  flying?: boolean;
  alt?: number; // flight altitude above eY (eY stays at ground level for flyers)
  burrows?: boolean;
  /** no fear, hardly any blood to poison, no use for gold: resists venom, immune to panic and coins */
  undead?: boolean;
  gold: number;
  lives: number; // fortress damage on arrival
  resist: Partial<Record<ElementId, number>>; // 0.5 = takes 50% less
  blurb: string;
}

export const ENEMY_TYPES: EnemyDef[] = [
  { kind: 'goblin',     name: 'Gutter Goblin',     hp: 30,    speed: 4.6, armor: 0,  mass: 1,   radius: 0.45, height: 1.1, gold: 1,   lives: 1,  resist: {},                                blurb: 'Small and fast. They come by the thousand.' },
  { kind: 'orc',        name: 'Tusk Brute',        hp: 140,   speed: 3.0, armor: 0.35,  mass: 3,   radius: 0.7,  height: 1.9, gold: 3,   lives: 2,  resist: { fire: 0.2 },                      blurb: 'Its armour stops a third of every hit from a tower.' },
  { kind: 'skeleton',   name: 'Bone Legionary',    hp: 80,    speed: 3.4, armor: 0.2,  mass: 1.5, radius: 0.5,  height: 1.75, undead: true, gold: 2,  lives: 1,  resist: { frost: 0.6, poison: 0.8 },        blurb: 'Undead: poison hardly hurts it, and frost hurts it less.' },
  { kind: 'imp',        name: 'Cinder Imp',        hp: 45,    speed: 5.2, armor: 0,  mass: 0.8, radius: 0.45, height: 1.0, gold: 2,   lives: 1,  resist: { fire: 0.7 }, flying: true, alt: 3.2,        blurb: 'Flies straight at the gate. The Golem and militia cannot reach it.' },
  { kind: 'ogre',       name: 'Mountain Ogre',     hp: 1300,  speed: 2.1, armor: 0.5, mass: 8,   radius: 1.4,  height: 3.8, gold: 20,  lives: 4,  resist: { gravity: 0.4 },                   blurb: 'Too heavy to throw, and its hide stops half of every hit. The Golem or a barricade can hold it.' },
  { kind: 'burrower',   name: 'Delve Maw',         hp: 260,   speed: 3.2, armor: 0.3,  mass: 4,   radius: 0.9,  height: 1.4, gold: 6,   lives: 2,  resist: { lightning: 0.4 }, burrows: true,  blurb: 'Digs under the road. No tower can hit it until it comes up.' },
  { kind: 'shaman',     name: 'Hex Shaman',        hp: 180,   speed: 2.6, armor: 0.1,  mass: 1.5, radius: 0.55, height: 1.6, gold: 8,   lives: 2,  resist: { arcane: 0.4 },                    blurb: 'Gives every enemy near it a shield, again and again. Kill it first.' },
  { kind: 'boss',       name: 'Abyssal Warlord',   hp: 30000, speed: 1.8, armor: 0.6, mass: 50,  radius: 2.6,  height: 7.5, gold: 400, lives: 30, resist: { gravity: 0.6, poison: 0.3 },      blurb: 'Ends an act. He calls goblins as he walks.' },
  { kind: 'wraith',     name: 'Rime Wraith',       hp: 120,   speed: 4.0, armor: 0,  mass: 0.6, radius: 0.5,  height: 1.8, undead: true, gold: 4,   lives: 2,  resist: { frost: 0.8, poison: 0.8, lightning: 0.3 }, flying: true, alt: 2.6, blurb: 'A flying ghost: 30% of all hits pass through it.' },
  { kind: 'juggernaut', name: 'Siege Juggernaut',  hp: 4300,  speed: 1.8, armor: 0.7, mass: 20,  radius: 2.0,  height: 4.2, gold: 60,  lives: 6, resist: { fire: 0.3, frost: 0.3 },          blurb: 'A walking battering ram. Its armour stops 70% of every hit; lightning and burning go straight through.' },
];

/** armour a champion wears on top of its kind's (only a kind that wears any) */
export const CHAMPION_ARMOR = 0.1;
/** share of a tower hit that armour stops on this kind */
export const armorShare = (d: EnemyDef, champion: boolean) => (d.armor > 0 && champion ? Math.min(0.8, d.armor + CHAMPION_ARMOR) : d.armor);

/**
 * Seconds a corpse stays in its slot after death (World.eDying), so the renderer can play the death
 * clip. Render-only in effect: the kill, gold and wave clear (aliveCount) all happen at the moment of
 * death; the slot is freed at once and nothing in the sim reads eDying except to count it down.
 * Light units ~0.9 s; heavies get a longer, weightier topple. Keyed by kind.
 */
export const DEATH_WINDOW: Record<EnemyKind, number> = {
  goblin: 0.9, orc: 0.9, skeleton: 0.9, imp: 0.9, burrower: 0.9, shaman: 0.9, wraith: 0.9,
  ogre: 1.6, juggernaut: 1.8, boss: 2.0,
};

export const ENEMY_INDEX: Record<EnemyKind, number> = Object.fromEntries(ENEMY_TYPES.map((d, i) => [d.kind, i])) as Record<EnemyKind, number>;

// Diablo-style elite affixes (bit flags in World.eAffix)
export const AFFIX = {
  champion: 1, // 3x hp, bigger, glowing
  shielded: 2, // regenerating ward
  vampiric: 4, // heals from nearby deaths
  splitter: 8, // splits into 4 goblins on death
  hasted: 16, // +60% speed
  frozenSoul: 32, // slows and freezes work a fifth as well
  teleporter: 64, // blinks forward every 5s
  molten: 128, // leaves fire trail, explodes on death (hurts nothing of yours, but it looks scary)
} as const;
export const AFFIX_NAMES: Record<number, string> = {
  1: 'Champion', 2: 'Shielded', 4: 'Vampiric', 8: 'Splitter', 16: 'Hasted', 32: 'Frozen Soul', 64: 'Teleporter', 128: 'Molten',
};
