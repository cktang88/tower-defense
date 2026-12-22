// One way to put things into towers: the sockets on the tower panel and their list of what you own, the "Fit it now?"
// tray after a win, and the satchel. The rules and prices are src/game/fitting.ts; clicks come back through runeAct().
import './runes.css';
import type { Game } from '../game/game';
import type { Tower } from '../sim/types';
import { MODS, ELEMENTS, type ModId } from '../sim/components';
import { CORE_BY_ID, CORE_SLOTS } from '../sim/cores';
import { partInfo } from '../game/run';
import { applyFit, fitPrices, fitRune, nextSurcharge, optionsFor, slotsOf, takeOut, towersFor, undoFit, usersOf, type Fit, type Slot, type Undo } from '../game/fitting';
import { towerName } from '../game/circuit-text';
import { partLine, partTag } from './forge-explain';
import { partTile, towerPic } from './art';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const icon = (n: string) => `<i class="gi gi-${n}"></i>`;
const coin = (n: number) => `<i class="coin"></i>${n}`;
const coreOf = (key: string) => (key.startsWith('core:') ? CORE_BY_ID[key.slice(5)] : undefined);

/** what is open; the towers a tray offers are worked out once per change, never per frame */
export const runeState = { slot: null as Slot | null, satchel: false, undo: null as Undo | null, ruleTold: false };

export const runeName = (key: string) => coreOf(key)?.name ?? partInfo(key)?.name ?? key;
export function runeTile(key: string, t?: Tower): string {
  const k = coreOf(key); if (k) return `<span class="art f-when">${icon(k.ico)}</span>`;
  const [c, id] = key.split(':'); return partTile(c, id, t?.recipe.element);
}
const effect = (key: string, t?: Tower): string => { const k = coreOf(key); if (k) return `${k.blurb} ${k.price}`; const [c, id] = key.split(':'); return partLine(c, id, t?.recipe.delivery).line; };

/** the honest answer: what this does to the tower's damage */
export function deltaHTML(f: Fit): string {
  if (f.key.startsWith('core:')) return '';
  const p = Math.round((f.dps - 1) * 100), evo = f.evolution ? `<b class="dl evo">Becomes ${esc(f.evolution)}</b>` : '';
  if (p >= 1) return `${evo}<b class="dl up">▲ ${p}% damage${f.reach / f.dps < 0.98 ? ', fewer enemies' : ''}</b>`;
  if (p <= -1) return `${evo}<b class="dl down">▼ ${-p}% damage${f.reach > 1.02 ? `, hits ×${f.reach / f.dps >= 10 ? 'many' : (f.reach / f.dps).toFixed(1).replace(/\.0$/, '')} enemies` : ''}</b>`;
  return `${evo}<b class="dl">${f.reach > 1.02 ? `hits ×${f.reach >= 10 ? 'many' : f.reach.toFixed(1).replace(/\.0$/, '')} enemies` : 'same damage'}</b>`;
}
const priceHTML = (g: Game, f: Fit) => f.key.startsWith('core:') ? '<span class="pr">free</span>'
  : `<span class="pr ${g.world.gold < f.cost ? 'no' : ''}">${g.world.gold < f.cost ? '✕ ' : ''}${coin(f.cost)}${f.back ? ` <small>${f.back} back</small>` : ''}</span>`;

