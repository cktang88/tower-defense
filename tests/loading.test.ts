// Loading rules that need no browser: only the biome being played is fetched, and nothing unused is downloaded.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three/webgpu';
import { generateMap } from '../src/sim/map';
import { buildEnvironment, environmentJob } from '../src/render/environment';
import { surfaceLog } from '../src/render/environment/surfaces';
import { KIT_IDS, KIT_WORLD, KIT_BUILD } from '../src/render/structures/kit';

const engine = () => ({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), quality: 'low', renderer: { shadowMap: { enabled: false }, toneMappingExposure: 1 } }) as never;
const asked = (f: () => void): Set<string> => { const n = surfaceLog.length; f(); return new Set(surfaceLog.slice(n).map((s) => s.replace(/_[cn]\.webp$/, ''))); };

test('a run on one biome never asks for another biome\'s ground, and leaving a world frees everything', () => {
  const e = engine() as unknown as { scene: THREE.Scene };
  const own = asked(() => buildEnvironment(e as never, generateMap(3, 'barrows')).leave());
  assert.deepEqual([...own].sort(), ['Ground037', 'Ground067', 'PavingStones070', 'Rock023', 'Snow006']); // snow: its mountain tops
  const hell = asked(() => buildEnvironment(e as never, generateMap(3, 'inferno')).leave());
  for (const f of ['Ground037', 'Ground067', 'Snow006']) assert.ok(!hell.has(f), f);
  assert.equal(e.scene.children.filter((c) => c.name === 'environment').length, 0);
});

test('the light rig and fog are kept from world to world, so nothing else on screen is recompiled', () => {
  const e = engine() as unknown as { scene: THREE.Scene & { fogNode?: unknown } };
  const a = buildEnvironment(e as never, generateMap(3, 'barrows'));
  const fog = e.scene.fogNode, lights = e.scene.getObjectsByProperty('isLight', true);
  const b = buildEnvironment(e as never, generateMap(4, 'inferno'));
  a.leave(b);
  assert.equal(e.scene.fogNode, fog);
  assert.deepEqual(e.scene.getObjectsByProperty('isLight', true).map((l) => l.id), lights.map((l) => l.id));
});

test('the next act is built beside the current one in small slices, shown in one swap, and the old one is let go', () => {
  const e = engine() as unknown as { scene: THREE.Scene };
  const map = generateMap(3, 'barrows'), env = buildEnvironment(e as never, map);
  const before = env.group.children.slice();
  let slices = 0;
  for (const g = env.prepareJob('frost'); !g.next().done;) slices++;
  assert.ok(slices > 60, `${slices} slices`);
  assert.equal(env.prepared, 'frost'); assert.equal(env.biome, 'barrows');
  assert.deepEqual(env.group.children, before); // not on screen yet
  env.setBiome('frost');
  assert.equal(env.prepared, null); assert.equal(env.biome, 'frost');
  assert.ok(env.group.children.length > 10 && !env.group.children.some((c) => before.includes(c)));
});

test('building a world does not touch the scene until it is entered', () => {
  const e = engine() as unknown as { scene: THREE.Scene };
  const g = environmentJob(e as never, generateMap(5, 'frost'));
  let r = g.next(); while (!r.done) r = g.next();
  assert.equal(e.scene.children.some((c) => c.name === 'environment'), false);
  r.value.enter();
  assert.equal(e.scene.children.some((c) => c.name === 'environment'), true);
});

test('every kit piece the game names is in a loading set, and no set has a piece nothing draws', () => {
  const src = ['src/render/structures/design.ts', 'src/render/structures/fortress.ts', 'src/render/hero.ts', 'src/render/economy.ts', 'src/render/barricades.ts'].map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  const named = KIT_IDS.filter((id) => id !== 'wall' && id !== 'castle' && src.includes(`'${id}'`)), sets = [...KIT_WORLD, ...KIT_BUILD];
  assert.deepEqual(named.filter((id) => !sets.includes(id)), []);
  assert.deepEqual(sets.filter((id) => !named.includes(id)), []);
});
