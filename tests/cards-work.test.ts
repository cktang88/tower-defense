// Nothing written on a card may silently do nothing. Every relic, Keystone, Master, hardship and Keepsake is tried against
// the same fight or the same run without it, and every number or switch a card sets is tried alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
import { Game } from '../src/game/game';
import { RELICS } from '../src/game/run';
import { LADDER } from '../src/game/danger';
import { KEEPSAKES, MASTERS } from '../src/game/meta';
import { generateMap, pathPoint } from '../src/sim/map';
import { World } from '../src/sim/world';
import { CORES } from '../src/sim/cores';
import { ENEMY_INDEX } from '../src/sim/enemies';
import type { Recipe } from '../src/sim/components';

const R = (o: Partial<Recipe>): Recipe => ({ delivery: 'bolt', element: 'fire', mods: [], when: 'none', what: 'nova', ...o });
/** between them these towers use everything a card can change */
const ALL = [
  R({ delivery: 'cannon', mods: ['explosive', 'split'], when: 'kill', what: 'nova' }),
  R({ element: 'frost', mods: ['accelerate', 'vortex', 'pierce'] }),
  R({ delivery: 'summon', element: 'poison', mods: ['explosive'] }),
  R({ delivery: 'arc', element: 'lightning', mods: ['chain'], when: 'hit', what: 'chain' }),
  R({ delivery: 'prism', element: 'fire' }),
];

const MAP = generateMap(3), CLEAN = new World(MAP, 3);
/** ten seconds of one fight, as a line of numbers: the same line twice means the change did nothing */
function fight(change: (w: World) => void = () => {}, recipes = ALL, after: (w: World) => void = () => {}) {
  const w = new World(MAP, 3), P = { x: 0, z: 0, tx: 0, tz: 0 };
  w.gold = 1000; w.lives = 60; // hurt, so that mending shows
  change(w);
  recipes.forEach((r, k) => { pathPoint(w.map.paths[0], 52 + k * 5, P); const side = k % 2 ? -7 : 7; w.placeTower(r, P.x + P.tz * side, P.z - P.tx * side); });
  after(w); w.recompileAll();
  for (let k = 0; k < 90; k++) w.spawn(ENEMY_INDEX[k % 9 ? 'skeleton' : 'orc'], 0, 0, 1.5, 4 + (k % 45) * 0.8);
  for (let k = 0; k < 400; k++) w.tick(1 / 40);
  const s = w.stats;
  return JSON.stringify([w.lives, w.maxLives, s.kills, s.damage, s.shatters, s.triggers, w.gold, ...w.towers.map((t) => t.stats.slots)]);
}
const PLAIN = fight(), KILN = [0, 1].map(() => R({ delivery: 'summon', element: 'arcane' })), PLAIN_KILN = fight(undefined, KILN);
/** many quick shots that each roll for a bonus cast: one slow tower rolls so rarely that better odds can come out the same */
const DICE = [0, 1, 2].map(() => R({ element: 'lightning', mods: ['rapid'], when: 'hit', what: 'chain' })), PLAIN_DICE = fight(undefined, DICE);
/** does it change nothing: for the mixed battery, for familiars left to do their own killing, and for bonus casts? */
const nothing = (change: (w: World) => void) => fight(change) === PLAIN && fight(change, KILN) === PLAIN_KILN && fight(change, DICE) === PLAIN_DICE;

/** the relic switches and bonuses a card sets, each as its own change */
function parts(apply: (w: World) => void): [string, (w: World) => void][] {
  const a = { relics: { ...CLEAN.relics }, bonuses: { ...CLEAN.bonuses }, relicCopies: new Map(), lives: 0, maxLives: 0 } as unknown as World, b = CLEAN; apply(a);
  const out: [string, (w: World) => void][] = [];
  for (const box of ['relics', 'bonuses'] as const) for (const [k, v] of Object.entries(a[box])) if (v !== (b[box] as any)[k]) out.push([k, (w) => { (w[box] as any)[k] = v; }]);
  return out;
}

test('the fight is the same twice', () => assert.equal(fight(), PLAIN));

test('every relic changes the fight, and so does each thing it sets', () => {
  const idle: string[] = [];
  for (const r of RELICS) {
    if (nothing((w) => r.apply(w))) idle.push(r.name);
    for (const [k, one] of parts((w) => r.apply(w))) if (nothing(one)) idle.push(`${r.name}: ${k}`);
  }
  assert.deepEqual(idle, []);
});

test('the Ledger pays 1% damage for every 40 gold, and never more than half', () => {
  const hit = (gold: number, ledger: boolean) => { const w = new World(MAP, 3); w.gold = gold; w.relics.capitalism = ledger; const i = w.spawn(ENEMY_INDEX.goblin, 0, 0, 1e6, 60); return w.hurt(i, 100, 'arcane', 0); };
  for (const [gold, more] of [[0, 1], [400, 1.1], [2000, 1.5], [9000, 1.5]]) assert.ok(Math.abs(hit(gold, true) / hit(gold, false) - more) < 1e-6, `${gold} gold: ×${hit(gold, true) / hit(gold, false)}`);
});

