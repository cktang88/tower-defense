// What the ledger (src/sim/ledger.ts) means for the player: rankings, groups by blueprint, and one plain sentence
// of advice per tower. Pure: the round summary, the tower panel, the end screens and the heatmap all read from here.
import { COL, GEAR, dealtBy, type RowInfo, type WaveRecord } from '../sim/ledger';
import { ALL_ELEMENTS, MODS, type ElementId, type Recipe } from '../sim/components';
import { ENEMY_TYPES } from '../sim/enemies';
import { ELEMENT_WORD, TRAITS } from '../sim/surface';
import { towerName } from './circuit-text';
import type { Game } from './game';

export interface TowerRow {
  /** tower id, ledger row, and the tower as it is now (or as it was when it was sold) */
  id: number; row: number; info: RowInfo; name: string; parts: string;
  dealt: number; help: number; kills: number; elite: number; boss: number; el: number[];
  /** 0..1 of all damage, also what spells and the golem did */
  share: number;
  /** gold really paid for it, never list prices */
  spent: number; perGold: number;
  /** 0..1 of the time there were enemies: waiting for one to come in range; overheated, silenced or wrecked */
  idle: number; down: number; live: number;
  /** 0..1 of the damage it aimed that resistance or gear ate, and whose */
  resisted: number; foe: number;
  slowed: number; frozen: number; shoved: number; lured: number; marked: number;
  /** place among the standing towers by damage, 1 = best */
  rank: number;
  /** the same tower one wave earlier; undefined when it is new */
  was?: { dealt: number; perGold: number };
}
export interface Report { wave: number; rows: TowerRow[]; total: number; /** golem, militia, spells, relics; and towers that are gone */ other: number; gone: number }
export interface Group { key: string; name: string; parts: string; recipe: Recipe; rows: TowerRow[]; dealt: number; help: number; share: number; perGold: number; average: number; /** blueprint slot it comes from, -1 when none looks like this any more */ slot: number }

const partsOf = (r: Recipe) => {
  const n = new Map<string, number>();
  for (const m of r.mods) n.set(MODS[m].name, (n.get(MODS[m].name) ?? 0) + 1);
  return [...n].map(([k, v]) => (v > 1 ? `${k} ×${v}` : k)).join(', ');
};
/** towers with the same parts are the same kind, whatever order the parts went in */
export const recipeKey = (r: Recipe) => [r.delivery, r.element, r.element2 ?? '', [...r.mods].sort().join('+'), r.when, r.when === 'none' ? '' : r.what].join('/');

const per = (a: number, b: number) => (b > 0 ? a / b : 0);

/** one wave (or a whole run) as a ranking of the towers that stand now */
export function reportOf(info: readonly (RowInfo | null)[], rec: WaveRecord, before?: WaveRecord): Report {
  const rows: TowerRow[] = [];
  let total = 0, gone = 0;
  rec.rows.forEach((a) => { total += dealtBy(a); });
  rec.rows.forEach((a, r) => {
    const q = info[r];
    if (!a || !q) return;
    const dealt = dealtBy(a);
    if (q.gone) { gone += dealt; return; }
    const spent = rec.spent[r] ?? q.spent, live = a[COL.live], old = before?.rows[r];
    rows.push({
      id: q.id, row: r, info: q, name: q.evolution ?? towerName(q), parts: partsOf(q.recipe), dealt, help: a[COL.help], kills: a[COL.kills], elite: a[COL.elite], boss: a[COL.boss], el: a.slice(0, 7),
      share: per(dealt, total), spent, perGold: per(dealt, spent),
      idle: live > 0 ? Math.max(0, 1 - (a[COL.busy] + a[COL.down]) / live) : 0, down: per(a[COL.down], live), live, resisted: per(a[COL.lost], a[COL.aimed]), foe: rec.foe[r] ?? 0,
      slowed: a[COL.slowed], frozen: a[COL.frozen], shoved: a[COL.shoved], lured: a[COL.lured], marked: a[COL.marked], rank: 0,
      was: old && old[COL.live] > 0 ? { dealt: dealtBy(old), perGold: per(dealtBy(old), before!.spent[r] ?? q.spent) } : undefined,
    });
  });
  rows.sort((a, b) => b.dealt - a.dealt || b.help - a.help || a.id - b.id).forEach((t, k) => { t.rank = k + 1; });
  return { wave: rec.wave, rows, total, other: dealtBy(rec.rows[0]), gone };
}

export function groupsOf(rep: Report, blueprints: readonly Recipe[] = []): Group[] {
  const by = new Map<string, TowerRow[]>();
  for (const t of rep.rows) { const k = recipeKey(t.info.recipe); const g = by.get(k); if (g) g.push(t); else by.set(k, [t]); }
  const slots = blueprints.map(recipeKey);
  return [...by].map(([key, rows]) => {
    const dealt = rows.reduce((s, t) => s + t.dealt, 0), spent = rows.reduce((s, t) => s + t.spent, 0);
    return { key, name: rows[0].name, parts: rows[0].parts, recipe: rows[0].info.recipe, rows, dealt, help: rows.reduce((s, t) => s + t.help, 0), share: per(dealt, rep.total), perGold: per(dealt, spent), average: dealt / rows.length, slot: slots.indexOf(key) };
  }).sort((a, b) => b.dealt - a.dealt || b.help - a.help);
}

