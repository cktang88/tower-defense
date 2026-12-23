// Slow, freeze and shove follow the 80% rule too (MAX_RESIST): everything feels at least a fifth of them, and nothing is
// ever held in place for good.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World, MAX_RESIST } from '../src/sim/world';
import { generateMap, pathPoint } from '../src/sim/map';
import { AFFIX, ENEMY_INDEX, ENEMY_TYPES, type EnemyKind } from '../src/sim/enemies';

type Any = any;
const MAP = generateMap(3), S0 = 22, LEAST = 1 - MAX_RESIST, WALKERS = ENEMY_TYPES.filter((d) => !d.flying && !d.burrows).map((d) => d.kind);
const scene = (kind: EnemyKind, affix = 0, gear = 0) => {
  const w = new World(MAP, 3) as Any, p = pathPoint(MAP.paths[0], S0, { x: 0, z: 0, tx: 0, tz: 0 });
  const i = w.spawn(ENEMY_INDEX[kind], 0, affix, 1e6, S0, gear); w.eX[i] = p.x; w.eZ[i] = p.z; w.eLane[i] = 0; w.rebuildGrid(); w.countCrowd(0);
  return { w, i };
};
const run = (w: Any, sec: number, each?: (t: number) => void) => { for (let k = 0; k < sec * 40; k++) { each?.(k / 40); w.tick(1 / 40); w.drain(); } };
const frost = (w: Any, i: number) => { for (let k = 0; k < 6; k++) w.applyStatus(i, 'frost', 1); };

test('everything that walks can be frozen for at least a fifth of the usual time, the Warlord and Frozen Souls too', () => {
  for (const kind of WALKERS) for (const affix of [0, AFFIX.champion, AFFIX.frozenSoul]) for (const gear of [0, 2]) {
    const { w, i } = scene(kind, affix, gear); frost(w, i);
    assert.ok(w.eFrozen[i] >= 1.8 * LEAST - 1e-3, `${kind}, affix ${affix}, gear ${gear}: ${w.eFrozen[i]}`);
  }
});
test('a chill slows everything by at least a fifth of what it does to a goblin', () => {
  const lost = (kind: EnemyKind, affix: number) => {
    const walk = (chill: number) => { const { w, i } = scene(kind, affix); run(w, 1); const s = w.eS[i]; run(w, 3, () => { w.eChill[i] = chill; }); return w.eS[i] - s; };
    return 1 - walk(4) / walk(0);
  };
  const goblin = lost('goblin', 0);
  for (const kind of WALKERS) for (const affix of [0, AFFIX.frozenSoul]) assert.ok(lost(kind, affix) >= goblin * LEAST * 0.9, `${kind} ${affix}: ${lost(kind, affix)} of ${goblin}`);
});
test('a shove gives even the Warlord a step back, never off its feet, and shoving on and on does not stop it', () => {
  const back = (kind: EnemyKind, gear = 0) => { const { w, i } = scene(kind, 0, gear); run(w, 0.5); const s = w.eS[i]; w.applyStatus(i, 'gravity', 1); let low = s; run(w, 0.5, () => { low = Math.min(low, w.eS[i]); assert.ok(ENEMY_TYPES[ENEMY_INDEX[kind]].mass < 6 || !w.eAir[i]); }); return s - low; };
  for (const kind of ['boss', 'juggernaut', 'ogre'] as const) assert.ok(back(kind) > 0.03, `${kind}: ${back(kind)}`);
  assert.ok(back('goblin', 4) > 0.03, 'chained');
  for (const kind of ['boss', 'juggernaut', 'ogre'] as const) {
    const { w, i } = scene(kind); run(w, 20, () => { w.applyStatus(i, 'gravity', 1); w.knock(i, 1, 0, 6, 0); });
    assert.ok(w.eS[i] - S0 > w.eSpeed[i] * 20 * 0.5, `${kind} still walks: ${w.eS[i] - S0} m`);
  }
});
test('freezes in a row fade, and are fresh again after a few free seconds', () => {
  const { w, i } = scene('boss'), got: number[] = [];
  let was = 0; run(w, 12, () => { frost(w, i); if (w.eFrozen[i] > was + 0.01) got.push(w.eFrozen[i]); was = w.eFrozen[i]; });
  assert.ok(got.length >= 3); for (let k = 1; k < got.length; k++) assert.ok(got[k] < got[k - 1] * 0.6, got.join());
  run(w, 8, () => { w.eChill[i] = 0; }); frost(w, i);
  assert.ok(Math.abs(w.eFrozen[i] - got[0]) < 0.02, `${w.eFrozen[i]} after a rest, ${got[0]} at first`);
});
test('nothing is held for good, whatever is thrown at it at once: every enemy keeps walking', () => {
  for (const kind of WALKERS) {
    const { w, i } = scene(kind), p = { x: 0, z: 0, tx: 0, tz: 0 };
    const heavy = ENEMY_TYPES[ENEMY_INDEX[kind]].mass >= 6, far = MAP.paths[0].length;
    let best = S0, since = 0, longest = 0;
    run(w, 60, () => {
      if (!w.eAlive[i]) return;
      w.eHp[i] = w.eMaxHp[i]; if (w.eStatue[i]) w.eIce[i] = 0;
      frost(w, i); w.applyStatus(i, 'lightning', 1);
      if (heavy) w.applyStatus(i, 'gravity', 1);
      { w.addField('singularity', 'gravity', w.eX[i], w.eY[i], w.eZ[i], 5, 1, 0); if (w.fields.length > 3) w.fields.splice(0, w.fields.length - 3); }
      if (w.eS[i] > best + 0.2) { best = w.eS[i]; longest = Math.max(longest, since); since = 0; } else since += 1 / 40;
    });
    if (!w.eAlive[i] || best > far - 5) continue; // through the gate
    assert.ok(Math.max(longest, since) < 25 && best - S0 > 5, `${kind}: ${(best - S0).toFixed(1)} m in a minute, stuck for ${Math.max(longest, since).toFixed(1)} s`);
    void p;
  }
});