test('every Keystone changes the towers it may go into; every Law, and each thing it sets, changes the fight', () => {
  const idle: string[] = [];
  for (const c of CORES) {
    if (c.kind === 'socket') {
      const fit = [R({ element: 'frost' }), R({}), R({ when: 'hit' })].find((r) => c.fits?.(r) ?? true);
      assert.ok(fit, `no tower here fits ${c.name}`);
      if (fight(undefined, [fit]) === fight(undefined, [fit], (w) => { w.towers[0].cores = [c.id]; })) idle.push(c.name);
      continue;
    }
    if (nothing((w) => { w.laws = [c.id]; }) && (c.apply || !c.swear)) idle.push(`${c.name}: its effect on towers`);
    if (c.swear) for (const [k, one] of parts((w) => c.swear!(w))) if (nothing(one)) idle.push(`${c.name}: ${k}`);
  }
  assert.deepEqual(idle, []);
});

const run = (o: { master?: string; hard?: string[]; keepsakes?: string[] }) => { const g = new Game(), { hard, ...l } = o; g.newRun(5, { layout: 0, hard, loadout: { master: 'engineer', keepsakes: [], ...l } }); return g; };

test('every Master starts the run as the card says', () => {
  const plain = run({});
  for (const m of MASTERS) {
    const g = run({ master: m.id });
    for (const k of m.parts ?? []) assert.ok(g.run.unlocked.has(k), `${m.name} lacks ${k}`);
    for (const k of m.bans ?? []) assert.ok(!g.run.unlocked.has(k) && g.run.banned.includes(k), `${m.name} may still use ${k}`);
    for (const k of m.relics ?? []) assert.ok(g.run.relics.includes(k), `${m.name} lacks ${k}`);
    assert.equal(g.world.gold - plain.world.gold, m.gold ?? 0, `${m.name}: gold`);
    assert.equal(g.world.maxLives - plain.world.maxLives, m.maxLives ?? 0, `${m.name}: lives`);
    assert.equal(g.world.bonuses.extraSlots, m.slots ?? 0, `${m.name}: slots`);
    if (m.blueprints) assert.equal(g.run.blueprints.length, m.blueprints.length, `${m.name}: a blueprint it cannot build`);
  }
});

/** what a run offers, one line for each thing a hardship or a Keepsake can touch */
function offers(g: Game) {
  const p = g.planFor(9, 5);
  const o: Record<string, unknown> = { lives: g.world.maxLives, elites: p.elites, bodies: p.total, gold: g.world.gold, adapt: g.world.diff.adapt, leak: g.world.diff.leak, reroll: g.canReroll(), finds: g.run.keystoneFinds, runes: g.run.unlocked.size };
  g.world.gold = 5000;
  const spot = [...Array(4000).keys()].map((k) => [(k % 80) - 40, Math.floor(k / 80) * 2 - 50]).find(([x, z]) => g.canPlace(x, z))!;
  o.smelter = g.placeSmelter(spot[0], spot[1]);
  g.run.wave = 9; g.startWave(); o.hp = g.world.diff.hp; o.speed = g.world.diff.speed; o.pay = g.world.waveGoldMul; o.levels = g.levelCost({ level: 3 } as Parameters<typeof g.levelCost>[0]);
  const end = (wave: number) => { g.run.wave = wave; g.run.phase = 'wave'; g.world.spawnQueue.length = 0; for (let i = 0; i < g.world.eCount; i++) g.world.eAlive[i] = 0; (g.world as any).aliveCount = 0; (g as any).finish?.(); for (let k = 0; k < 200 && g.run.phase === 'wave'; k++) g.update(1 / 40); };
  g.world.lives = 40; const purse = g.world.gold; end(3); o.mended = g.world.lives; o.interest = g.world.gold - purse; o.cards = g.run.draft?.length; g.run.rerolls = 2; o.price = g.rerollCost();
  const gold = g.world.gold; g.skipDraft(); o.scrap = g.world.gold - gold;
  end(7); o.roads = g.run.draft?.length; g.run.draft = null; g.run.phase = 'build';
  g.run.keystoneFinds = 1; g.run.keystoneOffer = null; (g as any).offerKeystone(); o.choices = g.run.keystoneOffer?.length;
  return o;
}
test('every hardship and every Keepsake changes the run', () => {
  const plain = offers(run({}));
  for (const [k, v] of Object.entries(plain)) assert.ok(v !== undefined && !Number.isNaN(v), `${k} was not measured`);
  const changed = (o: Parameters<typeof run>[0]) => { const now = offers(run(o)); return Object.keys(plain).filter((k) => now[k] !== plain[k]); };
  const want: Record<string, string> = { tough: 'hp', throng: 'bodies', purse: 'gold', price: 'leak', hides: 'hp', miser: 'pay', haste: 'speed', meagre: 'cards', fury: 'hp', cold: 'smelter', wound: 'mended', dear: 'levels', hearts: 'hp', brittle: 'lives', march3: 'bodies', last: 'hp', locket: 'finds', die: 'price', scale: 'scrap', map: 'roads', notes: 'runes', crucible: 'choices' };
  for (const p of LADDER) assert.ok(changed({ hard: [p.id] }).includes(want[p.id]), `${p.name} should change ${want[p.id]}, not ${changed({ hard: [p.id] })}`);
  for (const k of KEEPSAKES) assert.ok(changed({ keepsakes: [k.id] }).includes(want[k.id]), `${k.name} should change ${want[k.id]}, not ${changed({ keepsakes: [k.id] })}`);
});
