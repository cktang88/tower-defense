// The little explanation of everything in the battle view: what it is, when to use it, what it costs, how. Four short
// lines in the same order for all, numbers from the rules. An element asks for one with data-tip="bar:<key>".
import type { Game } from '../game/game';
import { POWER, POWERS, powerState, smelterPlan, towerWhy, METEORS, METEOR_LAST, COLLAPSE_TIME, FREEZE_TIME, TEMPEST_TIME, MAX_WALLS, MAX_POSTS, MAX_SMELTERS, type PowerId } from '../game/powers';
import { DELIVERIES } from '../sim/components';
import { recipeAir, type AirLevel } from '../sim/air';
import { evolutionOf } from '../game/run';
import { open, specTier } from '../game/stages';
import type { Tower } from '../sim/types';
import type { Lens } from '../sim/refraction';
import { explain, rateText, together } from './forge-explain';

export interface BarTip { ico: string; name: string; key?: string; /** one plain sentence */ what: string; /** what changes, before and after: [name, before, after, by how much] */ rows?: [string, string, string, string][]; when?: string; cost?: string; /** why it cannot be used now */ no?: string; how?: string }

const coin = (n: number) => `<i class="coin"></i>${n.toLocaleString('en')} gold`;
const FLY: Record<AirLevel, string> = { yes: 'Hits flyers.', part: 'Hits flyers only in part.', no: 'Cannot hit flyers.' };

const TOP: Record<string, BarTip> = {
  foes: { ico: 'skull', name: 'Enemies', what: 'How many enemies are on the field or still to come.' },
  edge: { ico: 'skull', name: 'Out of view', what: 'All the enemies on this road are off the screen, on this side.', how: 'Click to look at them.' },
  purse: { ico: 'gold', name: 'Gold', what: 'Gold pays for towers, upgrades and buildings.', when: 'Every kill earns some. Smelters earn more after each wave.' },
  pause: { ico: 'pause', name: 'Pause', key: 'Space', what: 'Stops the battle while you think.', when: 'You can still build and give orders.' },
  guide: { ico: 'codex', name: 'Field Guide', key: '?', what: 'Explains everything in the game. The battle waits while you read.', how: 'Hold the pointer over anything and press ? to go to its page.' },
  chronicle: { ico: 'codex', name: 'Chronicle', what: 'Shows what has happened in this run.' },
  menu: { ico: 'menu', name: 'Menu', key: 'Esc', what: 'Pauses the battle and opens the menu.', when: 'Camera, keys, settings and the way out are in there.' },
  speed: { ico: 'early', name: 'Speed', what: 'How fast the battle runs: normal, twice or three times.', how: 'Click for the next one.' },
  slow: { ico: 'begin', name: 'Half speed', what: 'The battle runs at half speed until you change it.' },
  roads: { ico: 'skull', name: 'Who is coming', what: 'Shows how many enemies take each road, and what protects them.', how: 'Click to keep it open.' },
  stone: { ico: 'core', name: 'Keystone', what: 'Strong stones with a price. Choose one of three.', when: 'It waits for you: there is no hurry.' },
  forge: { ico: 'forge', name: 'Forge', key: 'F', what: 'Change how the towers in these slots work.', when: 'Best between waves, after you win a new rune.' },
  runes: { ico: 'greed', name: 'Runes', key: 'I', what: 'Every rune you own, and which towers use it.', when: 'Pick one, then click a tower to put it in. A rune is never used up.' },
  start: { ico: 'begin', name: 'Begin wave', key: 'Enter', what: 'Lets the next wave of enemies march.', when: 'Build first: there is no hurry.' },
  report: { ico: 'swords', name: 'Tower report', what: 'Shows what every tower did in each wave, best first.', when: 'Look here when you wonder what to build next.', how: 'Y colours the map by it.' },
  early: { ico: 'early', name: 'Call next wave', what: 'Starts the next wave now, on top of this one, and pays you the gold on the button. The reward cards wait for the next break. Only this wave’s interest is lost.', when: 'Only when your towers are holding easily.' },
  wavetab: { ico: 'skull', name: 'This wave', what: 'Shows or hides who is coming, and on which road.' },
  spec: { ico: 'spec', name: 'Towers can specialise', what: 'Towers with a gold ring have earned a free choice of a stronger form.', how: 'Click to go to the next one.' },
  less: { ico: 'gold', name: 'Less greed', what: 'Fewer enemies in the next wave, and less gold.' },
  more: { ico: 'gold', name: 'More greed', what: 'More enemies in the next wave, and more gold for beating them.', when: 'Only when you are winning easily.' },
};