// ================================================================================== sockets on the tower panel
export function socketRowHTML(g: Game, t: Tower): string {
  const r = t.recipe, n = slotsOf(t), prism = r.delivery === 'prism', open = runeState.slot;
  const so = (slot: Slot, inner: string, title: string, full: boolean, act = 'slot') => `<button class="so ${full ? 'full' : ''} ${open === slot ? 'on' : ''}" data-act="${act}" data-arg="${slot}" title="${esc(title)}" aria-label="${esc(title)}">${inner}</button>`;
  const mods = Array.from({ length: n }, (_, i) => r.mods[i] ? so(`mod:${i}`, partTile('mod', r.mods[i]), `${MODS[r.mods[i]].name}: ${MODS[r.mods[i]].blurb} Click to swap or take out.`, true) : so(`mod:${i}`, '+', 'Empty: click to put a rune in', false)).join('');
  const cores = Array.from({ length: CORE_SLOTS }, (_, i) => { const id = t.cores?.[i]; return id ? `<span class="so full" data-tip="ks:${id}">${runeTile(`core:${id}`)}</span>` : so('core', '+', 'Empty Keystone slot', false).replace(' on"', i === (t.cores?.length ?? 0) ? ' on"' : '"'); }).join('');
  const bonus = r.when === 'none' ? so('what', '+', 'Empty: add a trigger and its bonus effect', false) : so('when', partTile('when', r.when), 'Trigger: when the bonus happens. Click to change.', true) + so('what', partTile('what', r.what), 'Bonus effect: what happens. Click to change.', true);
  return `<div class="tp-socks ${n > 4 ? 'two' : n > 3 ? 'many' : ''}"><div><small>Element</small><span>${so('element', partTile('element', r.element), `${ELEMENTS[r.element].name}. Click to change.`, true)}</span></div>
    <div><small>Runes ${r.mods.length} of ${n}</small><span>${mods}</span></div>${prism ? '' : `<div><small>Bonus</small><span>${bonus}</span></div>`}<div><small>${n > 3 && n < 5 ? 'Stones' : 'Keystones'}</small><span>${cores}</span></div></div>`;
}

const undoHTML = (g: Game, t?: Tower) => { const u = runeState.undo; return u && g.run.phase === 'build' && g.run.wave === u.wave && (!t || t.id === u.id) ? `<button class="btn small" data-act="unfit" title="Puts the tower back as it was, at no cost">Undo, ${coin(u.paid)} back</button>` : ''; };

/** what you own for the open socket, best first; null when no socket is open */
export function pickerHTML(g: Game, t: Tower): string | null {
  const slot = runeState.slot; if (!slot) return null;
  if (slot.startsWith('mod') && Number(slot.slice(4)) >= slotsOf(t)) { runeState.slot = null; return null; }
  const out = takeOut(g, t, slot), all = optionsFor(g, t, slot), ok = all.filter((f) => !f.why), rest = all.filter((f) => f.why);
  const what = slot === 'element' ? 'an element' : slot === 'core' ? 'a Keystone' : slot === 'when' ? 'a trigger' : slot === 'what' ? 'a bonus effect' : 'a rune';
  const line = slot.startsWith('mod') && !out ? surchargeLine(t.recipe) : ''; // only an empty socket adds one
  const row = (f: Fit) => `<button class="pk ${f.dps < 0.99 && !f.evolution ? 'worse' : ''}" data-act="fitin" data-arg="${slot}|${f.key}" ${g.world.gold < f.cost ? 'disabled' : ''}>${runeTile(f.key, t)}<span><b>${esc(runeName(f.key))}</b> ${deltaHTML(f)}<small>${esc(effect(f.key, t))}${f.key.startsWith('what:') && t.recipe.when === 'none' && f.recipe ? `, ${esc(partInfo(`when:${f.recipe.when}`)!.name.toLowerCase())}` : ''}</small></span>${priceHTML(g, f)}</button>`;
  return `<div class="pk-head"><b>Choose ${what}</b>${undoHTML(g, t)}<button class="btn small" data-act="slot" data-arg="">Back</button></div>
    ${out ? `<button class="pk take" data-act="fitin" data-arg="${slot}|none" ${g.world.gold < out.cost ? 'disabled' : ''}><span class="art f-golem">${icon('close')}</span><span><b>Take it out</b> ${deltaHTML(out)}<small>You keep the rune: it is yours for the run.</small></span>${priceHTML(g, out)}</button>` : ''}
    ${line ? `<p class="pk-note">${line}</p>` : ''}${ok.map(row).join('')}${rest.map((f) => `<div class="pk cannot">${runeTile(f.key, t)}<span><b>${esc(runeName(f.key))}</b><small>${esc(f.why)}</small></span></div>`).join('')}
    ${all.length ? '' : `<div class="pk-none">${slot === 'core' ? 'No Keystones to place. Champions and bosses drop them.' : 'You own none yet. Win them between waves.'}</div>`}`;
}

