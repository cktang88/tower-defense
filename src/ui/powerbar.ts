// The bottom bar's powers: one set of states for all of them, the line above the bar that says what is in hand, their
// tooltips, and the label at the cursor while aiming. What is allowed comes from game/powers.ts; this only shows it.
// The markup never changes during a run: classes, numbers and prices are live values, so a redraw cannot swallow a click.
import './powerbar.css';
import type { Game } from '../game/game';
import type { ElementId } from '../sim/components';
import { POWER, POWERS, powerState, smelterPlan, roadNews, buildWhy, type Aim, type PowerId } from '../game/powers';
import { type Hand, type Outcome } from '../game/hand';
import { recipeCost } from '../sim/recipe';
import { ICON } from './bartips';

const icon = (n: string) => `<i class="gi gi-${n}"></i>`;
const LOOK: Record<PowerId, [field: ElementId | 'golem' | 'build', short: string]> = {
  hero: ['golem', 'Golem'], hshatter: ['golem', 'Slam'], hhold: ['golem', 'Hold'], barricade: ['build', 'Barricade'], post: ['build', 'Militia'], smelter: ['build', 'Smelter'],
  meteorstorm: ['fire', 'Meteors'], singularity: ['gravity', 'Collapse'], tempest: ['lightning', 'Tempest'], zero: ['frost', 'Freeze'],
};

const slot = (id: PowerId) => { const p = POWER[id], [field, short] = LOOK[id]; return `<div class="slotbox"><div class="sock hb f-${field}" data-v="${id}" data-act="power" data-arg="${id}" data-tip="bar:${id}" aria-label="${p.name}">
  <i class="mfill"></i><i class="sweep"></i><i class="runring"></i><span class="key">${p.key}</span><span class="ico">${icon(ICON[id])}</span>${id === 'hero' ? '<div class="bar hpbar"><div style="width:calc(var(--hp) * 100%)"></div></div>' : ''}<span class="cost"><i class="coin"></i>${icon('mana')}<b data-v="${id}-ft"></b></span></div><small>${short}</small></div>`; };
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
  const say = (name: string, does: string, extra = '') => `<span class="yes"><b>${esc(name)}:</b> ${does}. Right-click to cancel${extra}</span>`;
  if (h.arming) { const p = POWER[h.arming]; return say(p.name, p.does, p.many ? ', <kbd>Shift</kbd> for several' : ''); }
  if (h.placing !== null) return say(towerName(h.placing), 'click open ground', ', <kbd>Shift</kbd> for several');
  if (h.routing !== null) return say('Route', g.world.towerById(h.routing)?.recipe.delivery === 'prism' ? 'click a gun or the next Prism' : 'click a Prism');
  if (h.grafting !== null) return say('Graft', 'click the tower to fuse into this one');
  return '';
}

const no = (why: string) => `${icon('close')} <b>${esc(why)}</b>`;
/** what is in hand, at the cursor wherever it goes: its picture, and over the field also what to do with it */
export function handTag(g: Game, h: Hand, towerName: (i: number) => string, full: boolean): string {
  const tag = (ico: string, name: string, does: string, price = 0) => `<div class="inhand">${icon(ico)}<span><b>${esc(name)}</b>${price ? ` <i class="coin"></i>${price}` : ''}${full ? `<br>${does}, right-click to cancel` : ''}</span></div>`;
  if (h.arming) { const p = POWER[h.arming], s = powerState(g, h.arming); return tag(ICON[h.arming], p.name, p.does, s.coin === 'gold' ? s.price : 0); }
  if (h.placing !== null) { const b = g.run.blueprints[h.placing]; return b ? tag('d-' + b.delivery, towerName(h.placing), 'click open ground', recipeCost(b)) : ''; }
  const m = h.moving != null ? g.world.towerById(h.moving) : undefined;
  if (m) return tag('d-' + m.recipe.delivery, 'Move tower', 'click open ground', g.moveCost(m));
  return '';
}
/** under it, while a power is aimed: what a click here would do, or why it would not */
export function aimLabel(g: Game, a: Aim): string {
  if (!a.ok) return no(a.why);
  const foes = `<b>${a.foes.toLocaleString('en')}</b> ${a.foes === 1 ? 'enemy' : 'enemies'} in reach`;
  switch (a.id) {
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
/** and while a tower is placed: only why it cannot stand there */
export const placeLabel = (g: Game, x: number, z: number): string => { const why = buildWhy(g, x, z); return why ? no(why) : ''; };
