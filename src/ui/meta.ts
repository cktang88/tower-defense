// Meta-layer UI: Keystone choice, the Foundry (Masters, Keepsakes, runes, goals), the run recap on the
// defeat/victory screen, the quiet Chronicle log, rate-limited toasts and compact HUD notices.
// String rendering with data-act clicks, like ui.ts; ui.ts only hooks these in.
import './meta.css';
import { met } from '../game/stages';
import type { Game } from '../game/game';
import { CORE_BY_ID, type Core } from '../sim/cores';
import { RELIC_BY_ID, partInfo, metaCost, ALL_PART_IDS, CAT_LABEL, partCategory } from '../game/run';
import {
  prog, MASTERS, MASTER_BY_ID, KEEPSAKES, KEEPSAKE_BY_ID, dangerPick, keepsakeSlots,
  partKnown, sealedBy, chooseMaster, buyKeepsake, toggleKeepsake, keepsakeAvailable, nextGoals,
} from '../game/meta';
import { saveMeta } from '../game/run';
import { glossed } from './glossary';
import { goalsTabHTML, goalTip, handleGoalAct, goalsSeen, titleHTML } from './goals';
import { defaultBlueprints } from '../game/game';
import { OLD_START, SATCHELS } from '../game/satchels';
import type { ModId } from '../sim/components';
import { describeRecipe } from '../sim/recipe';
import { partTile, towerPic } from './art';
import { rewardCardsHTML, type RewardCard, type Tier } from './reward';

