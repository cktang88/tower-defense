// Meta-layer UI: Keystone choice, the Foundry (Masters, Keepsakes, Pacts, runes, goals), the run recap on the
// defeat/victory screen, the quiet Chronicle log, rate-limited toasts and compact HUD notices.
// String rendering with data-act clicks, like ui.ts; ui.ts only hooks these in.
import './meta.css';
import type { Game } from '../game/game';
import { CORES, CORE_BY_ID, type Core } from '../sim/cores';
import { RELIC_BY_ID, partInfo, metaCost, ALL_PART_IDS, CAT_LABEL, partCategory } from '../game/run';
import {
  prog, MASTERS, MASTER_BY_ID, PACTS, PACT_BY_ID, KEEPSAKES, KEEPSAKE_BY_ID, LORE, heatOf, HEAT_ESSENCE, keepsakeSlots,
  pactsOpen, partKnown, sealedBy, keystonePool, chooseMaster, togglePact, buyKeepsake, toggleKeepsake, keepsakeAvailable, nextGoals,
} from '../game/meta';
import { saveMeta } from '../game/run';
import { gloss, glossed } from './glossary';
import { goalsTabHTML, goalsEarnedHTML, goalTip, handleGoalAct, goalsSeen, pagesHTML, titleHTML } from './goals';
import { rewardCardsHTML, type RewardCard, type Tier } from './reward';

