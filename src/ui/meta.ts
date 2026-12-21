// Meta-layer UI: Keystone choice, the Foundry (Masters, Keepsakes, Pacts, runes, goals), the run recap on the
// defeat/victory screen, the quiet Chronicle log, rate-limited toasts and compact HUD notices.
// String rendering with data-act clicks, like ui.ts; ui.ts only hooks these in.
import './meta.css';
import type { Game } from '../game/game';
import type { Tower } from '../sim/types';
import { CORES, CORE_BY_ID, CORE_SLOTS, type Core } from '../sim/cores';
import { RELIC_BY_ID, partInfo, metaCost, ALL_PART_IDS, CAT_LABEL, partCategory } from '../game/run';
import {
  prog, MASTERS, MASTER_BY_ID, PACTS, PACT_BY_ID, KEEPSAKES, KEEPSAKE_BY_ID, GOALS, LORE, heatOf, HEAT_ESSENCE, keepsakeSlots,
  pactsOpen, partKnown, sealedBy, rewardText, keystonePool, chooseMaster, togglePact, buyKeepsake, toggleKeepsake, keepsakeAvailable, nextGoals,
} from '../game/meta';
import { saveMeta } from '../game/run';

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
    `<div class="toast ${t.kind}">${TOAST_ICON[t.kind] ? icon(TOAST_ICON[t.kind]) : ''}${esc(stripGlyph(t.text))}${t.count > 1 ? ` <b class="mt-x">×${t.count}</b>` : ''}</div>`).join('');
}

/** one chip per kind of notice instead of one per relic: relics and laws fold into counters with tooltips */
export function noticeChipsHTML(g: Game): string {
  const r = g.run;
  const ksN = Object.values(r.cores ?? {}).reduce((a, b) => a + b, 0);
  const offer = r.keystoneOffer ? `<span class="chip pulse remind" style="color:#ffcf5a" title="A Keystone choice is waiting">${icon('core')} Keystone: choose one</span>`
    : r.keystoneFinds > 0 ? `<span class="chip remind" style="color:#ffcf5a" title="You will choose after the wave">${icon('core')} ${r.keystoneFinds} Keystone${r.keystoneFinds > 1 ? 's' : ''} found</span>` : '';
  const sock = ksN ? `<span class="chip remind" style="color:#ffcf5a" title="Select a tower to socket it">${icon('core')} ${ksN} to socket</span>` : '';
  const laws = r.laws.length ? `<span class="chip" style="color:#ffb3f7" data-tip="laws:">${icon('r-recursion')} ${r.laws.length} Law${r.laws.length > 1 ? 's' : ''}</span>` : '';
  const rel = r.relics.length ? `<span class="chip relic" style="color:var(--gold-hi)" data-tip="relics:">${icon('r-' + r.relics[r.relics.length - 1])} ${r.relics.length} relic${r.relics.length > 1 ? 's' : ''}</span>` : '';
  return offer + sock + laws + rel;
}

// ================================================================================== Keystones
const kindLabel = (k: Core) => k.kind === 'law' ? 'LAW · BINDS THE RUN' : 'SOCKET · ONE TOWER';
const ksCard = (k: Core, i: number) => `<div class="card mt-ks r${k.rarity} ${k.kind}" data-act="keystone" data-arg="${i}">
  <div class="kind">${kindLabel(k)}</div><div class="big">${icon(k.ico)}</div>
  <h3 style="color:${k.color}">${esc(k.name)}</h3>
  <p>${esc(k.blurb)}</p>
  <div class="mt-price">${icon('warning')} ${esc(k.price)}</div>
  ${k.fitsText ? `<div class="mt-fits">${esc(k.fitsText)}</div>` : ''}
  <div class="rar rar${k.rarity}">${RAR[k.rarity]}</div><div class="keyhint">${i + 1}</div></div>`;

