// The bottom bar's powers: one set of states for all of them, the line above the bar that says what is in hand, their
// tooltips, and the label at the cursor while aiming. What is allowed comes from game/powers.ts; this only shows it.
// The markup never changes during a run: classes, numbers and prices are live values, so a redraw cannot swallow a click.
import './powerbar.css';
import type { Game } from '../game/game';
import type { ElementId } from '../sim/components';
import { POWER, POWERS, powerState, smelterPlan, roadNews, buildWhy, type Aim, type PowerId } from '../game/powers';
import { type Hand, type Outcome } from '../game/hand';
import type { Absorption } from '../game/absorb';
import { MODS, type ModId } from '../sim/components';
import { CORE_BY_ID } from '../sim/cores';
import { ICON } from './bartips';

const icon = (n: string) => `<i class="gi gi-${n}"></i>`;
const LOOK: Record<PowerId, [field: ElementId | 'golem' | 'build', short: string]> = {
  hero: ['golem', 'Golem'], hshatter: ['golem', 'Slam'], hhold: ['golem', 'Hold'], barricade: ['build', 'Barricade'], post: ['build', 'Militia'], smelter: ['build', 'Smelter'], absorb: ['build', 'Absorb'],
  meteorstorm: ['fire', 'Meteors'], singularity: ['gravity', 'Collapse'], tempest: ['lightning', 'Tempest'], zero: ['frost', 'Freeze'],
};

const slot = (id: PowerId) => { const p = POWER[id], [field, short] = LOOK[id]; return `<div class="slotbox"><div class="sock hb f-${field}" data-v="${id}" data-act="power" data-arg="${id}" data-tip="bar:${id}" aria-label="${p.name}">
  <i class="mfill"></i><i class="sweep"></i><i class="runring"></i><span class="key">${p.key}</span><span class="ico">${icon(ICON[id])}</span>${id === 'hero' ? '<div class="bar hpbar"><div style="width:calc(var(--hp) * 100%)"></div></div>' : ''}<span class="cost"><i class="coin"></i>${icon('mana')}<b data-v="${id}-ft"></b></span></div><small>${short}</small></div>`; };
const group = (ids: PowerId[]) => `<div class="grp">${ids.map(slot).join('')}</div>`;
/** static markup of the console between the two orbs */
export const CONSOLE = `<div class="console">${group(POWERS.slice(0, 3).map((p) => p.id))}${group(POWERS.slice(3, 7).map((p) => p.id))}${group(POWERS.slice(7).map((p) => p.id))}</div>`;