const icon = (name: string, cls = '') => `<i class="gi gi-${name}${cls ? ' ' + cls : ''}"></i>`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const stripGlyph = (t: string) => t.replace(/^[^\p{L}\p{N}'"(]+/u, '');
const RAR = ['Common', 'Rare', 'Epic', 'Legendary'];

export type FoundryTab = 'masters' | 'keepsakes' | 'runes' | 'goals';
export const metaState = { foundryTab: 'masters' as FoundryTab, /** what is open on each tab */ at: {} as Partial<Record<FoundryTab, string>> };

// ================================================================================== Keystones
const ksCard = (k: Core, i: number): RewardCard => ({
  tier: k.rarity as Tier, act: 'keystone', arg: i, name: k.name, ico: icon(k.ico), accent: k.color, fly: '#wavepanel',
  type: k.kind === 'law' ? 'Rules the whole run' : 'Goes into one tower', scene: 'rift',
  gain: k.blurb, price: k.price, extra: k.fitsText ? `<div class="mt-fits">${esc(k.fitsText)}</div>` : '',
});

export function keystoneModalHTML(g: Game): string {
  const r = g.run;
  if (!r?.keystoneOffer || r.phase !== 'build') return '';
  const cards = r.keystoneOffer.map((id, i) => CORE_BY_ID[id] ? ksCard(CORE_BY_ID[id], i) : null).filter((c): c is RewardCard => !!c);
  const more = r.keystoneFinds > 1 ? ` ${r.keystoneFinds - 1} more waiting.` : '';
  return `<div class="panel rw-panel" data-screen><h1>${icon('core')} A Keystone</h1>
    <p class="lore" style="text-align:center">Torn from a champion as it fell. Choose one. Some <b>go into one tower</b> (two per tower), others <b>rule the whole run</b>.${more}</p>
    ${rewardCardsHTML(cards, `k${r.wave}:${r.keystoneFinds}:${r.keystoneOffer.join(',')}`)}
    <div class="btnrow" style="justify-content:center"><button class="btn" data-act="stone">Decide later</button><button class="btn" data-act="keystone" data-arg="-1">${icon('essence')} Melt it for 6 Essence</button></div></div>`;
}

// ================================================================================== tooltips
export function metaTipHTML(g: Game, kind: string, id: string, tt: (ico: string, name: string, rar: number, type: string, body: string, foot?: string) => string): string {
  if (kind === 'ks') { const k = CORE_BY_ID[id]; if (!k) return ''; return tt(icon(k.ico), k.name, k.rarity, `Keystone, ${k.kind === 'law' ? 'rules the whole run' : 'goes into one tower'} · ${RAR[k.rarity]}`, `${esc(k.blurb)}<br><span style="color:#ff9a8a">${esc(k.price)}</span>`, k.fitsText ?? ''); }
  const gt = goalTip(g.meta, kind, id);
  if (gt) return tt(gt.ico, gt.name, 1, gt.type, gt.body);
  if (kind === 'laws') return tt(icon('r-recursion'), 'Rules of this run', 2, 'Change every tower', g.run.laws.map((l) => `<b>${esc(CORE_BY_ID[l].name)}</b>: ${esc(CORE_BY_ID[l].blurb)} <span style="color:#ff9a8a">${esc(CORE_BY_ID[l].price)}</span>`).join('<br>'));
  if (kind === 'relics') return tt(icon('r-whetstone'), 'Relics', 1, `${g.run.relics.length} carried`, g.run.relics.map((x) => `<b>${esc(RELIC_BY_ID[x]?.name ?? x)}</b>: ${esc(RELIC_BY_ID[x]?.blurb ?? '')}`).join('<br>'));
  return '';
}

// ================================================================================== Chronicle (quiet log)
export function chronicleHTML(g: Game): string {
  const r = g.run;
  if (!r) return '';
  const rows = r.log.slice(-14).reverse().map((e) => `<div class="mt-log ${e.kind}"><small>W${e.t}</small> ${esc(stripGlyph(e.text))}</div>`).join('');
  return `<div class="pop slab">${rows || '<i class="lore">Nothing yet.</i>'}</div>`;
}

// ================================================================================== menu
export function menuLoadoutHTML(g: Game): string {
  const p = prog(g.meta), m = MASTER_BY_ID[p.master] ?? MASTERS[0];
  const danger = dangerPick(g.meta);
  const ks = p.equipped.map((k) => KEEPSAKE_BY_ID[k]?.name).filter(Boolean).join(', ');
  return `<div class="mt-loadout" data-act="screen" data-arg="foundry" title="Change in The Foundry">${icon(m.ico)} <span><b style="color:${m.color}">${esc(m.name)}</b>${titleHTML(g.meta)}${danger ? ` · Danger ${danger}` : ''}${ks ? ` · ${esc(ks)}` : ''}</span></div>`;
}

// ================================================================================== the Foundry
interface Ware { id: string; name: string; pic: string; field?: string; sub: string; body: string; state: 'on' | 'own' | 'buy' | 'locked'; act?: string; button?: string; poor?: boolean; mark?: string }
const art = (ico: string, colour: string) => `<span class="art" style="--f:color-mix(in srgb, ${colour} 62%, #20242a);--f2:color-mix(in srgb, ${colour} 22%, #0d0f12);--e:${colour}">${icon(ico)}</span>`;

/** what owning a part is worth. With satchels a bought rune is one to choose from at the start, no longer there every time */
const starts = (key: string, own: boolean) => !SATCHELS.on || !key.startsWith('mod:') ? own ? 'You start every run with it.' : 'Buy it to start every run with it.'
  : OLD_START.includes(key.slice(4) as ModId) ? 'It can lie in a satchel at the start, or come as a reward.'
  : own ? 'You can add it to your satchel when a siege begins. It also comes up more often in rewards.' : 'Buy it, and you can add it to your satchel when a siege begins. It also comes up more often in rewards.';

/** everything the Foundry offers, as one kind of thing: a picture, what it does, and the one button it has */
function wares(g: Game, tab: FoundryTab): Ware[] {
  const m = g.meta, p = prog(m), lock = (key: string) => `<p class="fd-lock">${icon('lock')} <span>Goal: ${esc(sealedBy(key) ?? '')}</span></p>`;
  const price = (cost: number) => ({ button: `Buy for ${cost} Essence`, poor: m.essence < cost, mark: `${cost}` });
  if (tab === 'masters') return MASTERS.map((x) => { const own = p.masters.includes(x.id), on = p.master === x.id;
    return { id: x.id, name: x.name, pic: art(x.ico, x.color), sub: x.title, state: on ? 'on' : own ? 'own' : 'locked', act: 'master', button: `Play as ${x.name}`,
      body: `<div class="fd-rack">${(x.blueprints ?? defaultBlueprints()).map((b) => `<span class="art f-${b.element}" title="${esc(describeRecipe(b))}">${towerPic(b)}</span>`).join('')}</div><p>${glossed(x.rule)}</p>${own ? '' : lock(x.id)}` }; });
  if (tab === 'keepsakes') return KEEPSAKES.map((k) => { const own = p.keepsakes.includes(k.id), on = p.equipped.includes(k.id), can = keepsakeAvailable(m, k.id);
    return { id: k.id, name: k.name, pic: art(k.ico, '#3fa9a0'), sub: 'Keepsake', state: on ? 'on' : own ? 'own' : can ? 'buy' : 'locked', act: own ? 'keepsake' : 'buykeepsake', body: `<p>${glossed(k.blurb)}</p>${own || can ? '' : lock(k.id)}`, ...(own ? { button: on ? 'Leave it here' : 'Take it along' } : price(k.cost)) }; });
  return ALL_PART_IDS.map((k) => { const x = partInfo(k)!, [c, id] = k.split(':'), own = m.unlocked.includes(k), can = partKnown(m, k);
    return { id: k, name: x.name, pic: partTile(c, id), sub: `${CAT_LABEL[partCategory(k)]} rune, ${RAR[x.rarity].toLowerCase()}`, state: own ? 'own' : can ? 'buy' : 'locked', act: 'meta', body: `<p>${glossed(x.blurb)}</p>${own ? `<p class="fd-own">${starts(k, true)}</p>` : can ? `<p>${starts(k, false)}</p>` : lock(k)}`, ...(own ? { button: '' } : price(metaCost(k))) }; });
}

/** the first shelf with something the Essence at hand can buy; none: undefined */
export const spendTab = (g: Game): FoundryTab | undefined => (['keepsakes', 'runes'] as const).find((t) => wares(g, t).some((x) => x.state === 'buy' && !x.poor));

export function foundryHTML(g: Game): string {
  const m = g.meta, p = prog(m), tab = metaState.foundryTab;
  const TABS: Record<FoundryTab, string> = { masters: 'Masters', keepsakes: 'Keepsakes', runes: 'Starting runes', goals: 'Goals' };
  const nav = (Object.keys(TABS) as FoundryTab[]).filter((t) => t !== 'goals' || met(g.meta, 'goals')).map((t) => `<button class="${tab === t ? 'on' : ''}" data-act="ftab" data-arg="${t}">${TABS[t]}</button>`).join('');
  const close = `<button class="btn small close" data-act="screen" data-arg="menu" title="Back (Esc)">${icon('close')}</button>`;
const side = `<div class="cx-nav"><h1>Foundry</h1>${nav}<p class="fd-purse">${icon('essence')} <b>${m.essence}</b> Essence</p></div>`;
  if (tab === 'goals') return `<div class="panel codex foundry" data-screen>${close}${side}${goalsTabHTML(g)}</div>`;
  // the first visits show what can be had: what is locked comes with the Goals, and what is for sale stands first
  const all = wares(g, tab), list = met(m, 'goals') ? all : all.filter((x) => x.state !== 'locked').sort((a, b) => Number(b.state === 'buy') - Number(a.state === 'buy')), at = list.find((x) => x.id === metaState.at[tab]) ?? list.find((x) => x.state === 'on') ?? list.find((x) => x.state === 'buy' && !x.poor) ?? list[0];
  const note = tab === 'masters' ? 'How your next run starts.' : tab === 'keepsakes' ? `Take ${keepsakeSlots(m) === 1 ? 'one' : 'two'} into a run.` : SATCHELS.on ? 'One of your runes goes into your satchel.' : 'Runes you own from the first wave.';
  const tile = (x: Ware) => `<button class="cx-tile st-${x.state} ${x === at ? 'on' : ''}" data-act="fpick" data-arg="${esc(x.id)}">${x.pic}<span>${esc(x.name.replace(/^The /, ''))}</span>${x.state === 'on' ? `<em class="fd-on">${icon('check')}</em>` : x.state === 'locked' ? `<em>${icon('lock')}</em>` : x.state === 'buy' ? `<em class="fd-cost ${x.poor ? 'poor' : ''}">${icon('essence')}${x.mark}</em>` : ''}</button>`;
  const press = at.state === 'locked' || !at.button ? '' : at.state === 'on' && tab === 'masters' ? `<p class="fd-chosen">${icon('check')} Chosen for your next run</p>`
    : `<button class="btn ${at.state === 'on' ? '' : 'primary'} ${at.state === 'buy' && at.poor ? 'disabled' : ''}" data-act="${at.act}" data-arg="${esc(at.id)}">${at.button}</button>${at.state === 'buy' && at.poor ? `<p class="fd-poor">You have ${m.essence}.</p>` : ''}`;
  return `<div class="panel codex foundry" data-screen>${close}
    ${side}
    <div class="cx-list ${tab === 'runes' ? '' : 'big'}"><h3>${note}</h3>${list.map(tile).join('')}</div>
    <div class="cx-one"><div class="cx-pic ${at.state === 'locked' ? 'dim' : ''}">${at.pic}</div><h2>${esc(at.name)}</h2><small>${esc(at.sub)}</small>${at.body}<div class="fd-do">${press}</div></div></div>`;
}

// ================================================================================== clicks
/** handles meta-layer data-act values; returns false if the act is not ours */
export function handleMetaAct(g: Game, act: string, arg: string): boolean {
  const m = g.meta;
  if (handleGoalAct(m, act, arg)) { saveMeta(m); return true; }
  switch (act) {
    case 'keystone': g.chooseKeystone(Number(arg)); return true;
    case 'ftab': if (metaState.foundryTab === 'goals' && arg !== 'goals' && goalsSeen(m)) saveMeta(m); metaState.foundryTab = arg as FoundryTab; return true;
    case 'fpick': metaState.at[metaState.foundryTab] = arg; return true;
    case 'master': chooseMaster(m, arg); break;
    case 'buykeepsake': buyKeepsake(m, arg); break;
    case 'keepsake': toggleKeepsake(m, arg); break;
    default: return false;
  }
  saveMeta(m);
  return true;
}

export { nextGoals };
