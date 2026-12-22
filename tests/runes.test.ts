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

test('Switches off: no weapon carries a trace of them', { skip: was.volley || was.longshot }, () => {
  for (const d of ALL_DELIVERIES) for (const m of ['multishot', 'longshot'] as ModId[]) if (!INERT[m]?.[d]) {
    const s = compileRecipe(R(d, [m]), 5);
    assert.deepEqual([s.own, s.beside, s.heat], [0, 1, 1], `${d} ${m}`);
  }
});

test('A tower without runes does the same with every switch on, whatever its weapon and element', { skip: was.volley || was.longshot }, () => {
  for (const d of ALL_DELIVERIES) if (d !== 'prism') for (const element of ALL_ELEMENTS) {
    const r = { ...R(d, []), element }, before = losses(r, 9, 6);
    RUNES.volley = RUNES.longshot = true;
    try { assert.deepEqual(losses(r, 9, 6), before, `${d} ${element}`); } finally { RUNES.volley = was.volley; RUNES.longshot = was.longshot; }
  }
});
