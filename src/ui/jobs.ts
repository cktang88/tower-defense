// What a weapon or an element is for, at a glance: one tough enemy, many, or holding them. Always icon and word.
// The word names the job only; which runes suit it is for the player to find out.
import type { DeliveryId, ElementId } from '../sim/components';

export type JobMark = 'one' | 'many' | 'hold';
export const JOB_WORD: Record<JobMark, string> = { one: 'One tough enemy', many: 'Many enemies', hold: 'Holds enemies' };
const SHORT: Record<JobMark, string> = { one: 'One enemy', many: 'Many', hold: 'Holds' };
const WEAPON: Record<DeliveryId, JobMark | null> = { bolt: 'many', cannon: 'many', beam: 'one', arc: 'many', nova: 'many', mine: 'many', summon: 'many', meteor: 'many', harpoon: 'one', boulder: 'many', spring: 'many', wrecker: 'many', prism: null };
const ELEMENT: Partial<Record<ElementId, JobMark>> = { fire: 'hold', frost: 'hold', gravity: 'hold' };

export const jobOf = (cat: string, id: string): JobMark | null => (cat === 'delivery' ? WEAPON[id as DeliveryId] ?? null : cat === 'element' ? ELEMENT[id as ElementId] ?? null : null);
/** weapons made for one tough enemy */
export const FOR_ONE = (Object.keys(WEAPON) as DeliveryId[]).filter((d) => WEAPON[d] === 'one');
/** small, for the tiles in the Forge */
export const jobBadge = (cat: string, id: string) => { const j = jobOf(cat, id); return j ? `<span class="air job ${j}" title="${JOB_WORD[j]}"><i class="gi gi-j-${j}"></i>${SHORT[j]}</span>` : ''; };
/** full words, for reward cards */
export const jobTag = (cat: string, id: string) => { const j = jobOf(cat, id); return j ? `<div class="air air-tag job ${j}"><i class="gi gi-j-${j}"></i>${JOB_WORD[j]}</div>` : ''; };
