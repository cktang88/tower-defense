// One way to put things into towers: the sockets on the tower panel and their list of what you own, the "Fit it now?"
// tray after a win, and the satchel. The rules and prices are src/game/fitting.ts; clicks come back through runeAct().
import './runes.css';
import type { Game } from '../game/game';
import { open as met } from '../game/stages';
import type { Tower } from '../sim/types';
import { MODS, ELEMENTS } from '../sim/components';
import { CORE_BY_ID, CORE_SLOTS } from '../sim/cores';
import { partInfo } from '../game/run';
import { applyFit, canUndo, fitPrices, fitRune, surchargeLine, optionsFor, slotsOf, takeOut, towersFor, undoFit, usersOf, type Fit, type Slot, type Undo } from '../game/fitting';
import { partTag, together } from './forge-explain';
import { partTile } from './art';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const icon = (n: string) => `<i class="gi gi-${n}"></i>`;
const coin = (n: number | string) => `<i class="coin"></i>${n}`;
const coreOf = (key: string) => (key.startsWith('core:') ? CORE_BY_ID[key.slice(5)] : undefined);

/** what is open; the towers a tray offers are worked out once per change, never per frame */
export const runeState = { slot: null as Slot | null, satchel: false, undo: null as Undo | null };

/** put away and looked through: nothing in it is new any more */
export function closeSatchel(g: Game): void { if (runeState.satchel) { runeState.satchel = false; g.unseen.clear(); } }

export const runeName = (key: string) => coreOf(key)?.name ?? partInfo(key)?.name ?? key;
export function runeTile(key: string, t?: Tower): string {
  const k = coreOf(key); if (k) return `<span class="art f-when">${icon(k.ico)}</span>`;
  const [c, id] = key.split(':'); return partTile(c, id, t?.recipe.element);
}

const num = (v: number) => (v >= 1e4 ? `${(v / 1e3).toFixed(1)}k` : v >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10));
/** what changes, as numbers and never as a verdict: "Damage 13 → 18" */
export function changes(g: Game, t: Tower, f: Fit): string[] {
  if (!f.next || t.recipe.delivery === 'prism') return [];
  const d = t.recipe.delivery, n0 = together(d, t.stats), n1 = together(d, f.next), hit = (v: number, n: number) => num(v) + (n > 1 ? ` ×${n}` : ''); // weaker shots, but more of them: both numbers or it looks like a loss
  const was = hit(t.stats.damage, n0), will = hit(f.next.damage, n1), first = was === will ? [] : [`Damage ${was} → ${will}`];
  return first.concat(([['Fire rate', t.stats.rate, f.next.rate, '/s'], ['Range', g.world.effectiveRange(t), f.next.range, ' m']] as const)
    .filter(([, a, b, u]) => num(a) + u !== num(b) + u).map(([n, a, b, u]) => `${n} ${num(a)} → ${num(b)}${u}`));
}
/** for ui.ts: the bars show this while the pointer rests on it */
const tryAttr = (f: Fit, t: Tower) => (f.next ? ` data-try="${f.next.damage * together(t.recipe.delivery, f.next)},${f.next.rate},${f.next.range}"` : '');
/** one number: what you pay, or in green what comes back */
const priceHTML = (g: Game, f: Fit) => { const n = f.cost - f.back, no = g.world.gold < n;
  return f.key.startsWith('core:') || !n ? '<span class="pr">free</span>' : `<span class="pr ${no ? 'no' : n < 0 ? 'gain' : ''}" ${no ? 'title="Not enough gold"' : ''}>${no ? icon('lock') : ''}${coin(n < 0 ? `+${-n}` : n)}</span>`; };

