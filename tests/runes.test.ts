// Rune changes on trial (docs/design/runes.md): what each switch does, and that nothing changes while it is off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world';
import { generateMap, pathPoint } from '../src/sim/map';
import { ENEMY_INDEX } from '../src/sim/enemies';
import { compileRecipe } from '../src/sim/recipe';
import { RUNES, MODS, slotsGained, ALL_DELIVERIES, ALL_ELEMENTS, type DeliveryId, type ModId, type Recipe } from '../src/sim/components';
import { INERT } from '../src/sim/inert';

const was = { ...RUNES };
const on = (k: keyof typeof RUNES, f: () => void) => { RUNES[k] = true; try { f(); } finally { RUNES[k] = was[k]; } };
const R = (delivery: DeliveryId, mods: ModId[]): Recipe => ({ delivery, element: 'gold', mods, when: 'none', what: 'nova' });

test('Five slots: levels 4 and 7 open one, and no level more', () => {
  on('slots', () => assert.deepEqual([1, 3, 4, 6, 7, 10].map((l) => compileRecipe(R('bolt', []), l).slots), [3, 3, 4, 4, 5, 5]));
  if (!was.slots) assert.equal(slotsGained(9), 4);
});

/** what `n` enemies in a bunch lose to one tower in some seconds, each apart */
function losses(r: Recipe, n: number, secs = 8): number[] {
  const map = generateMap(3), path = map.paths[0], w = new World(map, 3) as any, p = { x: 0, z: 0, tx: 0, tz: 0 }, mid = 90;
  pathPoint(path, mid, p);
  const t = w.placeTower(r, p.x - p.tz * 6, p.z + p.tx * 6);
  const got = Array<number>(n).fill(0), ids = got.map((_, k) => { const i = w.spawn(ENEMY_INDEX.juggernaut, 0, 0, 1, mid + (k - (n - 1) / 2) * 0.7); w.eMaxHp[i] = 1e6; w.eHp[i] = 1e6 - k; w.eSpeed[i] = 0; w.eArmor[i] = 0; return i; });
  const home = ids.map((i) => [w.eX[i], w.eZ[i], w.eY[i]]);
  for (let k = 0; k < secs * 30; k++) {
    w.tick(1 / 30); w.drain(); t.hp = t.maxHp;
    ids.forEach((i, j) => { got[j] += 1e6 - j - w.eHp[i]; w.eHp[i] = 1e6 - j; w.eX[i] = home[j][0]; w.eZ[i] = home[j][1]; w.eY[i] = home[j][2]; w.eAir[i] = 0; w.eVx[i] = w.eVz[i] = w.eVy[i] = 0; });
  }
  return got;
}
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

test('Volley: a lone enemy takes one of the three shots, whatever the weapon', () => {
  on('volley', () => { for (const d of ['bolt', 'cannon', 'arc', 'mine'] as DeliveryId[]) {
    const bare = sum(losses(R(d, []), 1, 30)), v = sum(losses(R(d, ['multishot']), 1, 30));
    assert.ok(v < 0.85 * bare && v > 0.3 * bare, `${d}: ${v.toFixed(0)} against ${bare.toFixed(0)} without it`);
  } });
});

test('Longshot: one enemy takes the full blast and the others a fifth', () => {
  on('longshot', () => { for (const d of ['cannon', 'nova', 'meteor'] as DeliveryId[]) {
    const g = losses(R(d, ['longshot']), 5, 20).sort((a, b) => b - a);
    assert.ok(g[0] > 0 && g[1] < 0.35 * g[0], `${d}: ${g.map((x) => x.toFixed(0)).join(' ')}`);
  } });
});

test('The cards tell what the switches do', () => {
  on('volley', () => assert.match(MODS.multishot.blurb, /each at a different enemy/));
  on('longshot', () => assert.match(MODS.longshot.blurb, /Only one enemy takes the full shot/));
  if (!was.volley) assert.doesNotMatch(MODS.multishot.blurb, /different enemy/);
});

/** what an armoured row loses to one tower, with a switch off and on */
const both = (k: keyof typeof RUNES, f: () => number) => { RUNES[k] = false; try { const off = f(); RUNES[k] = true; return [off, f()]; } finally { RUNES[k] = was[k]; } };

test('Detonator, Mitosis and Ricochet do more to a crowd with their switch on', () => {
  for (const [k, m, d] of [['detonator', 'explosive', 'nova'], ['detonator', 'explosive', 'cannon'], ['mitosis', 'duplicate', 'summon'], ['ricochet', 'bounce', 'bolt']] as [keyof typeof RUNES, ModId, DeliveryId][]) {
    const [off, now] = both(k, () => sum(losses(R(d, [m]), 9, 20)));
    assert.ok(now > 1.05 * off, `${m} on ${d}: ${off.toFixed(0)} -> ${now.toFixed(0)}`);
  }
});