function power(g: Game, id: PowerId): BarTip {
  const s = powerState(g, id), p = POWER[id], w = g.world, sp = smelterPlan(g);
  const by: Record<PowerId, [what: string, when: string]> = {
    barricade: ['A wall across a road that enemies must break down.', `${g.map.gates ? 'It does not open the shut gate: they break through. ' : g.map.forks.length ? 'Where the road forks, one way shut sends the horde down the other. ' : ''}Build it where your towers reach. ${w.barricades.length} of ${MAX_WALLS} built, repaired after each wave.`],
    post: ['Three spearmen who stand on a road and fight.', `Best near the gate. ${w.posts.length} of ${MAX_POSTS} built. Cannot hit flyers.`],
    smelter: ['A building that pays you gold after every wave.', w.smelters.length >= MAX_SMELTERS ? `Each pays ${sp.next} gold after this wave.` : sp.even ? `Build early. It pays for itself in ${sp.inWaves} waves.` : 'Too late: it will not pay for itself before the run ends.'],
    absorb: ['One tower takes another into itself, with its element and its runes.', 'You see what you gain and lose before you pay.'],
    meteorstorm: [`${METEORS} meteors fall on the area you pick, within ${Math.round(METEOR_LAST)} seconds. The hardest hits of all spells.`, 'Best on tough enemies, or a crowd that is held. Hits flyers.'],
    singularity: [`A black hole pulls enemies in for ${COLLAPSE_TIME} seconds, then throws them away.`, 'Best on a crowd near your towers. Hits flyers.'],
    tempest: [`A thunderstorm that stays for ${TEMPEST_TIME} seconds and strikes everyone in it. It strips the shields of small enemies.`, 'Best ahead of the horde, where all of it walks through. Hits flyers.'],
    zero: [`Freezes every enemy in the area for ${FREEZE_TIME} seconds.`, 'Best when enemies are about to break through. Bosses do not freeze.'],
  };
  const [what, when] = by[id];
  const cost = s.price ? (s.coin === 'gold' ? coin(s.price) : `${s.price} mana`) : undefined;
  const how = s.run > 0 ? `Working now: ${Math.ceil(s.secs)} seconds left.` : `${p.does[0].toUpperCase()}${p.does.slice(1)}.${p.many ? ' Hold Shift for several.' : ''}`;
  return { ico: ICON[id], name: p.name, key: p.key, what, when, cost, no: s.why || undefined, how };
}
export const ICON: Record<PowerId, string> = { barricade: 'palisade', post: 'militia', smelter: 'smelter', absorb: 'absorb', meteorstorm: 'a-meteorstorm', singularity: 'a-singularity', tempest: 'a-tempest', zero: 'a-zero' };

/** the button that makes a tower one level better: every number that would grow */
function upgrade(g: Game, t: Tower): BarTip {
  const top = { ico: 'level', name: 'Upgrade', key: 'U' };
  if (t.level >= 10) return { ...top, name: 'Top level', what: 'This tower has reached level 10. It cannot go higher.' };
  const w = g.world, next = w.levelled(t), a = t.stats, b = next.stats, rows: BarTip['rows'] = [], cost = g.levelCost(t);
  const n = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e4 ? `${(v / 1e3).toFixed(1)}k` : v >= 100 ? Math.round(v).toLocaleString('en') : String(+v.toFixed(1)));
  const row = (label: string, was: number, is: number, say = n) => { if (is > was * 1.002) rows.push([label, say(was), say(is), was > 0 ? `+${+((is / was - 1) * 100).toFixed(is / was < 1.1 ? 1 : 0)}%` : '']); };
  if (next.lens) { // a Prism does no harm itself: it is worth what it adds to the shots of others
    const L = w.lensFor(t), more = (l: Lens, m: number) => (m * l.damageMul - 1) * 100, pct = (v: number) => `+${Math.round(v)}%`;
    const add = (label: string, was: number, is: number) => { if (Math.round(is) > Math.round(was)) rows.push([label, pct(was), pct(is), '']); };
    add('Extra damage', more(L, L.focus), more(next.lens, next.lens.focus)); add('Same element', more(L, L.attuned), more(next.lens, next.lens.attuned));
  } else {
    const shots = (s: typeof a) => s.damage * together(t.recipe.delivery, s);
    row('Damage per second', a.dps * a.rampMax, b.dps * b.rampMax); row('Damage', shots(a), shots(b)); if (rateText(a.rate) !== rateText(b.rate)) row('Fire rate', a.rate, b.rate, rateText);
  }
  row('Range', w.effectiveRange(t), next.range, (v) => `${+v.toFixed(1)} m`);
  const path = specTier(g, t) < 0 && specTier(g, { ...t, level: t.level + 1 }) >= 0;
  return { ...top, name: `Upgrade to level ${t.level + 1}`, what: 'Makes this tower stronger right away.', rows, when: path ? 'You also choose a path for it, for free.' : undefined, cost: coin(cost), no: w.gold < cost ? `${Math.ceil(cost - w.gold)} more gold needed` : undefined };
}