/** live values of every slot (UI.setLive) */
export function powerVals(g: Game, h: Hand, vals: Record<string, string>): void {
  const hero = g.world.hero;
  vals['hero|--hp'] = Math.max(0, hero.hp / hero.maxHp).toFixed(3);
  for (const p of POWERS) {
    const s = powerState(g, p.id), aim = h.arming === p.id || (p.id === 'absorb' && h.grafting !== null), running = s.run > 0;
    const foot = running && s.kind !== 'poor' ? `${Math.ceil(s.secs)}s` : s.foot || (s.price ? String(s.price) : '');
    vals[`${p.id}|class`] = `sock hb f-${LOOK[p.id][0]} is-${s.kind}${aim ? ' aim' : ''}${running ? ' running' : ''}${s.kind === 'poor' ? ' poor' : s.kind === 'blocked' ? ' off' : ''}${foot === String(s.price) ? ` pay-${s.coin}` : ''}${foot ? '' : ' nofoot'}${p.id === 'hero' ? ' hero' : ''}`;
    vals[`${p.id}|--cd`] = s.cd.toFixed(3); vals[`${p.id}|--run`] = s.run.toFixed(3);
    vals[`${p.id}|--fill`] = s.coin === 'mana' && s.kind === 'poor' ? Math.min(1, g.run.mana / s.price).toFixed(3) : '0';
    vals[`${p.id}|aria-disabled`] = String(s.kind !== 'ready'); vals[`${p.id}|aria-pressed`] = String(aim);
    vals[`${p.id}-ft`] = foot;
  }
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const nameOf = (o: { power?: PowerId; slot?: number }, towerName: (i: number) => string) => (o.power ? POWER[o.power].name : o.slot !== undefined ? towerName(o.slot) : '');
/** the line above the bar: what is in hand and what to do with it, or for a moment why a press did nothing */
export function handLine(g: Game, h: Hand, no: Outcome | null, towerName: (i: number) => string): string {
  if (no?.why) { const n = nameOf(no, towerName); return `<span class="no">✕ ${n ? `<b>${esc(n)}:</b> ` : ''}${esc(no.why)}</span>`; }
  const say = (name: string, does: string, extra = '') => `<span class="yes"><b>${esc(name)}:</b> ${does}. Right-click to cancel${extra}</span>`;
  if (h.arming) { const p = POWER[h.arming]; return say(p.name, p.does, p.many ? ', <kbd>Shift</kbd> for several' : ''); }
  if (h.placing !== null) return say(towerName(h.placing), 'click open ground', ', <kbd>Shift</kbd> for several');
  if (h.routing !== null) return say('Route', g.world.towerById(h.routing)?.recipe.delivery === 'prism' ? 'click a gun or the next Prism' : 'click a Prism');
  if (h.grafting !== null) return say('Absorb', 'click the tower it takes in').replace('to cancel', 'to step back');
  return '';
}

const no = (why: string) => `${icon('close')} <b>${esc(why)}</b>`;
/** what is in hand, at the cursor wherever it goes: its picture, and over the field also what to do with it */
export function handTag(g: Game, h: Hand, towerName: (i: number) => string, full: boolean): string {
  const tag = (ico: string, name: string, does: string, price = 0) => `<div class="inhand">${icon(ico)}<span><b>${esc(name)}</b>${price ? ` <i class="coin"></i>${price}` : ''}${full ? `<br>${does[0].toUpperCase()}${does.slice(1)}, right-click to cancel` : ''}</span></div>`;
  if (h.arming) { const p = POWER[h.arming], s = powerState(g, h.arming); return tag(ICON[h.arming], p.name, p.id === 'absorb' ? 'Click the tower that stays' : p.does, s.coin === 'gold' ? s.price : 0); }
  if (h.grafting !== null) return tag('absorb', 'Absorb', 'Click the tower it takes in', g.graftCost()).replace('to cancel', 'to step back');
  if (h.placing !== null) { const b = g.run.blueprints[h.placing]; return b ? tag('d-' + b.delivery, towerName(h.placing), 'click open ground', g.towerPrice(b)) : ''; }
  const m = h.moving != null ? g.world.towerById(h.moving) : undefined;
  if (m) return tag('d-' + m.recipe.delivery, 'Move tower', 'click open ground', g.moveCost(m));
  return '';
}
/** under it, while a power is aimed: what a click here would do, or why it would not */
export function aimLabel(g: Game, a: Aim): string {
  if (!a.ok) return no(a.why);
  const foes = `<b>${a.foes.toLocaleString('en')}</b> ${a.foes === 1 ? 'enemy' : 'enemies'} in reach`;
  switch (a.id) {
    case 'absorb': return '';
    case 'smelter': {
      const s = smelterPlan(g);
      return `+${s.next} gold after this wave, rising by 10 a wave<br>${s.even ? `Paid for itself in ${s.inWaves} waves, after wave ${s.even}` : 'Will not pay for itself before the run ends'}`;
    }
    case 'barricade': {
      const r = roadNews(g, a.road);
      return `Blocks the ${esc(r.name)} road, ${r.foes.toLocaleString('en')} enemies on foot this wave<br>Holds ${g.barricadeHp().toLocaleString('en')} damage`;
    }
    case 'post': return `3 spearmen fight inside the ring<br>${g.postHp().toLocaleString('en')} health and ${g.postDmg()} a stab each`;
    case 'hero': return a.note ? `${icon('warning')} ${a.note}` : 'The ring is the reach of its Slam';
    case 'meteorstorm': return a.foes ? `${foes}: 12 meteors fall at random` : a.note;
    default: return a.foes ? foes : a.note;
  }
}
const num = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e4 ? `${(v / 1e3).toFixed(1)}k` : v >= 100 || Number.isInteger(v) ? Math.round(v).toLocaleString('en') : v.toFixed(1));
/** what absorbing would give and take: only what changes, before and after, up or down in sign and colour */
export function absorbCard(p: Absorption, stays: string, goes: string): string {
  const row = (label: string, was: number, is: number) => { if (Math.abs(is - was) < was * 0.005) return ''; const up = is > was; return `<dt>${label}</dt><dd>${num(was)}</dd><dd class="${up ? 'up' : 'down'}">${up ? '▲' : '▼'} ${num(is)}</dd>`; };
  const b = p.before, a = p.after, m = p.merge, el = (l: ElementId[]) => l.map((e) => icon('e-' + e)).join('');
  const rows = (b.dps || a.dps ? row('Damage per second', b.dps, a.dps) + row('Both towers now', b.dps + p.other, a.dps) + row('Shots a second', b.rate, a.rate) : '') + row('Range', b.range, a.range) + row('Level', b.level, a.level)
    + (p.elements.before.join() === p.elements.after.join() ? '' : `<dt>Element</dt><dd>${el(p.elements.before)}</dd><dd>${el(p.elements.after)}</dd>`);
  const names = (l: string[], of: (k: string) => string) => l.map((k) => esc(of(k))).join(', '), rune = (k: string) => MODS[k as ModId].name, stone = (k: string) => CORE_BY_ID[k]?.name ?? k;
  const moved = m.cores.slice(m.cores.length - m.stones);
  return `<div class="abs"><div class="abs-who"><span class="keep">● ${esc(stays)} stays</span><span class="eat">◆ ${esc(goes)} is absorbed</span></div>${rows ? `<dl>${rows}</dl>` : ''}
    ${p.evolution ? `<p class="up">▲ Becomes ${esc(p.evolution)}</p>` : ''}${m.gained.length ? `<p class="up">▲ ${names(m.gained, rune)}</p>` : ''}${m.stones ? `<p class="up">▲ ${names(moved, stone)}</p>` : ''}${m.back.length ? `<p>To your satchel: ${names(m.back, stone)}</p>` : ''}${p.losses.map((l) => `<p class="down">▼ ${esc(l)}</p>`).join('')}
    <p class="abs-do">Click to absorb <i class="coin"></i>${p.cost}</p></div>`;
}
/** and while a tower is placed: only why it cannot stand there */
export const placeLabel = (g: Game, x: number, z: number): string => { const why = buildWhy(g, x, z); return why ? no(why) : ''; };
