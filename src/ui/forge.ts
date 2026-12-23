// The Arcane Forge: a tower made step by step. Weapon, element, modifiers, bonus: one plain question at a time, and a
// pick moves on by itself. A tower that stands, or a click on a later step, skips the walk. The rules and prices are the
// sim's (towerPrice, reforgePrice); this file draws the page and answers its clicks and keys. No DOM here: ui.ts puts it up.
import type { Game } from '../game/game';
import { SPEC_BY_ID } from '../sim/specs';
import { CORE_BY_ID } from '../sim/cores';
import { open, slotCap } from '../game/stages';
import {
  DELIVERIES, ELEMENTS, MODS, TRIGGER_WHEN, TRIGGER_WHAT, ALL_DELIVERIES, ALL_ELEMENTS, ALL_MODS, ALL_WHEN, ALL_WHAT, TARGET_MODES, ALL_TARGETS, toAim,
  type TargetMode, type Recipe, type ElementId, type ModId,
} from '../sim/components';
import { ELEMENT_WORD } from '../sim/surface';
import { payloadIndices } from '../sim/recipe';
import { partAir, recipeAir } from '../sim/air';
import { mulberry32 } from '../sim/rng';
import { surchargeLine } from '../game/fitting';
import { mayTake } from '../game/satchels';
import { evolutionOf, partInfo, partKey, randomRecipe, saveMeta, type PartCat } from '../game/run';
import { jobBadge } from './jobs';
import { explain, rateText, callouts, netStats, partTag, inertReason, whenInertReason, KEYWORDS, type NetStats } from './forge-explain';
import { glossed } from './glossary';
import { airBadge, recipeAirLine } from './air';
import { JOBS, MOD_JOB, partTile, towerPic } from './art';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const icon = (n: string) => `<i class="gi gi-${n}"></i>`;
const coin = (n: number | string) => `<i class="coin"></i>${n}`;
const PREFIX: Record<string, string> = { delivery: 'd', element: 'e', mod: 'm', when: 'w', what: 'x' };
const ELC: Record<ElementId, string> = { fire: '#ff9a52', frost: '#7fd8ff', lightning: '#a8b8ff', gravity: '#b394ff', poison: '#8ce03c', arcane: '#d98bff', gold: '#ffc93c' };
const AIM_WORDS: Record<TargetMode, string> = { auto: 'Best for this weapon', first: 'Furthest along', strong: 'Most health', air: 'Flying enemies' };

export type ForgeTab = 'delivery' | 'element' | 'mod' | 'trigger' | 'target';
export interface ForgeState {
  open: boolean; recipe: Recipe; target: { kind: 'blueprint'; index: number } | { kind: 'tower'; id: number };
  /** the open step; 'all' is the overview of a tower that stands */
  tab?: ForgeTab | 'all'; preview?: string | null;
  /** led step by step; `reach` is the furthest step so far */
  walk?: boolean; reach?: number;
  /** "All numbers" is open */ nums?: boolean;
  /** the part just seated, for its little drop into the ring */ just?: string;
  /** the recipes before each change, for Undo */ past?: Recipe[];
}
/** what each step asks; `first` is said once, the first time anyone gets there */
const STEP: Record<ForgeTab, { label: string; ask: string; first: string }> = {
  delivery: { label: 'Weapon', ask: 'How should it attack?', first: 'The weapon sets its range, its speed and how many enemies it hits.' },
  element: { label: 'Element', ask: 'What should it do to enemies?', first: 'Every hit burns, freezes, poisons or throws. Two elements on one road work together.' },
  mod: { label: 'Runes', ask: 'What makes it special?', first: 'Runes change the shot itself. You can leave slots empty and fill them later.' },
  trigger: { label: 'Bonus', ask: 'When should a bonus happen?', first: 'Costs gold once. After that it happens by itself and takes no mana.' },
  target: { label: 'Aim', ask: 'Who should it shoot first?', first: 'You can change this at any time from the tower itself.' },
};
const TABS = Object.keys(STEP) as ForgeTab[];

/** the steps this tower has. A Prism bends other towers' shots and never fires, so it has no bonus and no aim. The walk
 *  leaves aim out: a new tower uses its weapon's own, and the tower panel changes it */
