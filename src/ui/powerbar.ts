// The bottom bar's powers: one set of states for all of them, the line above the bar that says what is in hand, their
// tooltips, and the label at the cursor while aiming. What is allowed comes from game/powers.ts; this only shows it.
// The markup never changes during a run: classes, numbers and prices are live values, so a redraw cannot swallow a click.
import './powerbar.css';
import type { Game } from '../game/game';
import type { ElementId } from '../sim/components';
import { POWER, POWERS, powerState, smelterPlan, towerWhy, roadNews, buildWhy, type Aim, type PowerId } from '../game/powers';
import { type Hand, type Outcome } from '../game/hand';
import { HOLD_TIME } from '../sim/hero';
import { thingAir, airLine } from './air';

const icon = (n: string) => `<i class="gi gi-${n}"></i>`;
const LOOK: Record<PowerId, [field: ElementId | 'golem' | 'build', icon: string, short: string]> = {
  hero: ['golem', 'golem', 'Golem'], hshatter: ['golem', 'hero-shatter', 'Shatter'], hhold: ['golem', 'hero-hold', 'Hold'],
  barricade: ['build', 'palisade', 'Palisade'], post: ['build', 'militia', 'Militia'], smelter: ['build', 'smelter', 'Smelter'],
  meteorstorm: ['fire', 'a-meteorstorm', 'Meteors'], singularity: ['gravity', 'a-singularity', 'Collapse'], tempest: ['lightning', 'a-tempest', 'Tempest'], zero: ['frost', 'a-zero', 'Freeze'],
};

const slot = (id: PowerId) => { const p = POWER[id], [field, ico, short] = LOOK[id]; return `<div class="slotbox"><div class="sock hb f-${field}" data-v="${id}" data-act="power" data-arg="${id}" data-tip="pw:${id}" aria-label="${p.name}">
  <i class="mfill"></i><i class="sweep"></i><i class="runring"></i><span class="key">${p.key}</span><span class="ico">${icon(ico)}</span>${id === 'hero' ? '<div class="bar hpbar"><div style="width:calc(var(--hp) * 100%)"></div></div>' : ''}<span class="cost"><i class="coin"></i>${icon('mana')}<b data-v="${id}-ft"></b></span></div><small>${short}</small></div>`; };
const group = (ids: PowerId[]) => `<div class="grp">${ids.map(slot).join('')}</div>`;
/** static markup of the console between the two orbs */
export const CONSOLE = `<div class="console">${group(POWERS.slice(0, 3).map((p) => p.id))}${group(POWERS.slice(3, 6).map((p) => p.id))}${group(POWERS.slice(6).map((p) => p.id))}</div>`;