// ================================================================================== sockets on the tower panel
export function socketRowHTML(g: Game, t: Tower): string {
  const r = t.recipe, n = slotsOf(t, g), prism = r.delivery === 'prism', open = runeState.slot;
  if (!met(g, 'forge') && !n) return '';
  const so = (slot: Slot, inner: string, title: string, full: boolean, act = 'slot') => `<button class="so ${full ? 'full' : ''} ${open === slot ? 'on' : ''}" data-act="${act}" data-arg="${slot}" title="${esc(title)}" aria-label="${esc(title)}">${inner}</button>`;
  const mods = Array.from({ length: n }, (_, i) => r.mods[i] ? so(`mod:${i}`, partTile('mod', r.mods[i]), `${MODS[r.mods[i]].name}: ${MODS[r.mods[i]].blurb} Click to swap or take out.`, true) : so(`mod:${i}`, '+', 'Empty: choose a modifier', false)).join('');
  const cores = Array.from({ length: CORE_SLOTS }, (_, i) => { const id = t.cores?.[i]; return id ? `<span class="so full" data-tip="ks:${id}">${runeTile(`core:${id}`)}</span>` : so('core', '+', 'Empty Keystone slot', false).replace(' on"', i === (t.cores?.length ?? 0) ? ' on"' : '"'); }).join('');
  const bonus = r.when === 'none' ? so('what', '+', 'Empty: add a trigger and its bonus effect', false) : so('when', partTile('when', r.when), 'Trigger: when the bonus happens. Click to change.', true) + so('what', partTile('what', r.what), 'Bonus effect: what happens. Click to change.', true);
  return `<div class="tp-socks ${n > 4 ? 'two' : n > 3 ? 'many' : ''}"><div><small>Element</small><span>${so('element', partTile('element', r.element), `${ELEMENTS[r.element].name}. Click to change.`, true)}</span></div>
    ${n ? `<div><small>Modifiers ${r.mods.length} of ${n}</small><span>${mods}</span></div>` : ''}${prism || !met(g, 'bonus') && r.when === 'none' ? '' : `<div><small>Bonus</small><span>${bonus}</span></div>`}${met(g, 'keystones') ? `<div><small>Keystones</small><span>${cores}</span></div>` : ''}</div>`;
}

const undoHTML = (g: Game, t?: Tower) => { const u = runeState.undo; return u && canUndo(g, u) && (!t || t.id === u.id) ? `<button class="btn small" data-act="unfit" title="Puts the tower back as it was">Undo, ${u.paid < 0 ? `pay ${coin(-u.paid)}` : `${coin(u.paid)} back`}</button>` : ''; };

/** what you own for the open socket, in a fixed order; null when no socket is open */
export function pickerHTML(g: Game, t: Tower): string | null {
  const slot = runeState.slot; if (!slot) return null;
  if (slot.startsWith('mod') && Number(slot.slice(4)) >= slotsOf(t, g)) { runeState.slot = null; return null; }
  const out = takeOut(g, t, slot), all = optionsFor(g, t, slot), ok = all.filter((f) => !f.why), rest = all.filter((f) => f.why);
  const what = slot === 'element' ? 'an element' : slot === 'core' ? 'a Keystone' : slot === 'when' ? 'a trigger' : slot === 'what' ? 'a bonus effect' : 'a modifier';
  const line = slot.startsWith('mod') && !out ? surchargeLine(t.recipe) : ''; // only an empty socket adds one
  const say = (f: Fit) => { const k = coreOf(f.key); if (k) return `${k.blurb} ${k.price}`; const [c, id] = f.key.split(':'); return `${partTag(c, id, t.recipe.delivery)}${c === 'what' && t.recipe.when === 'none' && f.recipe ? `, ${partInfo(`when:${f.recipe.when}`)!.name.toLowerCase()}` : ''}`; };
  const row = (f: Fit) => `<button class="pk" data-act="fitin" data-arg="${slot}|${f.key}"${tryAttr(f, t)} data-tip="${coreOf(f.key) ? `ks:${f.key.slice(5)}` : `part:${f.key}`}">${runeTile(f.key, t)}<span><b>${esc(runeName(f.key))}</b>${f.evolution ? ` <b class="dl evo">Becomes ${esc(f.evolution)}</b>` : ''}<small>${esc(say(f))}</small></span>${priceHTML(g, f)}</button>`;
  return `<div class="pk-head"><b>Choose ${what}</b>${undoHTML(g, t)}<button class="btn small" data-act="slot" data-arg="">Back</button></div>
    ${out ? `<button class="pk take" data-act="fitin" data-arg="${slot}|none"${tryAttr(out, t)}><span class="art f-stone">${icon('close')}</span><span><b>Take it out</b><small>You keep it for other towers.</small></span>${priceHTML(g, out)}</button>` : ''}
    ${line ? `<p class="pk-note">${line}</p>` : ''}${ok.map(row).join('')}${rest.map((f) => `<div class="pk cannot">${runeTile(f.key, t)}<span><b>${esc(runeName(f.key))}</b><small>${esc(f.why)}</small></span></div>`).join('')}
    ${all.length ? '' : `<div class="pk-none">${slot === 'core' ? 'No Keystones to place. Champions and bosses drop them.' : 'You own none yet. Win them between waves.'}</div>`}`;
}