// ================================================================================== "Fit it now?"
/** the towers a won rune could go into, as buttons; the same towers are lit on the ground (main.ts) */
export function trayHTML(g: Game): string {
  const key = g.fresh; if (!key || g.run.phase === 'draft' || g.run.keystoneOffer) return '';
  const core = coreOf(key), weapon = key.startsWith('delivery:'), all = weapon ? [] : towersFor(g, key), used = runeState.undo?.label === key;
  if (core && !(g.run.cores[core.id] > 0)) { g.fresh = null; return ''; }
  const pct = (f: Fit) => { const p = Math.round((f.dps - 1) * 100); return f.evolution ? '<b class="dl evo">Evolves</b>' : p >= 1 ? `<b class="dl up">▲ ${p}%</b>` : p <= -1 ? `<b class="dl down">▼ ${-p}%</b>` : '<b class="dl">Same</b>'; };
  const card = ({ t, fit }: { t: Tower; fit: Fit }) => { const say = `${towerName(t)}, level ${t.level}${fit.out ? `, replaces ${MODS[fit.out].name}` : ''}, ${fit.cost} gold`; return `<button class="ft" data-act="fitto" data-arg="${t.id}" data-hot="${t.id}" title="${esc(say)}" aria-label="${esc(say)}" ${g.world.gold < fit.cost ? 'disabled' : ''}><span class="art f-${t.recipe.element}">${towerPic(t.recipe)}<span class="tp-lv">${t.level}</span></span><span>${core ? '' : pct(fit)}${priceHTML(g, fit)}</span></button>`; };
  const first = all[0]?.t ?? g.world.towers[0];
  const why = weapon ? 'A weapon is for new towers: put it in a blueprint.' : !g.world.towers.length ? 'Build a tower first.' : all.length ? '' : `None of your towers can take it now. ${esc(fitRune(g, g.world.towers[0], key).why)}.`;
  const tell = why || (runeState.ruleTold ? esc(effect(key, first)) : core ? 'It goes into one tower and stays there.' : 'It is yours for the whole run: use it in as many towers as you like.');
  return `${runeTile(key, first)}<div class="ft-say"><b>${why ? esc(runeName(key)) : `Fit ${esc(runeName(key))}: click a marked tower`}</b><small>${tell}</small>
      <span class="btnrow"><button class="btn small" data-act="fitlater">${used ? 'Done' : 'Keep for later'}</button>${core || (!weapon && !used && all.length) ? '' : '<button class="btn small" data-act="fitbp">Add to a blueprint</button>'}${undoHTML(g)}</span></div>
    ${all.length ? `<div class="ft-row">${all.slice(0, 4).map(card).join('')}</div>` : ''}`;
}

/** for main.ts: which towers glow, and the label at the cursor over one of them */
let marks = { key: '', ids: new Set<number>() };
export function markedTowers(g: Game): Set<number> {
  const key = g.fresh && !g.run.draft ? `${g.fresh}|${g.world.towers.map((t) => `${t.id}.${t.level}.${t.recipe.element}${t.recipe.mods.length}${t.cores?.length ?? 0}`).join()}` : '';
  if (marks.key !== key) marks = { key, ids: new Set(key ? towersFor(g, g.fresh!).map((x) => x.t.id) : []) };
  return marks.ids;
}
let label = { key: '', html: '' };
export function hoverFit(g: Game, t: Tower): string {
  const key = `${g.fresh}|${t.id}|${t.level}|${JSON.stringify(t.recipe)}|${Math.round(g.world.gold)}`;
  if (label.key !== key) { const f = fitRune(g, t, g.fresh!); label = { key, html: f.why ? `${esc(runeName(g.fresh!))}: ${esc(f.why)}` : `<b>Click to fit ${esc(runeName(g.fresh!))}</b><br>${deltaHTML(f)} ${priceHTML(g, f)}${f.out ? `<br>replaces ${esc(MODS[f.out as ModId].name)}` : ''}` }; }
  return label.html;
}