const pc = (x: number) => `${Math.round(x * 100)}%`;
/** enemies a tower slowed, froze, shoved, lured or marked */
export const touchedBy = (t: TowerRow) => t.slowed + t.frozen + t.shoved + t.lured + t.marked;
/** it earns its place through others: a Prism, a Resonance Crystal, or something that mostly holds enemies up */
export function isSupport(t: TowerRow, rep: Report): boolean {
  const kills = rep.rows.reduce((s, q) => s + q.kills, 0);
  return t.info.recipe.delivery === 'prism' || t.info.recipe.mods.includes('resonator') || t.help > t.dealt * 0.5 || (kills > 0 && touchedBy(t) > kills * 0.25 && t.dealt * rep.rows.length < rep.total * 0.7);
}
/** help, in words: what it did for the others, biggest first */
export function helpWords(t: TowerRow): string {
  const n = (k: number) => Math.round(k).toLocaleString('en');
  return ([['frozen', 'froze'], ['slowed', 'slowed'], ['shoved', 'pushed back'], ['lured', 'lured'], ['marked', 'cursed']] as const).filter(([k]) => t[k] > 0).sort((a, b) => t[b[0]] - t[a[0]]).slice(0, 2).map(([k, w]) => `${w} ${n(t[k])}`).join(' and ');
}

/** who ate its damage, and an element that answers them */
function resistWords(t: TowerRow, usable: readonly ElementId[]): string {
  const el = ALL_ELEMENTS[t.foe % 8] ?? t.info.recipe.element, type = t.foe >> 3, d = ENEMY_TYPES[type];
  const who = type === GEAR ? `enemies in ${TRAITS[el].name} gear` : `${d.name}s`;
  const other = usable.filter((e) => e !== el && !(type !== GEAR && (d.resist[e] ?? 0) > 0));
  return `${who} shrugged off ${pc(t.resisted)} of its ${ELEMENT_WORD[el].toLowerCase()}${other.length ? `: try ${ELEMENT_WORD[other[0]].toLowerCase()}` : ''}`;
}

export interface Advice { bad: boolean; text: string }
/** one plain sentence: what held this tower back, or what it is good for */
export function adviceFor(t: TowerRow, rep: Report, usable: readonly ElementId[] = ALL_ELEMENTS): Advice {
  if (t.live <= 0) return { bad: false, text: 'No enemies since it was built.' };
  if (t.down >= 0.25) return { bad: true, text: `Out of action for ${pc(t.down)} of the time: overclock it less, or build further from the road.` };
  if (t.idle >= 0.6) return { bad: true, text: `Idle ${pc(t.idle)} of the time: enemies rarely come within range.` };
  if (t.resisted >= 0.35) { const s = resistWords(t, usable); return { bad: true, text: `${s[0].toUpperCase()}${s.slice(1)}.` }; }
  const help = helpWords(t);
  if (isSupport(t, rep)) return { bad: false, text: help ? `A helper: it ${help} enemies.` : t.help > 0 ? 'A helper: it makes your other towers stronger.' : 'A helper, but it did little: link it to a stronger tower.' };
  const fair = per(rep.rows.reduce((s, q) => s + q.dealt, 0), rep.rows.reduce((s, q) => s + q.spent, 0));
  if (t.perGold < fair * 0.4 && rep.rows.length > 2) return { bad: true, text: 'Busy, but weak for its price: reforge it, or spend on a better one.' };
  if (t.rank === 1) return { bad: false, text: 'Your best tower: upgrade it, or build another beside the same road.' };
  if (t.perGold > fair * 1.5) return { bad: false, text: 'Great value: another one like it would pay off.' };
  return { bad: false, text: 'Doing its share.' };
}

/** the one line at the top: best tower, best value, and the one tower most worth fixing */
export function headline(rep: Report, usable?: readonly ElementId[]): { best: TowerRow | null; value: TowerRow | null; tip: { tower: TowerRow; text: string } | null } {
  const full = rep.rows.reduce((m, t) => Math.max(m, t.live), 0);
  const best = rep.rows.find((t) => t.dealt > 0) ?? null;
  let value: TowerRow | null = null, tip: { tower: TowerRow; text: string } | null = null, worst = Infinity;
  for (const t of rep.rows) {
    if (t.live < full * 0.5) continue; // built half way through: no verdict yet
    if (t.dealt > 0 && (!value || t.perGold > value.perGold)) value = t;
    const a = adviceFor(t, rep, usable), worth = per(t.dealt + t.help, t.spent);
    if (a.bad && worth < worst && t.rank > 1) { worst = worth; tip = { tower: t, text: a.text }; }
  }
  return { best, value, tip };
}

/** a finished wave, the one being fought (0), or the whole run (-1) */
export function reportFor(g: Game, which: number): Report | null {
  const L = g.world.led, w = g.world;
  if (which < 0) return reportOf(L.info, L.run(g.run.wave, w.towers));
  if (which === 0) return reportOf(L.info, L.live(g.run.wave, w.towers), L.waves[L.waves.length - 1]);
  const k = L.waves.findIndex((q) => q.wave === which);
  return k < 0 ? null : reportOf(L.info, L.waves[k], L.waves[k - 1]);
}
export const lastWave = (g: Game) => g.world.led.waves[g.world.led.waves.length - 1]?.wave ?? 0;