const icon = (name: string, cls = '') => `<i class="gi gi-${name}${cls ? ' ' + cls : ''}"></i>`;
const PART_PREFIX: Record<string, string> = { delivery: 'd', element: 'e', mod: 'm', when: 'w', what: 'x' };
const partIcon = (key: string) => { const [c, id] = key.split(':'); return icon(`${PART_PREFIX[c]}-${id}`); };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const stripGlyph = (t: string) => t.replace(/^[^\p{L}\p{N}'"(]+/u, '');
const TOAST_ICON: Record<string, string> = { good: 'check', bad: 'warning', epic: 'evolution' };
const RAR = ['Common', 'Rare', 'Epic', 'Legendary'];

export type FoundryTab = 'masters' | 'keepsakes' | 'pacts' | 'runes' | 'goals';
export const metaState = { foundryTab: 'masters' as FoundryTab, chronicle: false };

// ================================================================================== toasts and HUD notices
export function toastsHTML(g: Game, now: number): string {
  return g.notifier.pump(now).map((t) =>
    `<div class="toast ${t.kind}">${TOAST_ICON[t.kind] ? icon(TOAST_ICON[t.kind]) : ''}${glossed(stripGlyph(t.text))}${t.count > 1 ? ` <b class="mt-x">×${t.count}</b>` : ''}</div>`).join('');
}

/** one chip per kind of notice instead of one per relic: relics and laws fold into counters with tooltips */
export function noticeChipsHTML(g: Game): string {
  const r = g.run;
  const ksN = Object.values(r.cores ?? {}).reduce((a, b) => a + b, 0);
  const offer = r.keystoneOffer ? `<span class="chip pulse remind" style="color:#ffcf5a" title="A Keystone choice is waiting">${icon('core')} Keystone: choose one</span>`
    : r.keystoneFinds > 0 ? `<span class="chip remind" style="color:#ffcf5a" title="You will choose after the wave">${icon('core')} ${r.keystoneFinds} Keystone${r.keystoneFinds > 1 ? 's' : ''} found</span>` : '';
  const sock = ksN ? `<button class="chip remind" style="color:#ffcf5a" data-act="satchel" title="Open your runes and pick a tower for them">${icon('core')} ${ksN} Keystone${ksN > 1 ? 's' : ''} to place</button>` : '';
  const laws = r.laws.length ? `<span class="chip" style="color:#ffb3f7" data-tip="laws:">${icon('r-recursion')} ${r.laws.length} rule${r.laws.length > 1 ? 's' : ''}</span>` : '';
  const rel = r.relics.length ? `<span class="chip relic" style="color:var(--gold-hi)" data-tip="relics:">${icon('r-' + r.relics[r.relics.length - 1])} ${r.relics.length} relic${r.relics.length > 1 ? 's' : ''}</span>` : '';
  return offer + sock + laws + rel;
}

// ================================================================================== Keystones
const ksCard = (k: Core, i: number): RewardCard => ({
  tier: k.rarity as Tier, act: 'keystone', arg: i, name: k.name, ico: icon(k.ico), accent: k.color, fly: '#adapt',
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
    <div class="btnrow" style="justify-content:center"><button class="btn" data-act="keystone" data-arg="-1">${icon('essence')} Melt it for 6 Essence</button></div></div>`;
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
  const open = metaState.chronicle;
  const rows = open ? r.log.slice(-14).reverse().map((e) => `<div class="mt-log ${e.kind}"><small>W${e.t}</small> ${esc(stripGlyph(e.text))}</div>`).join('') : '';
  return `<button class="tog ${open ? 'on' : ''}" data-act="chronicle" data-tip="bar:chronicle" aria-label="Chronicle">${icon('codex')}</button>${open ? `<div class="pop slab">${rows || '<i class="lore">Nothing yet.</i>'}</div>` : ''}`;
}

// ================================================================================== menu
export function menuLoadoutHTML(g: Game): string {
  const p = prog(g.meta), m = MASTER_BY_ID[p.master] ?? MASTERS[0];
  const heat = heatOf(p.pacts);
  const ks = p.equipped.map((k) => KEEPSAKE_BY_ID[k]?.name).filter(Boolean).join(', ');
  return `<div class="mt-loadout" data-act="screen" data-arg="foundry" title="Change in The Foundry">${icon(m.ico)} <span><b style="color:${m.color}">${esc(m.name)}</b>${titleHTML(g.meta)}${heat ? ` · Danger ${heat}` : ''}${ks ? ` · ${esc(ks)}` : ''}</span></div>`;
}

// ================================================================================== the Foundry
export function foundryHTML(g: Game): string {
  const m = g.meta, p = prog(m), tab = metaState.foundryTab;
  const tabs = (['masters', 'keepsakes', 'pacts', 'runes', 'goals'] as FoundryTab[]).map((t) => `<button class="btn small ${tab === t ? 'on' : ''}" data-act="ftab" data-arg="${t}">${{ masters: 'Masters', keepsakes: 'Keepsakes', pacts: 'Pacts of Ruin', runes: 'Starting runes', goals: 'Goals' }[t]}</button>`).join('');
  let body = '', intro = '';
  const goalFor = (key: string) => { return esc(sealedBy(key) ?? 'Locked'); };
  if (tab === 'masters') {
    intro = 'A Master is a different way to start: its own runes, blueprints, a rule and a ban. Unlocked by Goals, never bought.';
    body = `<div class="mt-grid">${MASTERS.map((ms) => {
      const own = p.masters.includes(ms.id), sel = p.master === ms.id;
      return `<div class="mt-item ${own ? '' : 'locked'} ${sel ? 'sel' : ''}" data-act="${own ? 'master' : ''}" data-arg="${ms.id}">
        <div class="mt-ico" style="color:${ms.color}">${icon(own ? ms.ico : 'lock')}</div>
        <div><b>${esc(ms.name)}</b>${sel ? ` <em>${icon('check')} chosen</em>` : ''}<br><small class="mt-sub">${esc(ms.title)}</small>
        <p>${own ? glossed(ms.rule) : `<span class="mt-lock">${icon('lock')} ${goalFor(ms.id)}</span>`}</p></div></div>`;
    }).join('')}</div>`;
  }
  if (tab === 'keepsakes') {
    const slots = keepsakeSlots(m);
    intro = `Keepsakes change the rules of a run, not its numbers. Buy them with Essence; take ${slots === 1 ? 'one' : 'two'} into each run (${p.equipped.length}/${slots} chosen).`;
    body = `<div class="mt-grid">${KEEPSAKES.map((k) => {
      const own = p.keepsakes.includes(k.id), on = p.equipped.includes(k.id), avail = keepsakeAvailable(m, k.id);
      const act = own ? 'keepsake' : avail ? 'buykeepsake' : '';
      const foot = own ? (on ? `${icon('check')} chosen` : 'click to choose') : avail ? `${k.cost} ${icon('essence')}` : `${icon('lock')} ${goalFor(k.id)}`;
      return `<div class="mt-item ${own ? '' : avail ? 'shop' : 'locked'} ${on ? 'sel' : ''} ${!own && avail && m.essence < k.cost ? 'poor' : ''}" data-act="${act}" data-arg="${k.id}">
        <div class="mt-ico">${icon(k.ico)}</div><div><b>${esc(k.name)}</b><p>${glossed(k.blurb)}</p><small class="mt-foot">${foot}</small></div></div>`;
    }).join('')}</div>`;
  }
  if (tab === 'pacts') {
    const heat = heatOf(p.pacts);
    intro = pactsOpen(m) ? `Choose any Pacts for your next run. Each point of Danger adds ${Math.round(HEAT_ESSENCE * 100)}% Essence, and some Goals need Danger. Danger now <b>${heat}</b> (×${(1 + HEAT_ESSENCE * heat).toFixed(2)} Essence).`
      : `${icon('lock')} The Pact board opens once you slay a Warlord (Goal: Warlord’s Bane I).`;
    body = `<div class="mt-grid">${PACTS.map((pc) => { const on = p.pacts.includes(pc.id); return `<div class="mt-item ${pactsOpen(m) ? '' : 'locked'} ${on ? 'sel' : ''}" data-act="${pactsOpen(m) ? 'pact' : ''}" data-arg="${pc.id}">
      <div class="mt-ico">${icon(pc.ico)}</div><div><b>${esc(pc.name)}</b> <em class="mt-heat">${'◆'.repeat(pc.heat)}</em><p>${glossed(pc.blurb)}</p>${on ? `<small class="mt-foot">${icon('check')} sworn</small>` : ''}</div></div>`; }).join('')}</div>`;
  }
  if (tab === 'runes') {
    intro = `Spend Essence (${icon('essence')} ${m.essence}) to own runes from the first wave of every run. Sealed runes must first be unsealed by a Goal; until then they never appear as rewards.`;
    body = `<div class="meta-grid">${ALL_PART_IDS.map((k) => {
      const pi = partInfo(k)!, owned = m.unlocked.includes(k), known = partKnown(m, k), cost = metaCost(k);
      return `<div class="rune r${pi.rarity} ${owned ? 'sel' : ''} ${known ? '' : 'locked'}" data-act="${owned || !known ? '' : 'meta'}" data-arg="${k}" data-tip="part:${k}">
        <span class="g">${partIcon(k)}</span><span>${esc(pi.name)}<br><small style="color:var(--txt2)">${known ? CAT_LABEL[partCategory(k)] : esc(sealedBy(k)?.split(':')[0] ?? 'Sealed')}</small></span>
        <span class="c">${owned ? icon('check') : known ? `${cost} ${icon('essence')}` : icon('lock')}</span></div>`;
    }).join('')}</div>`;
  }
  if (tab === 'goals') { body = goalsTabHTML(g); }
  return `<div class="panel" data-screen style="width:${tab === 'goals' ? 1250 : 940}px"><button class="btn small close" data-act="screen" data-arg="menu" title="Back (Esc)">${icon('close')}</button>
    <h1>${icon('foundry')} The Foundry <small class="mt-ess">${icon('essence')} ${m.essence}</small></h1>
    <div class="tabs">${tabs}</div>
    ${intro ? `<p class="lore" style="text-align:center">${gloss(intro)}</p>` : ''}${body}</div>`;
}

// ================================================================================== run recap (defeat / victory)
export function recapHTML(g: Game): string {
  const r = g.run, rc = r.recap;
  if (!rc) return '';
  const m = MASTER_BY_ID[r.master];
  const lore = rc.lore ? `<div class="mt-lore"><b>${esc(rc.lore.title)}</b><p class="lore">${esc(rc.lore.text)}</p></div>` : '';
  const ks = r.keystonesTaken ? ` · ${r.keystonesTaken} Keystone${r.keystonesTaken > 1 ? 's' : ''}` : '';
  return `<div class="mt-recap">
    <h3>The Foundry remembers</h3>
    <div class="mt-sum">${icon('essence')} <b>+${rc.essence}</b> Essence${rc.heat ? ` (Danger ${rc.heat}: ×${(1 + HEAT_ESSENCE * rc.heat).toFixed(2)})` : ''} · ${esc(m?.name ?? '')}${ks} · Total ${icon('essence')} ${g.meta.essence}</div>
    ${goalsEarnedHTML(g.meta, rc)}${lore}</div>`;
}

// ================================================================================== codex tabs
export const META_CODEX_TABS = ['keystones', 'masters', 'chronicle', 'tales'] as const;
export function codexBodyHTML(g: Game, tab: string): string {
  const m = g.meta, p = prog(m);
  if (tab === 'keystones') {
    const pool = keystonePool(m);
    return CORES.map((k) => {
      const seen = p.seenKeystones.includes(k.id), inPool = pool.includes(k.id);
      if (!seen) return `<div class="codex-item unknown"><b>${icon('lock')} ???</b> <small>${k.kind === 'law' ? 'Rules the whole run' : 'Goes into one tower'}</small><br><span class="lore">${inPool ? 'Can appear. Not found yet.' : `Sealed: ${esc(sealedBy(k.id)?.split(':')[0] ?? '')}`}</span></div>`;
      return `<div class="codex-item"><b>${icon(k.ico)} ${esc(k.name)}</b> <small>${k.kind === 'law' ? 'Rules the whole run' : 'Goes into one tower'} · ${RAR[k.rarity]}</small><br>${glossed(k.blurb)}<br><small style="color:#ff9a8a">${glossed(k.price)}</small></div>`;
    }).join('');
  }
  if (tab === 'masters') return MASTERS.map((ms) => { const own = p.masters.includes(ms.id); return `<div class="codex-item ${own ? '' : 'unknown'}"><b>${icon(own ? ms.ico : 'lock')} ${esc(ms.name)}</b> <small>${esc(ms.title)}</small><br>${own ? glossed(ms.rule) : `<span class="lore">${esc(sealedBy(ms.id) ?? '')}</span>`}</div>`; }).join('');
  if (tab === 'tales') return pagesHTML(m);
  if (tab === 'chronicle') return LORE.map((l, i) => i < p.lore ? `<div class="codex-item"><b>${icon('codex')} ${esc(l.title)}</b><br><span class="lore">${esc(l.text)}</span></div>` : `<div class="codex-item unknown"><b>${icon('lock')} ${esc(l.title.split('·')[0])}· ???</b><br><span class="lore">${i === LORE.length - 1 ? 'Win a run to read the last page.' : 'One page is revealed each time a run ends.'}</span></div>`).join('');
  return '';
}

// ================================================================================== clicks
/** handles meta-layer data-act values; returns false if the act is not ours */
export function handleMetaAct(g: Game, act: string, arg: string): boolean {
  const m = g.meta;
  if (handleGoalAct(m, act, arg)) { saveMeta(m); return true; }
  switch (act) {
    case 'keystone': g.chooseKeystone(Number(arg)); return true;
    case 'chronicle': metaState.chronicle = !metaState.chronicle; return true;
    case 'ftab': if (metaState.foundryTab === 'goals' && arg !== 'goals' && goalsSeen(m)) saveMeta(m); metaState.foundryTab = arg as FoundryTab; return true;
    case 'master': chooseMaster(m, arg); break;
    case 'pact': togglePact(m, arg); break;
    case 'buykeepsake': buyKeepsake(m, arg); break;
    case 'keepsake': toggleKeepsake(m, arg); break;
    default: return false;
  }
  saveMeta(m);
  return true;
}

export { nextGoals, PACT_BY_ID };