export function keystoneModalHTML(g: Game): string {
  const r = g.run;
  if (!r?.keystoneOffer || r.phase !== 'build') return '';
  const cards = r.keystoneOffer.map((id, i) => CORE_BY_ID[id] ? ksCard(CORE_BY_ID[id], i) : '').join('');
  const more = r.keystoneFinds > 1 ? ` ${r.keystoneFinds - 1} more waiting.` : '';
  return `<div class="panel" data-screen style="width:860px"><h1>${icon('core')} A Keystone Rune</h1>
    <p class="lore" style="text-align:center">Torn from a champion as it fell. Choose one: <b>Sockets</b> reshape one tower (two per tower), <b>Laws</b> bind the whole run.${more}</p>
    <div class="cards">${cards}</div>
    <div class="btnrow" style="justify-content:center"><button class="btn" data-act="keystone" data-arg="-1">${icon('essence')} Melt it for 6 Essence</button></div></div>`;
}

/** the two Keystone sockets in the tower panel, with the satchel to socket from */
export function socketsHTML(g: Game, t: Tower): string {
  const r = g.run;
  const have = (t.cores ?? []).map((id) => CORE_BY_ID[id]).filter(Boolean);
  const slots = Array.from({ length: CORE_SLOTS }, (_, k) => have[k]
    ? `<span class="core-slot full" data-tip="ks:${have[k].id}">${icon(have[k].ico)}</span>`
    : '<span class="core-slot" title="Empty Keystone socket"></span>').join('');
  const inv = have.length < CORE_SLOTS ? CORES.filter((c) => c.kind === 'socket' && (r.cores[c.id] ?? 0) > 0).map((c) => {
    const ok = !c.fits || c.fits(t.recipe);
    return `<button class="core-btn ${ok ? '' : 'disabled'}" data-act="core" data-arg="${c.id}" style="color:${c.color}" data-tip="ks:${c.id}">${icon(c.ico)}<small>×${r.cores[c.id]}</small></button>`;
  }).join('') : '';
  return `<div class="cores"><span class="lbl">Keystones</span>${slots}${inv ? `<span class="lbl">socket:</span>${inv}` : ''}</div>`;
}

// ================================================================================== tooltips
export function metaTipHTML(g: Game, kind: string, id: string, tt: (ico: string, name: string, rar: number, type: string, body: string, foot?: string) => string): string {
  if (kind === 'ks') { const k = CORE_BY_ID[id]; if (!k) return ''; return tt(icon(k.ico), k.name, k.rarity, `Keystone ${k.kind === 'law' ? 'Law' : 'Socket'} · ${RAR[k.rarity]}`, `${esc(k.blurb)}<br><span style="color:#ff9a8a">${esc(k.price)}</span>`, k.fitsText ?? ''); }
  if (kind === 'laws') return tt(icon('r-recursion'), 'Sworn Laws', 2, 'Bind the whole run', g.run.laws.map((l) => `<b>${esc(CORE_BY_ID[l].name)}</b>: ${esc(CORE_BY_ID[l].blurb)} <span style="color:#ff9a8a">${esc(CORE_BY_ID[l].price)}</span>`).join('<br>'));
  if (kind === 'relics') return tt(icon('r-whetstone'), 'Relics', 1, `${g.run.relics.length} carried`, g.run.relics.map((x) => `<b>${esc(RELIC_BY_ID[x]?.name ?? x)}</b>: ${esc(RELIC_BY_ID[x]?.blurb ?? '')}`).join('<br>'));
  return '';
}

// ================================================================================== Chronicle (quiet log)
export function chronicleHTML(g: Game): string {
  const r = g.run;
  if (!r) return '';
  const open = metaState.chronicle;
  const rows = open ? r.log.slice(-14).reverse().map((e) => `<div class="mt-log ${e.kind}"><small>W${e.t}</small> ${esc(stripGlyph(e.text))}</div>`).join('') : '';
  return `<button class="btn small ${open ? 'on' : ''}" data-act="chronicle" title="Everything that happened, without the toasts">${icon('codex')} Chronicle</button>${open ? `<div class="mt-logbox slab">${rows || '<i class="lore">Nothing yet.</i>'}</div>` : ''}`;
}

