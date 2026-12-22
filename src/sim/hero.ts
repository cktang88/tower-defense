// The Foundry Golem: the player's hands on the battlefield. Towers cannot move; he goes where the line breaks.
//  - He is a wall that walks. Standing on a road he stops what comes up to him: anything big, and a dozen of the rest.
//  - He guards the spot he was sent to. When an enemy gets past everything he goes and stands in its way, then walks back.
//  - Slam (R) throws everything around him back up the road, or off it where there is a drop.
//  - Hold the Line (H) closes the whole road for a few seconds.
//  - His fists take the element of the tower nearest to him, so where he stands is part of the build.
// No levels: he toughens with the waves by himself.
import { FORTRESS } from './map';
import type { ElementId } from './components';

/** what he did in one wave (or, summed, in the run) */
export interface GolemDeeds {
  held: number; // enemies he stopped or threw, each counted once
  thrown: number; // by Slam
  fell: number; // thrown off a ledge
  /** lives of the enemies that died with less road left than he had cost them: without him they were through the gate; and of those he struck down on the last stretch */
  saved: number;
  kills: number;
}
export const noDeeds = (): GolemDeeds => ({ held: 0, thrown: 0, fell: 0, saved: 0, kills: 0 });

export interface Hero {
  x: number; y: number; z: number;
  tx: number; tz: number; // where he is walking to
  route: number[]; // the way there: [x, z, x, z...], empty when he stands
  px: number; pz: number; py?: number; // his post: where he was last sent (the gate until then); py: the height of it, where roads run above each other
  chase: number; // serial of the enemy he left his post for, 0 when none
  think: number; // seconds until he looks around again
  yaw: number;
  hp: number; maxHp: number;
  slamCd: number; slamAnim: number; // 0..1 swing
  respawn: number; // >0 while reforming
  walking: boolean;
  engaged: number; // enemies fighting him last tick
  cdShatter: number; // Slam cooldown
  cdHold: number; // Hold the Line cooldown
  hold: number; // seconds of Hold the Line left
  wallYaw: number; // the way its wall faces: down the road
  element: ElementId; // his fists: the nearest tower's, or arcane
  round: GolemDeeds; // this wave (kept until the next one starts)
  run: GolemDeeds; // the whole run
}
export const SHATTER_CD = 16, HOLD_CD = 24, HOLD_TIME = 6;
/** Hold the Line closes the road this far to either side of him */
export const HOLD_RADIUS = 5.5;
export const HERO_SPEED = 8.5;
/** small enemies that stop for him at once; the rest squeeze past */
export const GRIP = 8;
/** how far his arms block a road (big enemies stop for him anywhere on it) */
export const ARMS = 3.4;
export const PUNCH = 4.5;
/** how far Slam reaches */
export const SLAM_REACH = 12;
/** he takes the element of the nearest tower within this distance */
export const KIN = 16;

export const HERO_SPAWN = { x: FORTRESS.x, z: FORTRESS.z + FORTRESS.r + 6 };
export const heroDamage = (wave: number) => 26 * Math.pow(1.12, Math.max(0, wave - 1));
export const heroMaxHp = (wave: number) => Math.round(420 * Math.pow(1.09, Math.max(0, wave - 1)));

export function newHero(): Hero {
  const { x, z } = HERO_SPAWN;
  return {
    x, y: 0, z, tx: x, tz: z, route: [], px: x, pz: z, chase: 0, think: 0, yaw: Math.PI,
    hp: heroMaxHp(1), maxHp: heroMaxHp(1), slamCd: 0, slamAnim: 0, respawn: 0, walking: false, engaged: 0, cdShatter: 0, cdHold: 0, hold: 0, wallYaw: 0,
    element: 'arcane', round: noDeeds(), run: noDeeds(),
  };
}

/** one line for the round summary; '' when he did nothing worth telling */
export function golemLine(d: GolemDeeds): string {
  if (!d.held) return '';
  const n = (v: number, one: string, many: string) => `${v.toLocaleString('en')} ${v === 1 ? one : many}`;
  return `The Golem held ${n(d.held, 'enemy', 'enemies')}${d.fell ? `, threw ${d.fell.toLocaleString('en')} into the chasm` : ''}${d.saved ? ` and saved ${n(d.saved, 'life', 'lives')}` : ''}.`;
}