/** one enemy a tower has hit until it is marked, and the world it stands in */
function marked(r: Recipe, armour = 0, n = 5) {
  const map = generateMap(3), path = map.paths[0], w = new World(map, 3) as any, p = { x: 0, z: 0, tx: 0, tz: 0 };
  pathPoint(path, 90, p); w.placeTower(r, p.x - p.tz * 6, p.z + p.tx * 6);
  for (let k = 0; k < n; k++) { const i = w.spawn(ENEMY_INDEX.juggernaut, 0, 0, 1, 90 + k * 0.7); w.eMaxHp[i] = w.eHp[i] = 1e6; w.eSpeed[i] = 0; w.eArmor[i] = armour; }
  return w;
}

test('Conductor marks, Fracture makes limp, and neither does it with the switch off', () => {
  for (const [k, m, arr] of [['conductor', 'chain', 'eCharge'], ['fracture', 'split', 'eLimp']] as [keyof typeof RUNES, ModId, string][]) {
    const [off, now] = both(k, () => { const w = marked(R('cannon', [m])); let top = 0; for (let j = 0; j < 300; j++) { w.tick(1 / 30); w.drain(); w.towers[0].hp = w.towers[0].maxHp; top = Math.max(top, ...w[arr].slice(0, 5)); } return top; });
    assert.equal(off, 0, m); assert.ok(now > 1.5, `${m}: ${now}`);
  }
});

test('Resonance: neighbours gain 35% and the tower itself loses nothing', () => {
  const [off, now] = both('resonance', () => {
    const map = generateMap(3), w = new World(map, 3) as any, p = { x: 0, z: 0, tx: 0, tz: 0 }; pathPoint(map.paths[0], 90, p);
    const a = w.placeTower(R('bolt', ['resonator']), p.x - p.tz * 6, p.z + p.tx * 6), b = w.placeTower(R('bolt', []), p.x + p.tz * 6, p.z - p.tx * 6);
    w.tick(1 / 30); return b.stats.damage / a.stats.damage;
  });
  assert.ok(Math.abs(off - 1.2 / 0.75) < 0.01 && Math.abs(now - 1.35) < 0.01, `${off} ${now}`);
});

test('Armour: it stops part of a burn, cold cracks it, and critical hits of Arcane pass', () => {
  const armoured = (element: Recipe['element']) => () => { const w = marked({ ...R('cannon', []), element }, 0.7, 1); for (let j = 0; j < 900; j++) { w.tick(1 / 30); w.drain(); w.towers[0].hp = w.towers[0].maxHp; } return 1e6 - w.eHp[0]; };
  const [f0, f1] = both('sear', armoured('fire')), [c0, c1] = both('brittle', armoured('frost')), [a0, a1] = both('gap', armoured('arcane'));
  assert.ok(f1 < 0.8 * f0 && f1 > 0.4 * f0, `fire ${f0} ${f1}`); assert.ok(c1 > 1.3 * c0, `frost ${c0} ${c1}`); assert.ok(a1 > 1.3 * a0, `arcane ${a0} ${a1}`);
});

test('Ransom: a heavy enemy that gold has touched keeps dropping coins', () => {
  const [off, now] = both('ransom', () => { const w = marked(R('cannon', []), 0, 1); w.eMaxHp[0] = w.eHp[0] = 2000; let n = 0; const drop = w.dropCoins.bind(w); w.dropCoins = (...a: any[]) => { n += a[3]; drop(...a); }; for (let j = 0; j < 900; j++) { w.tick(1 / 30); w.drain(); w.towers[0].hp = w.towers[0].maxHp; w.eHp[0] = Math.max(200, w.eHp[0]); } return n; });
  assert.ok(now > off, `${off} ${now}`);
});

test('Ramjet: the same hit lands harder at the end of the range than up close', () => {
  const at = (d: number) => both('ramjet', () => { const w = marked(R('bolt', ['accelerate']), 0, 1), t = w.towers[0]; w.eX[0] = t.x + d * w.effectiveRange(t); w.eZ[0] = t.z; return w.hurt(0, 10, 'gold', t.id, false, 0); })[1];
  const near = at(0), mid = at(0.5) / near, end = at(1) / near; // ratios: gold in the purse adds to every hit
  assert.ok(Math.abs(end - 2.3) < 0.01 && mid < 1.5, `${mid} ${end}`);
});