// ================================================================================== "Fit it now?"
/** one line while a won rune waits for its tower. Every tower with room is marked on the ground; none is called best */
export function trayHTML(g: Game): string {
  const key = g.fresh; if (!key || g.run.phase === 'draft') return '';
  const core = coreOf(key), weapon = key.startsWith('delivery:'), used = runeState.undo?.label === key;
  if (core && !(g.run.cores[core.id] > 0)) { g.fresh = null; return ''; }
  const room = weapon ? 0 : markedTowers(g).size, name = esc(key.startsWith('element:') ? `the ${runeName(key)} rune` : runeName(key));
  const full = !room && !weapon && g.world.towers.some((t) => fitRune(g, t, key).why.startsWith('Its modifier'));
  const say = weapon ? `${name} is a new weapon` : used ? `${name.replace(/^t/, 'T')} is in` : !g.world.towers.length ? `Build a tower for ${name}` : room ? `Click a tower to put in ${name}` : full ? `Click a tower to swap in ${name}` : `No tower can take ${name} yet`;
  return `<span class="ft-pic" data-tip="${core ? `ks:${core.id}` : `part:${key}`}">${runeTile(key, g.world.towers[0])}</span><b class="ft-say">${say}</b>
      <span class="btnrow">${used ? undoHTML(g) : ''}${weapon ? '<button class="btn small" data-act="fitbp">Add to a blueprint</button>' : ''}<button class="btn small" data-act="fitlater">${used ? 'Done' : 'Later'}</button></span>`;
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
  if (!g.fresh) return ''; // no won rune is waiting for a tower
  const key = `${g.fresh}|${t.id}|${t.level}|${JSON.stringify(t.recipe)}|${Math.round(g.world.gold)}`;
  if (label.key !== key) {
    const f = fitRune(g, t, g.fresh!), [c, id] = g.fresh!.split(':'), core = coreOf(g.fresh!), what = [f.evolution ? `Becomes ${f.evolution}` : '', core ? '' : partTag(c, id, t.recipe.delivery), ...changes(g, t, f)].filter(Boolean).map(esc);
    label = { key, html: f.why ? `${esc(f.why)}` : `<b>Put ${esc(runeName(g.fresh!))} in</b> ${priceHTML(g, f)}${what.length ? `<br>${what.join('<br>')}` : ''}` };
  }
  return label.html;
}

// ================================================================================== the satchel
export const satchelCount = (g: Game) => g.run.unlocked.size + Object.values(g.run.cores).reduce((a, b) => a + b, 0);
export function satchelHTML(g: Game): string {
  const row = (key: string) => { const [c, id] = key.split(':'), core = coreOf(key), n = usersOf(g, key);
    return `<button class="st ${g.unseen.has(key) ? 'new' : ''}" data-act="take" data-arg="${key}" data-tip="${core ? `ks:${id}` : `part:${key}`}">${runeTile(key)}<span><b>${esc(runeName(key))}</b><small>${core ? `${g.run.cores[id]} to place` : esc(partTag(c, id))}</small></span>${g.unseen.has(key) ? '<em>New</em>' : n ? `<i class="n" title="In ${n} tower${n > 1 ? 's' : ''}" aria-label="in ${n} towers">${n}</i>` : ''}</button>`; };
  const keys = [...g.run.unlocked].filter((k) => partInfo(k) && k !== 'when:none' && !g.run.banned.includes(k)), of = (c: string) => keys.filter((k) => k.startsWith(`${c}:`) && !g.unseen.has(k));
  const now = [...Object.keys(g.run.cores).filter((id) => g.run.cores[id] > 0 && CORE_BY_ID[id]).map((id) => `core:${id}`), ...keys.filter((k) => g.unseen.has(k))];
  const group = (name: string, list: string[], open: boolean) => (list.length ? `<details ${open ? 'open' : ''}><summary>${name} <small>${list.length}</small></summary><div class="st-grid">${list.map(row).join('')}</div></details>` : '');
  return `<div class="st-head"><b>Your runes</b><small>Pick one, then click a tower.</small><button class="btn small" data-act="satchel" aria-label="Close">${icon('close')}</button></div>
    <div class="st-body">${now.length ? `<h3>Waiting for a tower</h3><div class="st-grid big">${now.map(row).join('')}</div>` : ''}${group('Modifiers', of('mod'), true)}${group('Elements', of('element'), !now.length)}${group('Triggers', of('when'), false)}${group('Bonus effects', of('what'), false)}${group('Weapons, for blueprints', of('delivery'), false)}</div>`;
}