export function forgeSteps(g: Game, r: Recipe, walk = false): ForgeTab[] {
  const met: Record<ForgeTab, boolean> = { delivery: true, element: true, mod: open(g, 'modifier'), trigger: open(g, 'bonus'), target: open(g, 'aim') }; // stages.ts
  return (r.delivery === 'prism' ? TABS.slice(0, 3) : walk ? TABS.slice(0, 4) : TABS).filter((t) => met[t]);
}
const settings = (g: Game) => g.meta.settings as Game['meta']['settings'] & { /** the Forge opens on the overview, without the walk */ forgeFree?: boolean; /** steps already explained */ forgeSeen?: string };

export function openForge(g: Game, target: ForgeState['target']): ForgeState {
  const base = target.kind === 'blueprint' ? g.run.blueprints[target.index] ?? g.run.blueprints[0] : g.world.towerById(target.id)!.recipe;
  const recipe = { ...base, mods: [...base.mods] };
  if (target.kind === 'blueprint' && !settings(g).forgeFree) return { open: true, recipe, target, tab: 'delivery', walk: true, reach: 0, preview: null };
  // a tower that stands opens where there is something to do: a rune just won, or an empty slot
  const news = [...g.unseen].some((k) => k.startsWith('mod:')), room = recipe.mods.length < slotCap(g, g.compile(recipe).slots) && ALL_MODS.some((m) => g.run.unlocked.has(partKey('mod', m)) && !recipe.mods.includes(m));
  return { open: true, recipe, target, tab: news || (room && target.kind === 'tower') ? 'mod' : 'all', walk: false, reach: 9, preview: null };
}

/** the recipe with one part changed, as a click on it would */
export function previewRecipe(g: Game, r: Recipe, key: string | null): Recipe | null {
  if (!key) return null;
  const [cat, id] = key.split(':');
  const n: Recipe = { ...r, mods: [...r.mods] };
  if (cat === 'unmod') { n.mods.splice(Number(id), 1); return n; }
  if (cat === 'delivery') n.delivery = id as Recipe['delivery'];
  if (cat === 'element') n.element = id as ElementId;
  if (cat === 'when') n.when = id as Recipe['when'];
  if (cat === 'what') { n.what = id as Recipe['what']; if (n.when === 'none') n.when = 'kill'; }
  if (cat === 'mod') { if (n.mods.length >= slotCap(g, g.compile(r).slots) || !mayTake(n.mods, id as ModId)) return null; n.mods.push(id as ModId); }
  return n;
}

/** what is marked on a step's parts: a rune just won, and the weapons that reach flyers when flyers come and nothing you
 *  have can hit them. What goes well together, or hits hardest, is for the player to find out, so it is never told */
export function suggest(g: Game, r: Recipe, tab: ForgeTab): Map<string, string> {
  const cats: [PartCat, readonly string[]][] = tab === 'target' ? [] : tab === 'trigger' ? [['when', ALL_WHEN], ['what', ALL_WHAT]] : [[tab, tab === 'delivery' ? ALL_DELIVERIES : tab === 'element' ? ALL_ELEMENTS : ALL_MODS]];
  const flyers = tab === 'delivery' && !!g.run.plan?.lanes?.some((l) => l.fliers > 0) && !g.world.towers.some((t) => recipeAir(t.recipe).level === 'yes')
    && ALL_DELIVERIES.some((d) => g.run.unlocked.has(partKey('delivery', d)) && partAir('delivery', d, r)?.level !== 'yes'); // a mark on every card says nothing
  const out = new Map<string, string>();
  for (const [cat, ids] of cats) for (const id of ids) {
    const key = partKey(cat, id); if (!g.run.unlocked.has(key)) continue;
    if (g.unseen.has(key) || g.fresh === key) out.set(key, 'New');
    else if (flyers && partAir('delivery', id, r)?.level === 'yes') out.set(key, 'Hits flyers');
  }
  return out;
}

const priceOf = (g: Game, f: ForgeState) => {
  if (f.target.kind === 'blueprint') return g.towerPrice(f.recipe);
  const t = g.world.towerById(f.target.id); return t ? g.reforgePrice(t, f.recipe) : 0;
};
/** only the aim differs, or nothing: that is free */
export const unchanged = (g: Game, f: ForgeState): boolean => { const t = f.target.kind === 'tower' ? g.world.towerById(f.target.id) : undefined; return !!t && JSON.stringify({ ...t.recipe, target: 0 }) === JSON.stringify({ ...f.recipe, target: 0 }); };

