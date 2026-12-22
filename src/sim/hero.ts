// The Foundry Golem: a commandable hero (Kingdom Rush style). Walks to a rally point, slams the
// horde with a knock-up shockwave, soaks hits from crowds, levels up, and reforms at the fortress.
import { FORTRESS } from './map';

export interface Hero {
  x: number; y: number; z: number;
  tx: number; tz: number; // rally point
  yaw: number;
  hp: number; maxHp: number;
  level: number; xp: number; kills: number;
  slamCd: number; slamAnim: number; // 0..1 swing
  respawn: number; // >0 while reforming
  walking: boolean;
  engaged: number; // enemies in melee last tick
  cdShatter: number; // Earthshatter cooldown
  cdHold: number; // Hold the Line cooldown
  hold: number; // seconds of Hold the Line left (taunt + damage reduction)
}
export const SHATTER_CD = 22, HOLD_CD = 30, HOLD_TIME = 6, HOLD_RADIUS = 12;

export const HERO_SPAWN = { x: FORTRESS.x, z: FORTRESS.z + FORTRESS.r + 6 };
export const heroXpNeeded = (lvl: number) => Math.round(400 * Math.pow(1.6, lvl - 1));
export const heroDamage = (lvl: number) => 70 * Math.pow(1.32, lvl - 1);
export const heroRadius = (lvl: number) => 4.2 + lvl * 0.25;
/** how far Earthshatter reaches */
export const shatterRadius = (lvl: number) => 10 + lvl * 0.4;
export const heroMaxHp = (lvl: number) => 900 * Math.pow(1.25, lvl - 1);

export function newHero(): Hero {
  return {
    x: HERO_SPAWN.x, y: 0, z: HERO_SPAWN.z, tx: HERO_SPAWN.x, tz: HERO_SPAWN.z, yaw: Math.PI,
    hp: heroMaxHp(1), maxHp: heroMaxHp(1), level: 1, xp: 0, kills: 0, slamCd: 0, slamAnim: 0, respawn: 0, walking: false, engaged: 0, cdShatter: 0, cdHold: 0, hold: 0,
  };
}