/** the explanation for a key, or null when nobody wrote one (tests/powers.test.ts looks for that) */
export function barTip(g: Game, key: string): BarTip | null {
  const w = g.world;
  if (key in POWER) return power(g, key as PowerId);
  if (key === 'heart') return { ico: 'heart', name: 'Heart', what: 'Every enemy that gets through the gate costs lives. At 0 the run is lost.', when: g.level ? 'Lives do not come back in this battle.' : 'You win back 2 after every wave.', cost: `${Math.max(0, Math.ceil(w.lives)).toLocaleString('en')} of ${w.maxLives.toLocaleString('en')} lives` };
  if (key === 'mana') return { ico: 'mana', name: 'Mana', what: 'Mana pays for the four spells beside it.', when: 'It fills slowly by itself, faster with every kill.', cost: `${Math.floor(g.run.mana)} of 300 mana` };
  if (key.startsWith('level')) { const t = w.towerById(Number(key.slice(5))); return t ? upgrade(g, t) : null; }
  if (/^speed[\d.]/.test(key)) { const v = Number(key.slice(5)); return { ico: v > 1 ? 'early' : 'begin', name: `Speed ${v === 0.5 ? '½' : v}×`, what: v < 1 ? 'The battle runs at half speed.' : v === 1 ? 'The battle runs at normal speed.' : `The battle runs ${v} times as fast.` }; }
  if (key.startsWith('tower')) {
    const i = Number(key.slice(5)), b = g.run.blueprints[i];
    if (!b) return null;
    const s = g.compile(b);
    return { ico: 'd-' + b.delivery, name: evolutionOf(b)?.name ?? DELIVERIES[b.delivery].name, key: String(i + 1), what: explain(b).sentence, when: b.delivery === 'prism' ? `Build it near your guns. Reaches ${Math.round(s.range)} m.` : `Reaches ${Math.round(s.range)} m. ${FLY[recipeAir(b, s).level]}`, cost: `${coin(g.towerPrice(b))}. ${g.copyLine(b)}`, no: towerWhy(g, i) || undefined, how: `Click open ground.${open(g, 'forge') ? ' F changes how it works.' : ''}` };
  }
  return TOP[key] ?? null;
}
export function barTipHTML(t: BarTip): string {
  const cost = t.no ? `<div class="bt-cost no"><i class="gi gi-lock"></i> ${t.cost ? `${t.cost}. ` : ''}<b>${t.no}</b></div>` : t.cost ? `<div class="bt-cost">${t.cost}</div>` : '';
  return `<div class="bt"><div class="bt-head"><i class="gi gi-${t.ico}"></i><b>${t.name}</b>${t.key ? `<kbd>${t.key}</kbd>` : ''}</div><div class="bt-what">${t.what}</div>${t.rows?.length ? `<dl class="bt-rows">${t.rows.map(([k, was, is, by]) => `<dt>${k}</dt><dd>${was}</dd><dd class="to">→ ${is}</dd><dd class="by">${by}</dd>`).join('')}</dl>` : ''}${t.when ? `<div class="bt-when">${t.when}</div>` : ''}${cost}${t.how && !t.no ? `<div class="bt-how">${t.how}</div>` : ''}</div>`;
}
export const TIP_KEYS = [...POWERS.map((p) => p.id as string), 'heart', 'mana', ...Object.keys(TOP)];