export function forgeHTML(g: Game, f: ForgeState): string {
  const r = f.recipe, compile = (x: Recipe) => g.compile(x), stats = compile(r), slots = slotCap(g, stats.slots), tower = f.target.kind === 'tower';
  const steps = forgeSteps(g, r, f.walk), tab: ForgeTab | 'all' = f.tab && (f.tab === 'all' || steps.includes(f.tab)) ? f.tab : steps[steps.length - 1];
  const at = tab === 'all' ? -1 : steps.indexOf(tab), reach = Math.max(at, f.walk ? f.reach ?? 0 : 9);
  const self = f.target.kind === 'tower' ? f.target.id : -1, cost = g.towerPrice(r, self), price = priceOf(g, f), el = r.element, aim = toAim(r.target), payIdx = payloadIndices(r);
  const has = (cat: PartCat, id: string) => g.run.unlocked.has(partKey(cat, id));

  // ---- the bench: the steps are rings on one molten channel, the tower stands over the fire
  const ring = (key: string, cls = '') => { const [c, id] = key.split(':'); return `<div class="ring ${cls} ${f.just === key ? 'in' : ''}" data-tip="part:${key}">${partTile(c, id, el)}</div>`; };
  const modSlots = () => Array.from({ length: Math.max(slots, r.mods.length) }, (_, i) => {
    const m = r.mods[i];
    if (!m) return '<div class="ring s"><span class="hole">+</span></div>';
    const dead = inertReason(r, m, stats);
    return `<div class="ring s full ${payIdx.includes(i) ? 'payload' : ''} ${dead ? 'dead' : ''} ${i >= slots ? 'over' : ''} ${f.just === `mod:${m}` && i === r.mods.length - 1 ? 'in' : ''}" ${tab === 'mod' ? `data-act="unmod" data-arg="${i}" data-prev="unmod:${i}"` : ''} data-tip="slot:${i}">${partTile('mod', m)}${i > 0 && tab === 'mod' ? `<span class="mv" data-act="modleft" data-arg="${i}" title="Move it one place to the left">‹</span>` : ''}${tab === 'mod' ? `<span class="rm">${icon('close')}</span>` : ''}${dead ? `<span class="x">${icon('warning')}</span>` : ''}</div>`;
  }).join('');
  const body: Record<ForgeTab, () => [string, string]> = {
    delivery: () => [ring(`delivery:${r.delivery}`), DELIVERIES[r.delivery].name],
    element: () => [ring(`element:${r.element}`) + (r.element2 ? `<div class="fg-graft" data-tip="part:element:${r.element2}">${icon('e-' + r.element2)}</div>` : ''), ELEMENT_WORD[r.element]],
    mod: () => [modSlots(), `${r.mods.length} of ${slots}`],
    trigger: () => [r.when === 'none' ? '<div class="ring"><span class="hole">+</span></div>' : ring(`when:${r.when}`, 's') + ring(`what:${r.what}`, 's'), r.when === 'none' ? 'None' : `${TRIGGER_WHAT[r.what].name} ${TRIGGER_WHEN[r.when].name.toLowerCase()}`],
    target: () => [`<div class="ring"><span class="art f-stone tm">${TARGET_MODES[aim].icon}</span></div>`, TARGET_MODES[aim].name],
  };
  const stage = (t: ForgeTab, i: number) => { const [b, name] = body[t](), later = i > reach;
    return `<div class="fg-stage ${tab === t ? 'on' : ''} ${later ? 'later' : ''}" data-act="forge-tab" data-arg="${t}" aria-label="Step ${i + 1}, ${STEP[t].label}: ${esc(name)}"><div class="fg-lbl"><i>${i + 1}</i>${STEP[t].label}</div><div class="fg-sockets">${b}</div><div class="fg-name">${later ? '&nbsp;' : esc(name)}</div></div>`; };
  const cols = steps.map((t) => ({ delivery: '118px', element: '118px', mod: slots > 1 ? 'minmax(292px, 1fr)' : '150px', trigger: '172px', target: '118px' }[t]));
  const pipe = `<div class="fg-bench ${steps.length < 4 ? 'few' : ''}" style="grid-template-columns:${[...cols.slice(0, 2), '176px', ...cols.slice(2)].join(' ')}">${steps.slice(0, 2).map(stage).join('')}<div class="fg-tower">${towerPic(r)}</div>${steps.slice(2).map((t, i) => stage(t, i + 2)).join('')}</div>`;

  // ---- the parts for the open step. Prices are what the part adds now; towerPrice alone knows the rules
  const tips = tab === 'all' ? new Map<string, string>() : suggest(g, r, tab);
  const plus = (key: string) => { const n = previewRecipe(g, r, key); if (!n) return ''; const d = g.towerPrice(n, self) - cost; return d ? coin(`${d > 0 ? '+' : '−'}${Math.abs(d)}`) : ''; };
  let no = 0; const num = () => (++no <= 9 ? ` data-no="${no}"><kbd>${no}</kbd>` : '>');
  const card = (cat: PartCat, id: string, sel: boolean, extra = '') => {
    const key = `${cat}:${id}`, p = partInfo(partKey(cat, id))!, air = partAir(cat, id, r), tip = tips.get(partKey(cat, id));
    const dead = cat === 'mod' ? inertReason({ ...r, mods: [...r.mods, id as ModId] }, id as ModId) : cat === 'when' ? whenInertReason({ ...r, when: id as Recipe['when'] }) : null;
    return `<div class="fg-card ${sel ? 'sel' : ''} ${dead ? 'dead' : ''} ${tip ? 'tipped' : ''}" data-act="pick" data-arg="${key}" data-tip="part:${key}" data-prev="${cat === 'mod' && sel ? `unmod:${r.mods.lastIndexOf(id as ModId)}` : key}" aria-pressed="${sel}"${num()}
      ${partTile(cat, id, el)}<span class="t"><b>${esc(p.name)}</b><small>${dead ? `${icon('warning')} No effect here` : esc(partTag(cat, id, r.delivery))}</small>${dead ? '' : `<span class="c">${cat === 'mod' && sel ? `<b class="isin">${icon('check')} In</b>` : plus(key)}${jobBadge(cat, id)}${air && air.level !== 'yes' && cat !== 'element' ? ` ${airBadge(air)}` : ''}</span>`}</span>${extra}${tip ? `<em class="fg-tip">${esc(tip)}</em>` : ''}</div>`;
  };
  const find = (cat: PartCat, ids: readonly string[]) => {
    const out = open(g, 'slots') ? ids.filter((id) => !has(cat, id)) : [];
    return out.length ? `<div class="fg-find">${icon('lock')} ${out.length} to find ${out.slice(0, 8).map((id) => `<span data-tip="part:${cat}:${id}">${icon(`${PREFIX[cat]}-${id}`)}</span>`).join('')}${out.length > 8 ? `and ${out.length - 8} more` : ''}</div>` : '';
  };
  const own = <T extends string>(cat: PartCat, ids: readonly T[]) => ids.filter((id) => has(cat, id));
  const grid = (b: string, cls = '') => `<div class="fg-scroll" data-keep="${tab}"><div class="fg-cards ${cls}">${b}</div></div>`;
  let cards = '';
  if (tab === 'delivery') { const o = own('delivery', ALL_DELIVERIES); cards = grid(o.map((d) => card('delivery', d, r.delivery === d)).join(''), o.length > 6 ? 'c4 mid' : '') + find('delivery', ALL_DELIVERIES); }
  if (tab === 'element') { const o = own('element', ALL_ELEMENTS); cards = grid(o.map((e) => card('element', e, r.element === e)).join(''), o.length > 6 ? 'c4 mid' : '') + find('element', ALL_ELEMENTS); }
  if (tab === 'mod') { // in order of the job they do; the colour behind the picture says which
    const mine = own('mod', ALL_MODS), count = (m: ModId) => r.mods.filter((x) => x === m).length;
    cards = grid(JOBS.map(([j]) => mine.filter((m) => MOD_JOB[m] === j).map((m) => card('mod', m, count(m) > 0, (count(m) > 1 ? `<span class="n">×${count(m)}</span>` : '') + (count(m) > 0 && previewRecipe(g, r, `mod:${m}`) ? `<button class="again" data-act="again" data-arg="mod:${m}" data-prev="mod:${m}" title="Put in a second ${esc(MODS[m].name)}">+1 ${plus(`mod:${m}`)}</button>` : ''))).join('')).join(''), mine.length > 9 ? 'c4' : '') + find('mod', ALL_MODS);
  }
  if (tab === 'trigger') { // first when, then what
    const whens = own('when', ALL_WHEN).map((w) => card('when', w, r.when === w)), whats = own('what', ALL_WHAT).map((w) => card('what', w, r.what === w && r.when !== 'none'));
    const wide = whens.length > 3 || r.when !== 'none' ? 'c4' : '';
    cards = `<div class="fg-scroll" data-keep="${tab}"><div class="fg-cards ${wide}">${whens.join('')}</div>${r.when === 'none' ? '' : `<div class="fg-sub">What should happen?</div><div class="fg-cards ${wide}">${whats.join('')}</div>`}</div>${r.when === 'none' ? find('when', ALL_WHEN) : find('what', ALL_WHAT)}`;
  }
  if (tab === 'target') cards = grid(ALL_TARGETS.map((m) => { const air = partAir('target', m); return `<div class="fg-card ${aim === m ? 'sel' : ''}" data-act="forge-target" data-arg="${m}" title="${esc(TARGET_MODES[m].blurb)}"${num()}<span class="art f-stone tm">${TARGET_MODES[m].icon}</span><span class="t"><b>${esc(TARGET_MODES[m].name)}</b><small>${AIM_WORDS[m]}${air && air.level !== 'yes' ? ` ${airBadge(air)}` : ''}</small></span></div>`; }).join(''), 'aim');
  if (tab === 'all') cards = grid(steps.map((t) => { const name = body[t]()[1], [c, id] = t === 'delivery' ? ['delivery', r.delivery] : t === 'element' ? ['element', r.element] : t === 'mod' ? ['mod', r.mods[0] ?? ''] : t === 'trigger' ? ['what', r.when === 'none' ? '' : r.what] : ['', ''];
    const pic = t === 'target' ? `<span class="art f-stone tm">${TARGET_MODES[aim].icon}</span>` : id ? partTile(c, id, el) : '<span class="art tm">+</span>';
    return `<div class="fg-card" data-act="forge-tab" data-arg="${t}"${num()}${pic}<span class="t"><small>${STEP[t].label}</small><b>${esc(t === 'mod' ? r.mods.map((m) => MODS[m].name).join(', ') || 'None yet' : name)}</b></span></div>`; }).join(''), 'all');

  // ---- the question, and what it means the first time
  const seen = (settings(g).forgeSeen ?? '').split(','), S = tab === 'all' ? null : STEP[tab];
  const note = tab === 'all' ? '' : tab === 'mod' ? (r.mods.includes('split') ? 'What comes after Fracture powers its copies, so the order matters.' : surchargeLine(r)) : '';
  const ask = S ? `<div class="fg-ask"><i>${at + 1}</i><b>${S.ask}</b>${f.walk && !seen.includes(tab) ? `<small>${S.first}</small>` : note ? `<small>${note}</small>` : ''}</div>` : '<div class="fg-ask"><b>What would you like to change?</b></div>';

  // ---- one orange button: the next step, and at the end the tower itself
  const next = f.walk && at >= 0 && at < steps.length - 1 ? steps[at + 1] : null, same = unchanged(g, f), poor = g.world.gold < price;
  const empty = (tab === 'mod' && !r.mods.length) || (tab === 'trigger' && r.when === 'none');
  const verb = tower ? 'Rebuild it' : poor ? 'Save it' : 'Build it';
  const save = (cls: string) => `<button class="btn ${cls}" data-act="forge-save" ${tower && poor ? 'disabled' : ''} title="${esc(g.copyLine(r))}">${same ? 'Done' : `${verb} ${poor ? `<span class="cant">${icon('lock')}${coin(price)}</span>` : coin(price)}`}</button>`;
  const go = next ? `${at >= 1 ? save('') : ''}<button class="btn primary" data-act="forge-next">${empty ? `Skip to ${STEP[next].label}` : `Next: ${STEP[next].label}`}</button>` : save('primary');
  const back = f.walk ? at > 0 : tab !== 'all';
  // a standing tower: what the new recipe has no use for
  const stands = f.target.kind === 'tower' ? g.world.towerById(f.target.id) : undefined, k = stands && g.keeps(stands, r);
  const lost = !k ? '' : [k.back.length ? `${k.back.map((id) => CORE_BY_ID[id].name).join(' and ')} ${k.back.length > 1 ? 'go' : 'goes'} back to your runes.` : '', k.gone.length ? `The tower loses ${k.gone.map((id) => SPEC_BY_ID[id].name).join(', ').replace(/, ([^,]*)$/, ' and $1')}. Then choose ${k.gone.length > 1 ? 'new paths' : 'a new path'}.` : ''].filter(Boolean).join(' ');
  return `<div class="panel"><button class="btn small close" data-act="forge-close" title="Close (Esc)" aria-label="Close">${icon('close')}</button>
    <div class="fg-head"><h1>${icon('forge')} The Arcane Forge</h1><span class="fg-target">${tower ? 'Changing a tower' : `Tower ${(f.target as { index: number }).index + 1}`}</span></div>
    ${pipe}
    <div class="fg-body"><div class="fg-pick">${ask}${cards}</div><div class="fg-out">${outHTML(g, f)}</div></div>
    <div class="btnrow forge-actions">${back ? `<button class="btn" data-act="forge-back">${f.walk ? 'Back' : 'All parts'}</button>` : ''}
      <span class="fg-help">${!lost && tab === 'mod' && r.mods.length ? 'Click a rune again to take it out.' : ''}</span>${lost ? `<span class="fg-loss" role="status">${icon('warning')} ${esc(lost)}</span>` : ''}${tower && poor && !same ? '<span class="fg-cost bad">Not enough gold</span>' : ''}${go}</div>
  </div>`;
}