// ================================================================================== the satchel
export const satchelCount = (g: Game) => g.run.unlocked.size + Object.values(g.run.cores).reduce((a, b) => a + b, 0);
export function satchelHTML(g: Game): string {
  const row = (key: string) => { const [c, id] = key.split(':'), core = coreOf(key), n = usersOf(g, key);
    return `<button class="st ${g.unseen.has(key) ? 'new' : ''}" data-act="take" data-arg="${key}" data-tip="${core ? `ks:${id}` : `part:${key}`}">${runeTile(key)}<span><b>${esc(runeName(key))}</b><small>${core ? `${g.run.cores[id]} to place` : esc(partTag(c, id))}</small><small class="use">${n ? `in ${n} tower${n > 1 ? 's' : ''}` : 'not in use'}</small></span>${g.unseen.has(key) ? '<em>New</em>' : ''}</button>`; };
  const fresh = (a: string, b: string) => Number(g.unseen.has(b)) - Number(g.unseen.has(a));
  const keys = [...g.run.unlocked].filter((k) => partInfo(k) && k !== 'when:none' && !g.run.banned.includes(k)), of = (...cs: string[]) => keys.filter((k) => cs.includes(k.split(':')[0])).sort(fresh);
  const cores = Object.keys(g.run.cores).filter((id) => g.run.cores[id] > 0 && CORE_BY_ID[id]).map((id) => `core:${id}`);
  const group = (name: string, list: string[]) => (list.length ? `<h3>${name}</h3><div class="st-grid">${list.map(row).join('')}</div>` : '');
  return `<div class="st-head"><b>Your runes</b><small>Pick one, then click a tower.</small><button class="btn small" data-act="satchel" aria-label="Close">${icon('close')}</button></div>
    <div class="st-body">${group('Keystones to place', cores)}${group('Modifiers', of('mod'))}${group('Elements', of('element'))}${group('Triggers', of('when'))}${group('Bonus effects', of('what'))}${group('Weapons, for blueprints', of('delivery'))}</div>`;
}

/** the one line about stacking modifiers; empty while the next one costs nothing extra */
export function surchargeLine(r: Tower['recipe']): string {
  const n = nextSurcharge(r);
  return n > 0 ? `Each modifier makes the next one cost more. With one more, all cost ${n}% extra.` : '';
}
/** the gold a won rune takes to put to use, as charged today; nothing when no tower could take it */
export function cardPrice(g: Game, key: string): string | undefined {
  const c = key.startsWith('delivery:') ? null : fitPrices(g, key);
  return c ? `${c[0]}${c[1] > c[0] ? ` to ${c[1]}` : ''} gold to fit in a tower` : undefined;
}
/** how many of the towers that stand could take a card's rune now, for the reward screen */
export function cardFitHTML(g: Game, key: string): string {
  if (key.startsWith('delivery:') || !g.world.towers.length) return '';
  const had = g.run.unlocked.has(key); if (!had) g.run.unlocked.add(key);
  const n = towersFor(g, key).length, all = g.world.towers.length;
  if (!had) g.run.unlocked.delete(key);
  return `<div class="rw-fit ${n ? '' : 'none'}">${icon(n ? 'check' : 'close')} ${n ? `${n === all ? (all === 1 ? 'Your tower' : `All ${all} towers`) : `${n} of your ${all} towers`} can use it now` : 'No tower can use it yet'}</div>`;
}

// ================================================================================== clicks
/** returns true when the click was ours */
export function runeAct(g: Game, act: string, arg: string, selected: number | null): boolean {
  const s = runeState;
  const put = (t: Tower, f: Fit) => { s.undo = applyFit(g, t, f) ?? s.undo; g.world.events.push({ t: 'levelup', towerId: t.id }); };
  switch (act) {
    case 'slot': s.slot = (arg && s.slot !== arg ? arg : null) as Slot | null; return true;
    case 'fitin': {
      const t = selected === null ? undefined : g.world.towerById(selected), [slot, key] = arg.split('|') as [Slot, string];
      const f = t && (key === 'none' ? takeOut(g, t, slot) : optionsFor(g, t, slot).find((x) => x.key === key));
      if (t && f && !f.why) { put(t, f); s.slot = null; if (g.fresh === key) g.fresh = null; }
      return true;
    }
    case 'fitto': {
      const t = g.world.towerById(Number(arg)); if (!t || !g.fresh) return true;
      const f = fitRune(g, t, g.fresh);
      if (f.why) g.toast(`${runeName(g.fresh)}: ${f.why}`, 'bad');
      else if (g.world.gold < f.cost) g.toast(`Fitting it costs ${f.cost} gold`, 'bad');
      else { put(t, f); s.ruleTold = true; }
      return true;
    }
    case 'unfit': if (s.undo && undoFit(g, s.undo)) s.undo = null; return true;
    case 'fitlater': g.fresh = null; s.ruleTold = true; return true;
    case 'satchel': s.satchel = !s.satchel; if (!s.satchel) g.unseen.clear(); return true;
    case 'take': g.fresh = arg; s.satchel = false; g.unseen.clear(); return true;
  }
  return false;
}
