// Armour is a share of each tower hit, the same all run long, and whatever gets past it always counts (World.hurt).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world';
import { generateMap } from '../src/sim/map';
import { AFFIX, ENEMY_INDEX, ENEMY_TYPES, armorShare } from '../src/sim/enemies';
import type { ElementId, ModId } from '../src/sim/components';

const MAP = generateMap(3), HP = 1e5;
const SMALL: ModId[] = ['multishot', 'accelerate'];

/** what one hit of a tower takes from an enemy of this kind, and how large the hit was */
function hit(type: number, level: number, mods: ModId[], element: ElementId = 'arcane', affix = 0) {
  const w = new World(MAP, 3) as any;
  w.rnd = () => 0.999;
  const t = w.placeTower({ delivery: 'bolt', element, mods, when: 'none', what: 'nova' }, 0, 60);
  t.level = level; w.recompile(t);
  const i = w.spawn(type, 0, affix, 1, 40);
  w.eMaxHp[i] = w.eHp[i] = HP; w.eShield[i] = 0; w.eBuried[i] = 0;
  const amount = t.stats.damage;
  w.hurt(i, amount, element, t.id, false, 0);
  return { took: HP - w.eHp[i], amount, w, i, t };
}

test('Lance Tip pays against every armoured enemy, small hits or large, at every level', () => {
  for (const d of ENEMY_TYPES) if (d.armor >= 0.3) for (const level of [1, 5, 9]) {
    const plain = hit(ENEMY_INDEX[d.kind], level, SMALL), lance = hit(ENEMY_INDEX[d.kind], level, [...SMALL, 'pierce']);
    const gain = lance.took / lance.amount / (plain.took / plain.amount);
    assert.ok(gain >= 1.2, `${d.kind} at level ${level}: ${gain.toFixed(2)} times as much gets through`);
  }
});

test('the share does not change with the size of the hit, and never passes 80%', () => {
  for (const d of ENEMY_TYPES) {
    const of = (level: number) => { const h = hit(ENEMY_INDEX[d.kind], level, SMALL); return h.took / h.amount; };
    assert.ok(Math.abs(of(1) - of(9)) < 1e-3, d.kind);
    assert.ok(armorShare(d, true) <= 0.8 && armorShare(d, true) >= d.armor, d.kind);
  }
  const chief = hit(ENEMY_INDEX.orc, 1, [], 'arcane', AFFIX.champion), orc = hit(ENEMY_INDEX.orc, 1, []); // without runes: a Ramjet far from its tower multiplies both
  assert.ok(Math.abs(orc.took / orc.amount - chief.took / chief.amount - 0.1) < 0.01, 'a champion stops 10 points more');
});

test('lightning passes armour, and the window says what the picked tower gets through', () => {
  const j = ENEMY_INDEX.juggernaut, bolt = hit(j, 5, SMALL), zap = hit(j, 5, SMALL, 'lightning');
  assert.equal(zap.w.getsThrough(zap.t, zap.i), 1);
  assert.ok(Math.abs(bolt.w.getsThrough(bolt.t, bolt.i) - 0.3) < 1e-6);
  const lance = hit(j, 5, [...SMALL, 'pierce']);
  assert.ok(Math.abs(lance.w.getsThrough(lance.t, lance.i) - 0.65) < 1e-6);
});

test('a hit that armour mostly stops says so, and so does one that gets past it', () => {
  const cue = (mods: ModId[]) => hit(ENEMY_INDEX.juggernaut, 5, mods).w.drain().events.find((e: any) => e.t === 'armour')?.through;
  assert.equal(cue(SMALL), false);
  assert.equal(cue([...SMALL, 'pierce']), true);
});

test('a save from when armour was a flat number loads with the share', () => {
  const { w, i } = hit(ENEMY_INDEX.juggernaut, 1, SMALL), set = (v: number) => { w.eArmor[i] = v; const s = w.saveHorde(); const n = new World(MAP, 3) as any; n.loadHorde(s); return n.eArmor[0]; };
  assert.ok(Math.abs(set(30) - 0.7) < 1e-6);
  assert.ok(Math.abs(set(0.42) - 0.42) < 1e-6, 'armour that was chipped stays chipped');
});