test('Halo on a Focus Lens burns what comes near the tower, and the beam still holds its mark', () => {
  const [off, now] = both('halo', () => { const w = marked(R('beam', ['orbit']), 0, 3); w.towers[0].targetMode = 'first'; for (let j = 0; j < 240; j++) { w.tick(1 / 30); w.drain(); w.towers[0].hp = w.towers[0].maxHp; } return [0, 1, 2].filter((i) => w.eHp[i] < 1e6).length + (w.towers[0].beamTarget >= 0 ? 10 : 0); });
  assert.ok(now === 13 && off < 10, `${off} ${now}`);
});

test('Detonator on trial is marked as nothing on a Tesla Coil and a Kiln, and is nothing', () => {
  on('detonator', () => { for (const d of ['arc', 'summon'] as DeliveryId[]) { const a = compileRecipe(R(d, ['explosive']), 5), b = compileRecipe(R(d, []), 5); assert.deepEqual([a.aoe, a.damage, a.bulk], [b.aoe, b.damage, b.bulk], d); } });
  if (was.detonator) assert.ok(INERT.explosive?.arc && INERT.explosive?.summon);
});

test('Catalyst waits for two afflictions', () => {
  const burst = (mods: ModId[]) => both('catalyst', () => { const w = marked({ ...R('bolt', mods), element: 'fire' }, 0, 1); let n = 0; const old = w.detonate.bind(w); w.detonate = (i: number, t: any) => { const b = old(i, t); n += b ? 1 : 0; return b; }; for (let j = 0; j < 300; j++) { w.tick(1 / 30); w.drain(); w.towers[0].hp = w.towers[0].maxHp; } return n; });
  const [a0, a1] = burst(['catalyst']), [b0, b1] = burst(['catalyst', 'serrated']);
  assert.ok(a0 > 0 && a1 === 0 && b0 > 0 && b1 > 0, `${a0} ${a1} ${b0} ${b1}`);
});

test('Gravity crushes a heavy enemy with the crowd around it, and does nothing more to one alone', () => {
  const crushed = (others: number) => both('crush', () => { const w = marked(R('nova', []), 0, 1); for (let k = 0; k < others; k++) { const i = w.spawn(ENEMY_INDEX.goblin, 0, 0, 1, 90); w.eMaxHp[i] = w.eHp[i] = 1e6; } w.towers[0].cooldown = 99; w.tick(1 / 30); w.drain(); w.eHp[0] = 1e6; w.explode(w.eX[0], w.eY[0], w.eZ[0], 6, 10, 'gravity', w.towers[0].id, 0, 0, false); return 1e6 - w.eHp[0]; });
  const [l0, l1] = crushed(0), [c0, c1] = crushed(8);
  assert.ok(Math.abs(l1 - l0) < 0.01 && c1 > 1.6 * c0, `${l0} ${l1} ${c0} ${c1}`);
});

test('Seeker: an orb goes for the thick of the crowd', () => {
  const w = marked(R('cannon', ['homing']), 0, 1), far = [4.5, 5, 5.5].map((d) => w.spawn(ENEMY_INDEX.juggernaut, 0, 0, 1, 90 + d));
  w.tick(1 / 30);
  assert.ok(far.includes(w.thick(0, 2)), `${w.thick(0, 2)}`);
});

test('Conductor: two towers mark no more than one', () => {
  on('conductor', () => { const w = marked(R('cannon', ['chain']), 0, 1); w.charge(0, 0.25); w.charge(0, 0.25); assert.equal(w.eChargeBy[0], 0.25); });
});

const TRIED = ['halo', 'ramjet', 'catalyst', 'seeker', 'volley', 'longshot', 'conductor', 'detonator', 'fracture', 'ricochet', 'mitosis', 'resonance'] as const;
test('Switches off: no weapon carries a trace of them', { skip: was.volley || was.longshot }, () => {
  for (const d of ALL_DELIVERIES) for (const m of ['multishot', 'longshot'] as ModId[]) if (!INERT[m]?.[d]) {
    const s = compileRecipe(R(d, [m]), 5);
    assert.deepEqual([s.own, s.beside, s.heat], [0, 1, 1], `${d} ${m}`);
  }
});

test('A tower without runes does the same with every switch on, whatever its weapon and element', { skip: was.volley || was.longshot }, () => {
  for (const d of ALL_DELIVERIES) if (d !== 'prism') for (const element of ALL_ELEMENTS) {
    const r = { ...R(d, []), element }, before = losses(r, 9, 6);
    for (const k of TRIED) RUNES[k] = true;
    try { assert.deepEqual(losses(r, 9, 6), before, `${d} ${element}`); } finally { Object.assign(RUNES, was); }
  }
});