/** the gold a won rune takes to put to use, as charged today; nothing when no tower could take it */
export function cardPrice(g: Game, key: string): string | undefined {
  const c = key.startsWith('delivery:') ? null : fitPrices(g, key);
  return c ? `${c[0]}${c[1] > c[0] ? ` to ${c[1]}` : ''} gold to fit in a tower` : undefined;
}
/** how many of the towers that stand could take a card's rune now, for the reward screen */
export function cardFitHTML(g: Game, key: string): string {
  if (key.startsWith('delivery:')) return `<div class="rw-fit">${icon('check')} ${g.run.blueprints.length < 6 ? 'Ready to build at once' : 'Build it in the Forge'}</div>`;
  if (!g.world.towers.length) return '';
  const had = g.run.unlocked.has(key); if (!had) g.run.unlocked.add(key);
  const n = towersFor(g, key).length, all = g.world.towers.length;
  if (!had) g.run.unlocked.delete(key);
  return `<div class="rw-fit ${n ? '' : 'none'}">${icon(n ? 'check' : 'close')} ${n ? `${n === all ? (all === 1 ? 'Your tower' : `All ${all} towers`) : `${n} of your ${all} towers`} can use it now` : 'No tower can use it yet'}</div>`;
}

// ================================================================================== clicks
/** returns true when the click was ours */
export function runeAct(g: Game, act: string, arg: string, selected: number | null): boolean {
  const s = runeState;
  const put = (t: Tower, f: Fit) => { s.undo = applyFit(g, t, f) ?? s.undo; g.world.events.push({ t: 'levelup', towerId: t.id }); g.notifier.drop('runecost'); };
  switch (act) {
    case 'slot': s.slot = (arg && s.slot !== arg ? arg : null) as Slot | null; return true;
    case 'fitin': {
      const t = selected === null ? undefined : g.world.towerById(selected), [slot, key] = arg.split('|') as [Slot, string];
      const f = t && (key === 'none' ? takeOut(g, t, slot) : optionsFor(g, t, slot).find((x) => x.key === key));
      if (t && f && !f.why) { if (g.world.gold < f.cost - f.back) { g.toast('Not enough gold', 'bad', undefined, 'runecost'); return true; } put(t, f); s.slot = null; if (g.fresh === key) g.fresh = null; }
      return true;
    }
    case 'fitto': {
      const t = g.world.towerById(Number(arg)); if (!t || !g.fresh) return true;
      const f = fitRune(g, t, g.fresh);
      if (f.why) g.toast(f.why, 'bad');
      else if (g.world.gold < f.cost - f.back) g.toast(`It costs ${f.cost - f.back} gold`, 'bad', undefined, 'runecost');
      else put(t, f);
      return true;
    }
    case 'unfit': if (s.undo && undoFit(g, s.undo)) s.undo = null; return true;
    case 'fitlater': g.fresh = null; return true;
    case 'satchel': if (s.satchel) closeSatchel(g); else s.satchel = true; return true;
    case 'take': g.fresh = arg; closeSatchel(g); return true;
  }
  return false;
}