/** the right side: what the tower does, three bars, and every number for those who want them. Until a new tower has its
 *  element there is only the picture and the bars: no name, tag or advice answers the question before it is asked */
function outHTML(g: Game, f: ForgeState): string {
  const r = f.recipe, compile = (x: Recipe) => g.compile(x);
  let key = f.preview ?? null, pr = previewRecipe(g, r, key);
  const twice = !pr && !!key && key.startsWith('mod:') && !mayTake(r.mods, key.slice(4) as ModId), full = !twice && !pr && !!key && key.startsWith('mod:') && r.mods.length >= slotCap(g, compile(r).slots);
  if (pr && JSON.stringify(pr) === JSON.stringify(r)) { pr = null; key = null; }
  const show = pr ?? r, ex = explain(show, compile), now = netStats(r, compile), next = pr ? netStats(pr, compile) : null, evo = evolutionOf(show), beam = show.delivery === 'beam';
  const num = (v: number) => (!isFinite(v) ? 'All' : v >= 1e4 ? `${(v / 1e3).toFixed(1)}k` : v >= 10 ? Math.round(v).toLocaleString() : (Math.round(v * 10) / 10).toString());
  const delta = (k: keyof NetStats, better: 1 | -1 = 1): [string, string] => {
    if (!next || !pr) return ['', ''];
    const a = now[k] as number, b = next[k] as number, d = b - a;
    if (Math.abs(d) < 0.005 * Math.max(1, Math.abs(a)) || (!isFinite(a) && !isFinite(b)) || ((k === 'hit' || k === 'rate') && (pr.delivery === 'beam') !== (r.delivery === 'beam'))) return ['', '']; // per hit against per second: no comparison
    return [(d > 0 ? 1 : -1) * better > 0 ? 'up' : 'down', isFinite(a) && isFinite(b) && a > 0 && b > 0 ? `<em>${d > 0 ? '▲' : '▼'} ${Math.round(Math.abs(d / a) * 100)}%</em>` : ''];
  };
  const bar = (label: string, k: 'dps' | 'rate' | 'range', colour: string, frac: (v: number) => number, text: string) => {
    const at = (v: number) => Math.max(0.02, Math.min(1, frac(v))).toFixed(3), [cls, d] = delta(k), v = (next ?? now)[k] as number;
    return `<span>${label}</span><i style="--v:${at(v)};--bc:${colour}">${cls ? `<u style="--v:${at(now[k] as number)}"></u>` : ''}</i><b class="${cls}">${text}${d}</b>`;
  };
  const S = next ?? now, prism = show.delivery === 'prism';
  const bars = prism ? '' : `<div class="fg-bars">${bar('Damage per second', 'dps', '#ff8a4a', (v) => Math.log10(1 + v) / 3.5, beam ? `${num(S.dps)} to ${num(S.dps * S.rampMax)}` : num(S.dps))}
    ${bar('Fire rate', 'rate', '#6fd6ff', (v) => (beam ? 1 : Math.sqrt(v / 25)), beam ? 'Always on' : rateText(S.rate))}${bar('Range', 'range', '#9bea72', (v) => v / 45, `${Math.round(S.range)} m`)}</div>`;
  const order: Record<string, number> = { warn: 0, combo: 1, mult: 2, hint: 3 };
  const calls = callouts(show, compile).filter((c) => c.kind !== 'evo').sort((a, b) => order[a.kind] - order[b.kind]); // the title names the evolution
  const call = (c: (typeof calls)[number]) => `<div class="fg-call ${c.kind}" ${c.kw ? `data-tip="kw:${c.kw}"` : ''}>${icon(c.icon)}<span><b>${esc(c.title)}</b> ${glossed(c.text)}</span></div>`;
  const name = key ? (() => { const [c, id] = key!.split(':'); return c === 'unmod' ? `Without ${MODS[r.mods[Number(id)]].name}` : `With ${partInfo(key!)?.name ?? id}`; })() : '';
  const badge = pr ? `<span class="fg-prev">${esc(name)}</span>` : twice ? '<span class="fg-prev full">Already in: a tower takes each rune once</span>' : full ? '<span class="fg-prev full">Slots are full: click one above to free it</span>' : '';
  const stat = (label: string, k: keyof NetStats, text: (v: number) => string, better: 1 | -1 = 1, tip = '') => { const [cls, d] = delta(k, better); return `<div class="fg-stat ${cls}" ${tip ? `data-tip="kw:${tip}"` : ''}><span>${label}</span><b>${text(S[k] as number)}${d}</b></div>`; };
  const all = !f.nums ? '' : `<div class="fg-stats">
      ${stat(beam ? 'Per second' : 'Per hit', 'hit', num)}${stat('Area', 'area', (v) => (v ? `${Math.round(v * 10) / 10} m` : 'Single'), 1, 'area')}${stat('Hit per shot', 'targets', num)}${stat('Critical', 'crit', (v) => `${Math.round(v * 100)}%`, 1, 'crit')}</div>
    <div class="fg-flow">${ex.flow.map((s, i) => `${i ? '<b class="fg-to">›</b>' : ''}<span class="fg-step ${s.kind}" ${s.kw ? `data-tip="kw:${s.kw}"` : ''}>${icon(s.icon)}${esc(s.label)}</span>`).join('')}</div>`;
  const most = f.nums ? 1 : calls[0]?.kind === 'hint' ? 1 : 2, more = calls.slice(most);
  if (f.walk && (f.reach ?? 0) < 2) return `<div class="fg-plain">${towerPic(show)}</div>${bars}`;
  return `<div class="fg-title">${evo ? `<span data-tip="evo:${evo.id}"><b class="evo">${esc(evo.name)}</b> <small>+25% damage</small></span>` : esc(DELIVERIES[show.delivery].name)}${badge}</div>
    <div class="fg-tags"><span style="color:${ELC[show.element]}">${icon('e-' + show.element)} ${ELEMENT_WORD[show.element]}${show.element2 ? ` + ${ELEMENT_WORD[show.element2]}` : ''}</span>${S.statuses.map((k) => (KEYWORDS[k] ? `<span class="kw" data-tip="kw:${k}">${esc(KEYWORDS[k].name)}</span>` : '')).join('')}</div>
    <div class="fg-sentence">${glossed(ex.sentence)}</div>${recipeAirLine(show, compile, (k) => g.run.unlocked.has(k))}${bars}${all}
    <div class="fg-calls">${calls.slice(0, most).map(call).join('')}${f.nums && more.length ? `<div class="fg-more" data-tip="calls:${more.map((c) => `${c.title}: ${c.text}`).join('|')}">+${more.length} more: ${esc(more.map((c) => c.title).join(', '))}</div>` : ''}</div>
    <div class="fg-links"><button data-act="forge-nums">${f.nums ? 'Fewer numbers' : 'All numbers'}</button><button data-act="forge-random">Surprise me</button>${r.mods.length ? '<button data-act="forge-clear">Clear runes</button>' : ''}${f.past?.length ? '<button data-act="forge-undo">Undo</button>' : ''}</div>`;
}