// ================================================================================== menu
export function menuLoadoutHTML(g: Game): string {
  const p = prog(g.meta), m = MASTER_BY_ID[p.master] ?? MASTERS[0];
  const heat = heatOf(p.pacts);
  const ks = p.equipped.map((k) => KEEPSAKE_BY_ID[k]?.name).filter(Boolean).join(', ');
  return `<div class="mt-loadout" data-act="screen" data-arg="foundry" title="Change in The Foundry">${icon(m.ico)} <span><b style="color:${m.color}">${esc(m.name)}</b>${heat ? ` · Heat ${heat}` : ''}${ks ? ` · ${esc(ks)}` : ''}</span></div>`;
}

// ================================================================================== the Foundry
export function foundryHTML(g: Game): string {
  const m = g.meta, p = prog(m), tab = metaState.foundryTab;
  const tabs = (['masters', 'keepsakes', 'pacts', 'runes', 'goals'] as FoundryTab[]).map((t) => `<button class="btn small ${tab === t ? 'on' : ''}" data-act="ftab" data-arg="${t}">${{ masters: 'Masters', keepsakes: 'Keepsakes', pacts: 'Pacts of Ruin', runes: 'Starting runes', goals: 'Goals' }[t]}</button>`).join('');
  let body = '', intro = '';
  const goalFor = (key: string) => { const gl = sealedBy(key); return gl ? `${esc(gl.name)}: ${esc(gl.desc)}` : 'Locked'; };
  if (tab === 'masters') {
    intro = 'A Master is a different way to start: its own runes, blueprints, a rule and a ban. Unlocked by Goals, never bought.';
    body = `<div class="mt-grid">${MASTERS.map((ms) => {
      const own = p.masters.includes(ms.id), sel = p.master === ms.id;
      return `<div class="mt-item ${own ? '' : 'locked'} ${sel ? 'sel' : ''}" data-act="${own ? 'master' : ''}" data-arg="${ms.id}">
        <div class="mt-ico" style="color:${ms.color}">${icon(own ? ms.ico : 'lock')}</div>
        <div><b>${esc(ms.name)}</b>${sel ? ` <em>${icon('check')} chosen</em>` : ''}<br><small class="mt-sub">${esc(ms.title)}</small>
        <p>${own ? esc(ms.rule) : `<span class="mt-lock">${icon('lock')} ${goalFor(ms.id)}</span>`}</p></div></div>`;
    }).join('')}</div>`;
  }
  if (tab === 'keepsakes') {
    const slots = keepsakeSlots(m);
    intro = `Keepsakes change the rules of a run, not its numbers. Buy them with Essence; take ${slots === 1 ? 'one' : 'two'} into each run (${p.equipped.length}/${slots} equipped).`;
    body = `<div class="mt-grid">${KEEPSAKES.map((k) => {
      const own = p.keepsakes.includes(k.id), on = p.equipped.includes(k.id), avail = keepsakeAvailable(m, k.id);
      const act = own ? 'keepsake' : avail ? 'buykeepsake' : '';
      const foot = own ? (on ? `${icon('check')} equipped` : 'click to equip') : avail ? `${k.cost} ${icon('essence')}` : `${icon('lock')} ${goalFor(k.id)}`;
      return `<div class="mt-item ${own ? '' : avail ? 'shop' : 'locked'} ${on ? 'sel' : ''} ${!own && avail && m.essence < k.cost ? 'poor' : ''}" data-act="${act}" data-arg="${k.id}">
        <div class="mt-ico">${icon(k.ico)}</div><div><b>${esc(k.name)}</b><p>${esc(k.blurb)}</p><small class="mt-foot">${foot}</small></div></div>`;
    }).join('')}</div>`;
  }
  if (tab === 'pacts') {
    const heat = heatOf(p.pacts);
    intro = pactsOpen(m) ? `Choose any Pacts for your next run. Each point of Heat adds ${Math.round(HEAT_ESSENCE * 100)}% Essence, and some Goals need Heat. Current Heat <b>${heat}</b> (×${(1 + HEAT_ESSENCE * heat).toFixed(2)} Essence).`
      : `${icon('lock')} The Pact board opens once you reach wave 8 (Goal: Warlord’s Bane).`;
    body = `<div class="mt-grid">${PACTS.map((pc) => { const on = p.pacts.includes(pc.id); return `<div class="mt-item ${pactsOpen(m) ? '' : 'locked'} ${on ? 'sel' : ''}" data-act="${pactsOpen(m) ? 'pact' : ''}" data-arg="${pc.id}">
      <div class="mt-ico">${icon(pc.ico)}</div><div><b>${esc(pc.name)}</b> <em class="mt-heat">${'◆'.repeat(pc.heat)}</em><p>${esc(pc.blurb)}</p>${on ? `<small class="mt-foot">${icon('check')} sworn</small>` : ''}</div></div>`; }).join('')}</div>`;
  }
  if (tab === 'runes') {
    intro = `Spend Essence (${icon('essence')} ${m.essence}) to own runes from the first wave of every run. Sealed runes must first be unsealed by a Goal; until then they never appear in drafts.`;
    body = `<div class="meta-grid">${ALL_PART_IDS.map((k) => {
      const pi = partInfo(k)!, owned = m.unlocked.includes(k), known = partKnown(m, k), cost = metaCost(k);
      return `<div class="rune r${pi.rarity} ${owned ? 'sel' : ''} ${known ? '' : 'locked'}" data-act="${owned || !known ? '' : 'meta'}" data-arg="${k}" data-tip="part:${k}">
        <span class="g">${partIcon(k)}</span><span>${esc(pi.name)}<br><small style="color:var(--txt2)">${known ? CAT_LABEL[partCategory(k)] : esc(sealedBy(k)?.name ?? 'Sealed')}</small></span>
        <span class="c">${owned ? icon('check') : known ? `${cost} ${icon('essence')}` : icon('lock')}</span></div>`;
    }).join('')}</div>`;
  }
  if (tab === 'goals') {
    intro = 'Goals are how the Foundry grows: each one unseals new runes, Keystones, Masters or rules. Losing still counts.';
    body = `<div class="mt-goals">${GOALS.map((gl) => { const done = p.goals.includes(gl.id); const [c, mx] = gl.progress(m, p); return goalRow(gl.name, gl.desc, done ? mx : Math.min(c, mx), mx, gl.rewards.map(rewardText), done); }).join('')}</div>`;
  }
  return `<div class="panel" data-screen style="width:940px"><button class="btn small close" data-act="screen" data-arg="menu" title="Back (Esc)">${icon('close')}</button>
    <h1>${icon('foundry')} The Foundry <small class="mt-ess">${icon('essence')} ${m.essence}</small></h1>
    <div class="tabs">${tabs}</div>
    <p class="lore" style="text-align:center">${intro}</p>${body}</div>`;
}

