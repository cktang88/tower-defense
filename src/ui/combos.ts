// What the interface says about combinations: the message when one is found, the line in the report, and the entries for
// the guide. The words are in game/combos.ts, the counting in sim/ledger.ts.
import { COMBO_IDS, type ComboId, type ComboCount } from '../sim/combos';
import type { WaveRecord } from '../sim/ledger';
import { COMBO_TEXT, EVO_TEXT, comboFound, type Half } from '../game/combos';
import { EVOLUTIONS, partInfo, type Meta } from '../game/run';
import type { Recipe } from '../sim/components';
import { towerPic } from './art';

const icon = (n: string) => `<i class="gi gi-${n}"></i>`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const half = (h: Half) => { const [ico, field] = h.includes('/') ? h.split('/') : [`e-${h}`, h]; return `<span class="art f-${field}">${icon(ico)}</span>`; };
/** the two halves side by side: what sets up, and what strikes */
export const pairPic = (id: ComboId): string => `<span class="pair">${COMBO_TEXT[id].halves.map(half).join('')}</span>`;

/** the same as one picture for a list */
const tile = (id: ComboId): string => { const [a, b] = COMBO_TEXT[id].halves.map((h) => (h.includes('/') ? h.split('/') : [`e-${h}`, h])); return `<span class="art two f-${a[1]}">${icon(a[0])}${icon(b[0])}</span>`; };

/** the way into the guide at the end of a message. The message itself lets a click through: it comes up by itself, often over a tower about to be clicked */
export const askHTML = (page: string): string => `<button class="ask" data-act="book" data-arg="${page}" aria-label="Open its page in the Field Guide">${icon('codex')}</button>`;
export const foundHTML = (id: ComboId): string => `<div class="say found">${pairPic(id)}<span><b>${esc(COMBO_TEXT[id].name)}</b> ${esc(COMBO_TEXT[id].brief)}</span>${askHTML(pageOf(id))}</div>`;

/** in the report: what towers did together, new ones first, then the most damage */
export function togetherHTML(rec: Pick<WaveRecord, 'combos' | 'fresh'> | undefined, num: (n: number) => string, found: readonly string[]): string {
  const fresh = rec?.fresh ?? [], rows = (rec?.combos ?? []).filter((c) => found.includes(c[0]));
  if (!rows.length) return '';
  const best = [...rows].sort((a, b) => Number(fresh.includes(b[0])) - Number(fresh.includes(a[0])) || b[2] - a[2]).slice(0, 3);
  const did = (c: ComboCount) => (c[2] >= 1 ? `${num(c[2])} damage` : `${c[1] < 10 ? c[1] : num(c[1])} ${c[1] === 1 ? 'time' : 'times'}`);
  return `<div class="ts-both"><small>Together</small>${best.map((c) => `<span title="${esc(COMBO_TEXT[c[0]].says)}">${pairPic(c[0])}<span><b>${esc(COMBO_TEXT[c[0]].name)}</b>${fresh.includes(c[0]) ? ' <em>New</em>' : ''}: ${did(c)}</span></span>`).join('')}</div>`;
}

// ------------------------------------------------------------------------------------------------ the guide's "Combinations"
export interface Combo { id: string; name: string; group: string; pic: string; /** the picture at the top of its page, in the words of ui/book.ts */ scene: string; found: (m: Meta) => boolean; says: string; facts?: [string, string, string][]; see?: string[]; more?: string; words?: string; riddle: string }
const partsOf = (r: Recipe): string => [`delivery:${r.delivery}`, `element:${r.element}`, ...(r.element2 ? [`element:${r.element2}`] : []), ...r.mods.map((m) => `mod:${m}`), ...(r.when === 'none' ? [] : [`when:${r.when}`, `what:${r.what}`])].map((k) => partInfo(k)!.name).join(' + ');
/** the kinds of combination: sections of the guide, each with its own count */
export const KINDS = ['Held, then struck', 'Thrown into the air', 'On the ground', 'Weakened first', 'Towers helping towers', 'Evolutions'] as const;
const KIND: Record<ComboId, (typeof KINDS)[number]> = {
  shatter: KINDS[0], anvil: KINDS[0], packed: KINDS[0], bait: KINDS[0], midair: KINDS[1], gauss: KINDS[1], grounding: KINDS[1], steam: KINDS[2], flashfire: KINDS[2], livewire: KINDS[2], blackice: KINDS[2],
  marked: KINDS[3], ailing: KINDS[3], cashin: KINDS[3], glass: KINDS[4], tune: KINDS[4], jolt: KINDS[4],
};
/** the ones the game already explains by a keyword keep that address */
const KEYWORD = new Set<ComboId>(['steam', 'flashfire', 'shatter', 'livewire', 'grounding', 'gauss', 'jolt']);
export const pageOf = (id: ComboId): string => (KEYWORD.has(id) ? id : `combo:${id}`);
export function combos(): Combo[] {
  const found = (id: string) => (m: Meta) => comboFound(m).includes(id), art = (h: Half) => `i:${h.includes('/') ? h.split('/')[0] : `e-${h}`}`;
  return [
    ...COMBO_IDS.map((id): Combo => { const t = COMBO_TEXT[id]; return { id: pageOf(id), name: t.name, group: KIND[id], pic: tile(id), scene: `${art(t.halves[0])} + ${art(t.halves[1])} = f:goblin`, found: found(id), says: t.says, facts: t.facts, see: t.see?.map((s) => pageOf(s as ComboId)), words: t.words, riddle: t.riddle }; }),
    ...EVOLUTIONS.map((e): Combo => { const t = EVO_TEXT[e.id]; return { id: `evo:${e.id}`, name: e.name, group: 'Evolutions', pic: `<span class="art f-${t.ex.element}">${towerPic(t.ex)}</span>`, scene: '', found: found(`evo:${e.id}`), says: e.blurb, facts: [['evolution', '+25%', 'damage while the runes stay together']], more: `One way to build it: ${partsOf(t.ex)}.`, riddle: t.riddle }; }),
  ];
}
