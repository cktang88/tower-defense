// One weapon, one job (docs/design/archetypes.md): the best builds `tools/balance/jobs.mts` found for each weapon, measured again in short.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measure, goldOf, walk, type Build } from '../tools/balance/jobs.mts';
import type { DeliveryId, ElementId, ModId } from '../src/sim/components';

const B = (delivery: DeliveryId, element: ElementId, mods: ModId[], specs: string[]): Build => ({ r: { delivery, element, mods, when: 'none', what: 'nova' }, level: 5, specs });
const perGold = (b: Build, job: 'boss' | 'swarm', secs: number) => (1000 * measure(b, job, secs, 5)) / goldOf(b);
const LENS = B('beam', 'arcane', ['accelerate', 'accelerate', 'growing'], ['lens']);

test('one enemy: the best crowd weapons, built for it, stay under half of a Focus Lens', () => {
  const lens = perGold(LENS, 'boss', 15);
  for (const [name, b] of [
    ['Gatling', B('bolt', 'arcane', ['longshot', 'spinup', 'hex'], ['sharpshooter'])],
    ['Siege Orb', B('cannon', 'fire', ['longshot', 'accelerate', 'accelerate'], ['heavyshot'])],
    ['Tesla Coil', B('arc', 'poison', ['longshot', 'multishot', 'multishot'], ['sharpshooter'])],
    ['Pulse Obelisk', B('nova', 'fire', ['longshot', 'growing', 'giant'], ['widepulse'])],
    ['Sky Anchor', B('meteor', 'poison', ['lingering', 'multishot', 'overcharge'], ['sharpshooter'])],
  ] as const) {
    const v = perGold(b, 'boss', 25);
    assert.ok(v < 0.5 * lens, `${name} ${v.toFixed(0)} against ${lens.toFixed(0)}`);
  }
});

test('a crowd: a Focus Lens does less than a third of what a Tesla Coil does', () => {
  const coil = perGold(B('arc', 'gravity', ['multishot', 'lingering', 'multishot'], ['barrage']), 'swarm', 6);
  const lens = perGold(LENS, 'swarm', 6);
  assert.ok(lens < coil / 3, `${lens.toFixed(0)} against ${coil.toFixed(0)}`);
});

test('the Harpoon Gun: near a Focus Lens on one enemy (it hits from twice as far), next to nothing in a crowd', () => {
  const gun = B('harpoon', 'arcane', ['longshot', 'longshot'], ['sharpshooter']);
  const boss = perGold(gun, 'boss', 25), lens = perGold(LENS, 'boss', 15), swarm = perGold(gun, 'swarm', 12);
  assert.ok(boss > 0.6 * lens, `${boss.toFixed(0)} against ${lens.toFixed(0)} on one enemy`);
  const coil = perGold(B('arc', 'gravity', ['multishot', 'lingering', 'multishot'], ['barrage']), 'swarm', 6);
  assert.ok(swarm < 0.1 * coil, `${swarm.toFixed(0)} against ${coil.toFixed(0)} in a crowd`);
});

// ground set alight for nobody once burned past the limit on what one tower does to a crowd: a bare fire Obelisk did ten times what others did
test('fire is a good element for a crowd, on every weapon that burns many at once, and never several times the best of the others', () => {
  const bare = (d: DeliveryId, e: ElementId) => perGold({ r: { delivery: d, element: e, mods: [], when: 'none', what: 'nova' }, level: 3 }, 'swarm', 6);
  for (const d of ['arc', 'nova'] as const) {
    const fire = bare(d, 'fire'), rest = (['frost', 'lightning', 'gravity', 'poison', 'arcane', 'gold'] as const).map((e) => bare(d, e)), best = Math.max(...rest), usual = rest.sort((a, b) => a - b)[3];
    assert.ok(fire > usual, `${d}: fire ${fire.toFixed(0)}, others ${usual.toFixed(0)}`);
    assert.ok(fire < 2.5 * best, `${d}: fire ${fire.toFixed(0)}, best of the others ${best.toFixed(0)}`);
  }
});

test('a crowd that will not die (1500 health): poison grows on it, but is not the one answer', () => {
  const on = (delivery: DeliveryId, element: ElementId, mods: ModId[]) => walk({ r: { delivery, element, mods, when: 'none', what: 'nova' }, level: 3 });
  for (const d of ['bolt', 'cannon', 'arc'] as const) {
    const poison = on(d, 'poison', []), next = Math.max(...(['fire', 'gravity', 'arcane'] as const).map((e) => on(d, e, [])));
    assert.ok(poison < 1.35 * next, `${d}, no runes: ${poison.toFixed(0)} against ${next.toFixed(0)}`);
  }
  for (const d of ['bolt', 'summon'] as const) { // with runes that suit it: no worse than the middle of the others
    const mods: ModId[] = ['lingering', 'multishot'], rest = (['fire', 'frost', 'lightning', 'gravity', 'arcane', 'gold'] as const).map((e) => on(d, e, mods)).sort((a, b) => a - b), poison = on(d, 'poison', mods), middle = (rest[2] + rest[3]) / 2;
    assert.ok(poison > 0.95 * middle, `${d} with runes: ${poison.toFixed(0)} against ${middle.toFixed(0)}`);
  }
});
