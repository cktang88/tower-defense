// A path does what its card says on every weapon it is offered to, straight or through a Prism.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world';
import { generateMap } from '../src/sim/map';
import { ENEMY_INDEX } from '../src/sim/enemies';
import { CATACLYSM_HIT } from '../src/sim/specs';
import { ALL_DELIVERIES, type DeliveryId } from '../src/sim/components';

const map = generateMap(5, 'barrows', 0), K = 60, px = map.paths[0].pts[K * 2], pz = map.paths[0].pts[K * 2 + 1];
/** a level 9 tower beside the road and one ogre that never dies nor moves; `watch` sees every tick */
function range(delivery: DeliveryId, specs: string[], prism: boolean, seconds: number, watch: (w: World) => void) {
  const w = new World(map, 5); w.heroEnabled = false;
  const t = w.placeTower({ delivery, element: 'fire', mods: [], when: 'none', what: 'nova' }, px + 4, pz + 3);
  t.level = 9; t.specs = specs; w.recompile(t);
  if (prism) { const L = w.placeTower({ delivery: 'prism', element: 'fire', mods: [], when: 'none', what: 'nova' }, px + 8, pz + 4); assert.ok(w.route(t.id, L.id)); }
  const i = w.spawn(ENEMY_INDEX.ogre, 0, 0, 1e6);
  for (let s = 0; s < seconds * 30; s++) { w.eS[i] = K; w.eX[i] = px; w.eZ[i] = pz; w.tick(1 / 30); watch(w); w.drain(); }
  return t;
}

test('Cataclysm Engine calls its meteor, at the same strength, from every weapon and through a Prism', () => {
  for (const d of ALL_DELIVERIES) for (const prism of [false, true]) {
    if (d === 'prism' || (prism && !['bolt', 'cannon', 'beam', 'arc'].includes(d))) continue;
    const seen = new Set<object>(); let best = 0;
    const t = range(d, ['sharpshooter', 'tempest', 'cataclysm'], prism, d === 'meteor' || d === 'summon' ? 45 : 20, (w) => { for (const m of (w as any).pending) if (m.gen === 1 && !seen.has(m)) { seen.add(m); best = Math.max(best, m.damage); } });
    const name = d + (prism ? ' through a Prism' : '');
    assert.ok(seen.size > 0, `${name} never calls one`);
    if (d !== 'beam') assert.ok(Math.abs(best / t.stats.damage - CATACLYSM_HIT) < 1e-6, `${name}: ×${best / t.stats.damage}`); // a beam's hit grows as it burns
  }
});