function goalRow(name: string, desc: string, cur: number, max: number, rewards: string[], done = false) {
  return `<div class="mt-goal ${done ? 'done' : ''}"><div class="mt-gh"><b>${icon(done ? 'check' : 'achievement')} ${esc(name)}</b><small>${esc(desc)}</small><span class="mt-n">${done ? 'done' : `${Math.floor(cur).toLocaleString()} / ${max.toLocaleString()}`}</span></div>
    <div class="bar"><div style="width:${Math.min(100, (cur / max) * 100).toFixed(1)}%"></div></div>
    <div class="mt-rw">${rewards.map((x) => `<span>${icon('star')} ${esc(x)}</span>`).join('')}</div></div>`;
}

// ================================================================================== run recap (defeat / victory)
export function recapHTML(g: Game): string {
  const r = g.run, rc = r.recap;
  if (!rc) return '';
  const m = MASTER_BY_ID[r.master];
  const unl = rc.unlocked.length ? rc.unlocked.map((u) => `<div class="mt-unl">${icon('achievement')} <b>${esc(u.goal)}</b> <span>${u.rewards.map(esc).join(' · ')}</span></div>`).join('')
    : '<div class="mt-unl none">No Goal completed this run. The closest are below.</div>';
  const next = rc.next.map((n) => goalRow(n.name, n.desc, n.cur, n.max, n.rewards)).join('');
  const lore = rc.lore ? `<div class="mt-lore"><b>${esc(rc.lore.title)}</b><p class="lore">${esc(rc.lore.text)}</p></div>` : '';
  const ks = r.keystonesTaken ? ` · ${r.keystonesTaken} Keystone${r.keystonesTaken > 1 ? 's' : ''}` : '';
  return `<div class="mt-recap">
    <h3>The Foundry remembers</h3>
    <div class="mt-sum">${icon('essence')} <b>+${rc.essence}</b> Essence${rc.heat ? ` (Heat ${rc.heat}: ×${(1 + HEAT_ESSENCE * rc.heat).toFixed(2)})` : ''} · ${esc(m?.name ?? '')}${ks} · Total ${icon('essence')} ${g.meta.essence}</div>
    <div class="mt-cols"><div>${unl}${lore}</div>
    <div><h3>Next</h3>${next || '<i>Every Goal is complete. Climb the Ascensions.</i>'}</div></div></div>`;
}