test('one black hole holds a light enemy to its end; hole after hole does not', () => {
  const caught = (sec: number, chain: boolean) => {
    const { w, i } = scene('goblin'), x = w.eX[i], z = w.eZ[i]; let held = 0, freed = 0;
    w.singularity(x, 0, z, 9, 7.5, 0, 0); // the longest there is: Collapse with the relic that lengthens it
    run(w, sec, (t) => { w.eHp[i] = w.eMaxHp[i]; if (chain && Math.round(t * 40) % 40 === 0) w.singularity(x, 0, z, 9, 7.5, 0, 0); if (w.eFury[i] > 0) freed++; else if (w.eAir[i]) held = t; });
    return { held, freed };
  };
  const one = caught(7.4, false); assert.ok(one.held > 7.2 && !one.freed, JSON.stringify(one));
  assert.ok(caught(20, true).freed > 40);
});

test('who has been held as long as may be drops where the black hole seized it, not metres back: holes in a row never keep a horde in place', () => {
  for (let n = 0; n < 9; n++) {
    const { w } = scene('goblin'), p = MAP.paths[0], at = pathPoint(p, 60, { x: 0, z: 0, tx: 0, tz: 0 }), on = pathPoint(p, 66, { x: 0, z: 0, tx: 0, tz: 0 }); let i = -1;
    for (let k = 0; k <= n; k++) i = w.spawn(ENEMY_INDEX.goblin, 0, 0, 1e6, 60, 0); // where one lands went by its number
    w.eX[i] = at.x; w.eZ[i] = at.z; w.seize(i); w.eX[i] = on.x; w.eZ[i] = on.z; w.eAir[i] = 1; w.eFury[i] = 4; // dragged on by it
    w.addField('singularity', 'gravity', on.x + on.tx, w.eY[i], on.z + on.tz, 5, 0.06, 0);
    let k = 0; for (; k < 200 && w.eAir[i]; k++) { w.tick(1 / 40); w.drain(); }
    assert.ok(k < 199 && w.eS[i] > 58, `number ${i} landed at ${w.eS[i].toFixed(1)}`);
  }
});
