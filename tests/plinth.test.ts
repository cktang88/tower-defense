import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, canBuild, heightAt, LAYOUTS } from '../src/sim/map';
import { computeLayout } from '../src/render/environment/layout';
import { drawnGround } from '../src/render/environment/ledges';
import { plinthAt, plinthGeo, halfAt, edgeAt } from '../src/render/structures/plinth';

test('no tower hangs: on every building place of every map its plinth goes into the drawn ground all round, never narrower at the foot', () => {
  const R = 1.8; let spots = 0, made = 0, tall = 0, most = 0;
  for (let l = 0; l < LAYOUTS.length; l++) {
    const map = generateMap(3, 'barrows', l); computeLayout(map, true); const ground = drawnGround(map);
    for (let x = -93; x <= 93; x += 1.5) for (let z = -93; z <= 93; z += 1.5) {
      if (!canBuild(map, x, z)) continue; spots++;
      const y = heightAt(map, x, z), p = plinthAt(ground, x, y, z, R), d = p?.deep ?? 0.26, at = (u: number): [number, number] => p ? edgeAt(p, halfAt(p, R, d), u) : [Math.cos(u * Math.PI / 2) * R, Math.sin(u * Math.PI / 2) * R]; assert.ok(!p || p.batter >= 0);
      for (let u = 0; u < 4; u += 0.09) { const [a, b] = at(u), gap = y - d - ground(x + a, z + b); assert.ok(gap < 0.02, `${LAYOUTS[l].name} ${x}, ${z}: ${gap.toFixed(2)} m of air under the foot`); }
      if (!p) continue; made++; if (d > 7.4) tall++;
      if (d > 7.4 || spots % 97 === 0) { const g = plinthGeo(ground, x, y, z, R, p); g.computeBoundingBox(); most = Math.max(most, g.getAttribute('position').count / 3); assert.ok(g.boundingBox!.max.y > d - 0.2); g.dispose(); }
    }
  }
  if (process.env.SHOW) console.log({ spots, made, tall, most });
  assert.ok(most < 3300, `${most} triangles`);
});
