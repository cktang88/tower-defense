// A path does what its card says on every weapon it is offered to, straight or through a Prism.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PATHS } from '../src/sim/paths';
import { World } from '../src/sim/world';
import { generateMap } from '../src/sim/map';
import { ENEMY_INDEX } from '../src/sim/enemies';
import { CATACLYSM_HIT } from '../src/sim/specs';
import { ALL_DELIVERIES, type DeliveryId } from '../src/sim/components';

const map = generateMap(5, 'barrows', 0), K = 60, px = map.paths[0].pts[K * 2], pz = map.paths[0].pts[K * 2 + 1];
/** a level 9 tower beside the road and one ogre that never dies nor moves; `watch` sees every tick */
function range(delivery: DeliveryId, specs: string[], prism: boolean, seconds: number, watch: (w: World) => void) {
  const w = new World(map, 5);
  const t = w.placeTower({ delivery, element: 'fire', mods: [], when: 'none', what: 'nova' }, px + 4, pz + 3);
  t.level = 9; t.specs = specs; w.recompile(t);
  if (prism) { const L = w.placeTower({ delivery: 'prism', element: 'fire', mods: [], when: 'none', what: 'nova' }, px + 8, pz + 4); assert.ok(w.route(t.id, L.id)); }
  const i = w.spawn(ENEMY_INDEX.ogre, 0, 0, 1e6), [on] = delivery === 'spring' ? w.plates.platesOf(t) : delivery === 'wrecker' ? [w.wreckers.lineOf(t)!] : [{ x: px, z: pz }]; // a plate wants it on top, a ball under it
  for (let s = 0; s < seconds * 30; s++) { t.hp = t.maxHp; w.eS[i] = K; w.eX[i] = on.x; w.eZ[i] = on.z; w.tick(1 / 30); watch(w); w.drain(); }
  return t;
}

/** the paths from before 23 December 2026 (PATHS2=0); the new ones have tests/paths2.test.ts and paths3.test.ts */
const old = (name: string, f: () => void) => test(name, () => { const was = PATHS.on; PATHS.on = false; try { f(); } finally { PATHS.on = was; } });
old('Cataclysm Engine calls its meteor, at the same strength, from every weapon and through a Prism', () => {
  for (const d of ALL_DELIVERIES) for (const prism of [false, true]) {
    if (d === 'prism' || (prism && !['bolt', 'cannon', 'beam', 'arc'].includes(d))) continue;
    const seen = new Set<object>(); let best = 0;
    const t = range(d, ['sharpshooter', 'tempest', 'cataclysm'], prism, d === 'meteor' || d === 'summon' ? 45 : d === 'boulder' ? 160 : d === 'spring' || d === 'wrecker' ? 100 : d === 'harpoon' ? 60 : d === 'cannon' ? 45 : 20, (w) => { for (const m of (w as any).pending) if (m.gen === 1 && !seen.has(m)) { seen.add(m); best = Math.max(best, m.damage); } });
    const name = d + (prism ? ' through a Prism' : '');
    assert.ok(seen.size > 0, `${name} never calls one`);
    if (d !== 'beam') assert.ok(Math.abs(best / t.stats.damage - CATACLYSM_HIT) < 1e-6, `${name}: ×${best / t.stats.damage}`); // a beam's hit grows as it burns
  }
});

old('a Pulse Obelisk reaches as far as its ring says, and more range is a wider pulse', () => {
  const nova = (mods: string[], specs: string[], dy = 0) => {
    const w = new World(map, 5);
    const t = w.placeTower({ delivery: 'nova', element: 'fire', mods: mods as [], when: 'none', what: 'nova' }, px + 4, pz + 3);
    t.level = 9; t.specs = specs; t.y += dy; w.recompile(t);
    const hit = (d: number) => { // does a pulse touch a foe d metres away?
      const i = w.spawn(ENEMY_INDEX.imp, 0, 0, 1e6), hp = w.eHp[i];
      for (let s = 0; s < 90; s++) { w.eX[i] = t.x + d; w.eZ[i] = t.z; w.tick(1 / 30); w.drain(); }
      const touched = w.eHp[i] < hp; w.hurt(i, 1e15, 'arcane', 0, false, 9); return touched;
    };
    const r = w.effectiveRange(t);
    assert.ok(hit(r - 0.5), `${mods}/${specs}: short of its ring of ${r}`); assert.ok(!hit(r + 1.5), `${mods}/${specs}: past its ring of ${r}`);
    return r;
  };
  const plain = nova([], []);
  assert.ok(Math.abs(nova([], ['sharpshooter']) / plain - 1.35) < 1e-6);
  assert.ok(Math.abs(nova([], ['widepulse']) / plain - 1.2) < 1e-6);
  assert.equal(nova([], [], 10), plain, 'standing high does not widen a pulse');
  nova(['growing'], []); nova(['giant'], []); nova(['longshot'], []);
});
