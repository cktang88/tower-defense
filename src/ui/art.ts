// Baked pictures and coloured fields shared by the interface (styles in hud.css; bakes in tools/ui/towers.mts and foes.mts).
import { ASSET_ROOT } from './assets';
import type { EnemyKind } from '../sim/enemies';
import type { ElementId, ModId, TriggerWhat } from '../sim/components';

/** the game's own model of a weapon in an element; a gatling's long shapes have pictures of their own */
export const towerPic = (r: { delivery: string; element: string; mods?: readonly string[] }): string => {
  const m = r.mods ?? [], long = r.delivery !== 'bolt' ? '' : m.includes('spinup') ? '-spin' : m.includes('longshot') || m.includes('rail') ? '-long' : '';
  return `<i class="tw d-${r.delivery}${long} te-${r.element}" style="--big:url(${ASSET_ROOT}assets/ui/towers/${r.delivery}${long}-${r.element}.webp)"></i>`; // --big: 256 px, loaded only where a rule asks for it
};
/** a foe's face on a coloured disc */
export const foePic = (k: EnemyKind): string => `<i class="fp k-${k}"></i>`;

/** modifiers grouped by the job they do: the forge sorts by it, and the field behind the icon shows it */
export const JOBS = [['reach', 'Hit more enemies'], ['path', 'Bend the shot'], ['area', 'Blast and ground'], ['power', 'Hit harder, faster']] as const;
export type Job = (typeof JOBS)[number][0];
export const MOD_JOB: Record<ModId, Job> = {
  split: 'reach', multishot: 'reach', pierce: 'reach', bounce: 'reach', chain: 'reach', duplicate: 'reach',
  return: 'path', orbit: 'path', accelerate: 'path', homing: 'path', longshot: 'path', rail: 'path',
  explosive: 'area', growing: 'area', giant: 'area', lingering: 'area', shatter: 'area', vortex: 'area', resonator: 'area',
  overcharge: 'power', rapid: 'power', spinup: 'power', serrated: 'power', hex: 'power', catalyst: 'power',
};
const SPELL_FIELD: Record<TriggerWhat, ElementId> = { recast: 'frost', nova: 'fire', singularity: 'gravity', meteor: 'fire', chain: 'lightning', shards: 'frost' };
const PRE: Record<string, string> = { element: 'e', mod: 'm', when: 'w', what: 'x' };
/** a part as a tile: its picture or icon on the field that says what kind of thing it is */
export function partTile(cat: string, id: string, element: ElementId = 'fire'): string {
  const field = cat === 'delivery' ? element : cat === 'element' ? id : cat === 'mod' ? `job-${MOD_JOB[id as ModId]}` : cat === 'what' ? SPELL_FIELD[id as TriggerWhat] : id === 'none' ? 'stone' : 'when';
  return `<span class="art f-${field}">${cat === 'delivery' ? towerPic({ delivery: id, element }) : `<i class="gi gi-${PRE[cat]}-${id}"></i>`}</span>`;
}