/** live values of every slot (UI.setLive) */
export function powerVals(g: Game, h: Hand, vals: Record<string, string>): void {
  const hero = g.world.hero;
  vals['hero|--hp'] = Math.max(0, hero.hp / hero.maxHp).toFixed(3);
  for (const p of POWERS) {
    const s = powerState(g, p.id), aim = h.arming === p.id, running = s.run > 0;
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
  const say = (name: string, does: string, extra = '') => `<span class="yes"><b>${esc(name)}:</b> ${does}. <kbd>Esc</kbd> to cancel${extra}</span>`;
  if (h.arming) { const p = POWER[h.arming]; return say(p.name, p.does, p.many ? ', <kbd>Shift</kbd> for several' : ''); }
  if (h.placing !== null) return say(towerName(h.placing), 'click open ground');
  if (h.routing !== null) return say('Route', g.world.towerById(h.routing)?.recipe.delivery === 'prism' ? 'click a gun or the next Prism' : 'click a Prism');
  if (h.grafting !== null) return say('Graft', 'click the tower to fuse into this one');
  return '';
}

/** tooltip of a slot: what it does, then what stands in the way */
export function powerTip(g: Game, id: PowerId, tt: (ico: string, name: string, rar: number, type: string, body: string, foot?: string) => string): string {
  const s = powerState(g, id), p = POWER[id], h = g.world.hero, a = g.abilities.find((q) => q.id === id), sp = smelterPlan(g);
  const body: Record<string, string> = {
    hero: 'Walks where you send it and slams foes on the ground. It cannot reach flyers.',
    hshatter: 'A huge slam around the Golem: light foes fly into the air, heavy ones are stunned. Cannot reach flyers.',
    hhold: `Foes near the Golem turn on it for ${HOLD_TIME} seconds, and it takes 70% less damage. Flyers ignore it.`,
    barricade: 'Blocks a road: foes must batter it down. Repaired after each wave. Flyers pass over it.',
    post: 'Three spearmen hold a road. The fallen return after 10 seconds. They cannot reach flyers.',
    smelter: `Pours <b>+${sp.next} gold</b> after this wave, and 10 more after each later one. ${sp.even ? `Paid for itself after wave ${sp.even}.` : 'Too late in this run to pay for itself.'}`,
  };
  const kind = a ? `Cataclysm · ${a.cost} mana` : s.price ? `<i class="coin"></i>${s.price} gold` : id === 'hero' ? `Foundry Golem, level ${h.level}` : 'Golem order';
  const state = s.run > 0 ? `<div class="tt-live">Active: ${Math.ceil(s.secs)} s left</div>` : '';
  const no = s.why ? `<div class="tt-warn">${icon('warning')} ${esc(s.why)}</div>` : '';
  return tt(icon(LOOK[id][1]), `${p.name} (${p.key})`, a ? 1 : 0, kind, (a ? esc(a.blurb) + airLine(thingAir(a.id)) : body[id]) + state + no, s.why ? '' : p.aim ? `Then ${p.does}.` : 'Works at once, around the Golem.');
}
export const towerTipWhy = (g: Game, i: number): string => { const why = towerWhy(g, i); return why ? `<div class="tt-warn">${icon('warning')} ${why}</div>` : ''; };

const no = (why: string) => `${icon('close')} <b>${esc(why)}</b>`;
/** the label at the cursor while a power is aimed */
export function aimLabel(g: Game, a: Aim): string {
  const name = (extra: string) => `<b>${POWER[a.id].name}</b>${extra}`, price = `<i class="coin"></i>${powerState(g, a.id).price}`;
  const foes = `<b>${a.foes.toLocaleString('en')}</b> ${a.foes === 1 ? 'foe' : 'foes'} in reach`;
  switch (a.id) {
    case 'smelter': {
      const s = smelterPlan(g);
      return `${a.ok ? name(` ${price}`) : no(a.why)}<br>+${s.next} gold after this wave, rising by 10 a wave<br>${s.even ? `Paid for itself in ${s.inWaves} waves, after wave ${s.even}` : 'Will not pay for itself before the run ends'}`;
    }
    case 'barricade': {
      if (!a.ok) return no(a.why);
      const r = roadNews(g, a.road);
      return `${name(` ${price}`)}<br>Blocks the ${esc(r.name)} road, ${r.foes.toLocaleString('en')} foes on foot this wave<br>Holds ${g.barricadeHp().toLocaleString('en')} damage`;
    }
    case 'post': return a.ok ? `${name(` ${price}`)}<br>3 spearmen fight inside the ring<br>${g.postHp().toLocaleString('en')} health and ${g.postDmg()} a stab each` : no(a.why);
    case 'hero': return `${name(' goes here')}<br>${a.note ? `${icon('warning')} ${a.note}` : 'The ring is the reach of Earthshatter'}`;
    case 'meteorstorm': return `${name('')}<br>${a.foes ? `${foes}: 12 meteors fall at random` : a.note}`;
    default: return `${name('')}<br>${a.foes ? foes : a.note}`;
  }
}
/** and while a tower is placed: only why it cannot stand there */
export const placeLabel = (g: Game, x: number, z: number): string => { const why = buildWhy(g, x, z); return why ? no(why) : ''; };