/** what a click or key does inside the Forge; false when it is not the Forge's. Saving and closing stay with ui.ts */
export function forgeAct(g: Game, f: ForgeState, act: string, arg: string): boolean {
  const steps = () => forgeSteps(g, f.recipe, f.walk), goTo = (t: ForgeTab | 'all') => { f.tab = t; f.preview = null; if (t !== 'all') f.reach = Math.max(f.reach ?? 0, steps().indexOf(t)); };
  const told = () => { const s = settings(g), t = f.tab; if (!f.walk || !t || t === 'all' || (s.forgeSeen ?? '').split(',').includes(t)) return; s.forgeSeen = [s.forgeSeen, t].filter(Boolean).join(','); saveMeta(g.meta); };
  const onward = () => { told(); if (!f.walk) { goTo('all'); return; } const s = steps(), i = s.indexOf(f.tab as ForgeTab); if (i < s.length - 1) goTo(s[i + 1]); };
  const keep = () => { (f.past ??= []).push({ ...f.recipe, mods: [...f.recipe.mods] }); };
  f.just = '';
  switch (act) {
    case 'forge-next': onward(); return true;
    case 'forge-back': { const s = steps(), i = s.indexOf(f.tab as ForgeTab); goTo(f.walk && i > 0 ? s[i - 1] : 'all'); return true; }
    case 'forge-tab': { const t = arg as ForgeTab; if (f.walk && steps().indexOf(t) > (f.reach ?? 0)) { f.walk = false; f.reach = 9; } goTo(t); return true; } // jumping ahead ends the walk
    case 'forge-target': f.recipe.target = arg as TargetMode; if (!f.walk) goTo('all'); return true;
    case 'forge-undo': { const was = f.past?.pop(); if (was) f.recipe = was; f.preview = null; return true; }
    case 'pick': case 'again': {
      const [cat, id] = arg.split(':'), at = cat === 'mod' && act === 'pick' ? f.recipe.mods.lastIndexOf(id as ModId) : -1;
      if (at >= 0) { keep(); f.recipe.mods.splice(at, 1); f.preview = null; return true; } // a chosen rune comes out again; its +1 puts in another
      const n = previewRecipe(g, f.recipe, arg);
      if (!n) { f.preview = arg; return true; } // the right side says the slots are full
      keep(); f.recipe = n; f.just = arg; f.preview = null;
      if (cat === 'delivery' || cat === 'element' || cat === 'what' || (cat === 'when' && id === 'none')) onward();
      return true;
    }
    case 'unmod': keep(); f.recipe.mods.splice(Number(arg), 1); f.preview = null; return true;
    case 'modleft': { keep(); const ms = f.recipe.mods, k = Number(arg); if (k > 0) [ms[k - 1], ms[k]] = [ms[k], ms[k - 1]]; return true; }
    case 'forge-clear': keep(); f.recipe.mods = []; return true;
    case 'forge-nums': f.nums = !f.nums; return true;
    case 'forge-random': { keep(); const n = randomRecipe(mulberry32((Math.random() * 1e9) | 0), g.run.unlocked, slotCap(g, g.compile(f.recipe).slots)); f.recipe = { ...n, element2: f.recipe.element2 }; return true; }
  }
  return false;
}
/** keys inside the Forge: a number picks a part, Enter is the orange button, Backspace goes back. The CSS selector to press */
export const forgeKey = (k: string): string | null => k >= '1' && k <= '9' && k.length === 1 ? `.fg-card[data-no="${k}"]` : k === 'enter' ? '.forge-actions .primary' : k === 'backspace' ? '[data-act="forge-back"]' : null;