// ================================================================================== codex tabs
export const META_CODEX_TABS = ['keystones', 'masters', 'chronicle'] as const;
export function codexBodyHTML(g: Game, tab: string): string {
  const m = g.meta, p = prog(m);
  if (tab === 'keystones') {
    const pool = keystonePool(m);
    return CORES.map((k) => {
      const seen = p.seenKeystones.includes(k.id), inPool = pool.includes(k.id);
      if (!seen) return `<div class="codex-item unknown"><b>${icon('lock')} ??? ${k.kind === 'law' ? 'Law' : 'Socket'}</b><br><span class="lore">${inPool ? 'In the pool. Not yet found.' : `Sealed: ${esc(sealedBy(k.id)?.name ?? '')}`}</span></div>`;
      return `<div class="codex-item"><b>${icon(k.ico)} ${esc(k.name)}</b> <small>${k.kind === 'law' ? 'Law' : 'Socket'} · ${RAR[k.rarity]}</small><br>${esc(k.blurb)}<br><small style="color:#ff9a8a">${esc(k.price)}</small></div>`;
    }).join('');
  }
  if (tab === 'masters') return MASTERS.map((ms) => { const own = p.masters.includes(ms.id); return `<div class="codex-item ${own ? '' : 'unknown'}"><b>${icon(own ? ms.ico : 'lock')} ${esc(ms.name)}</b> <small>${esc(ms.title)}</small><br>${own ? esc(ms.rule) : `<span class="lore">${esc(sealedBy(ms.id)?.desc ?? '')}</span>`}</div>`; }).join('');
  if (tab === 'chronicle') return LORE.map((l, i) => i < p.lore ? `<div class="codex-item"><b>${icon('codex')} ${esc(l.title)}</b><br><span class="lore">${esc(l.text)}</span></div>` : `<div class="codex-item unknown"><b>${icon('lock')} ${esc(l.title.split('·')[0])}· ???</b><br><span class="lore">${i === LORE.length - 1 ? 'Win a run to read the last page.' : 'One page is revealed each time a run ends.'}</span></div>`).join('');
  return '';
}

// ================================================================================== clicks
/** handles meta-layer data-act values; returns false if the act is not ours */
export function handleMetaAct(g: Game, act: string, arg: string): boolean {
  const m = g.meta;
  switch (act) {
    case 'keystone': g.chooseKeystone(Number(arg)); return true;
    case 'chronicle': metaState.chronicle = !metaState.chronicle; return true;
    case 'ftab': metaState.foundryTab = arg as FoundryTab; return true;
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
