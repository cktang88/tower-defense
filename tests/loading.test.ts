// Loading rules that need no browser: only the biome being played is fetched, and nothing unused is downloaded.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three/webgpu';
import { generateMap } from '../src/sim/map';
import { buildEnvironment, environmentJob } from '../src/render/environment';
import { surfaceLog } from '../src/render/environment/surfaces';
import { planWave } from '../src/sim/waves';
import { KIT_IDS, KIT_WORLD, KIT_BUILD } from '../src/render/structures/kit';

const engine = () => ({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), quality: 'low', renderer: { shadowMap: { enabled: false }, toneMappingExposure: 1 } }) as never;
const asked = (f: () => void): Set<string> => { const n = surfaceLog.length; f(); return new Set(surfaceLog.slice(n).map((s) => s.replace(/_[cn]\.webp$/, ''))); };

test('a run on one biome never asks for another biome\'s ground, and leaving a world frees everything', () => {
  const e = engine() as unknown as { scene: THREE.Scene };
  const own = asked(() => buildEnvironment(e as never, generateMap(3, 'barrows')).leave());
  assert.deepEqual([...own].sort(), ['Grass004', 'Ground067', 'Rock023']); // drawn live here; painting it also asks for stones, litter and the snow of its mountain tops
  const hell = asked(() => buildEnvironment(e as never, generateMap(3, 'inferno')).leave());
  for (const f of ['Grass004', 'Ground037', 'Ground067', 'Snow006']) assert.ok(!hell.has(f), f);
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
  const src = ['src/render/structures/design.ts', 'src/render/structures/fortress.ts', 'src/render/economy.ts', 'src/render/barricades.ts'].map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  const named = KIT_IDS.filter((id) => id !== 'wall' && id !== 'castle' && src.includes(`'${id}'`)), sets = [...KIT_WORLD, ...KIT_BUILD];
  assert.deepEqual(named.filter((id) => !sets.includes(id)), []);
  assert.deepEqual(sets.filter((id) => !named.includes(id)), []);
});

// ---- download limits. Raise one only on purpose, and say why in docs/design/loading.md.
const KB = (f: string): number => fs.statSync(`public/assets/${f}`).size / 1024;
const LIMIT = { title: 2300, firstWave: 1800, pieces: 1400 };
test(`the title screen fetches at most ${LIMIT.title} kB of models and ground (code has its own limit in vite.config.ts)`, () => {
  const ground = ['Grass004', 'Gravel040s', 'Ground037', 'Ground067', 'Rock023', 'Snow006'].flatMap((s) => [`textures/env/${s}_c.webp`, `textures/env/${s}_n.webp`]);
  const kb = [...KIT_WORLD.map((id) => `models/structures/${id}.glb`), 'models/env/rocks.glb', 'textures/structures/detail.webp', ...ground].reduce((a, f) => a + KB(f), 0);
  assert.ok(kb < LIMIT.title, `${kb.toFixed(0)} kB`);
});
test('one picture stands before the title, and what the title shows first weighs at most 300 kB; the sharp files come after it is up', () => {
  const html = fs.readFileSync('index.html', 'utf8'), files = [...html.matchAll(/srcset="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(files, ['/assets/ui/key/title-0-1280.avif']);
  const kb = [0, 1, 2, 3].reduce((a, i) => a + KB(`ui/key/title-${i}-1280.avif`), 0); assert.ok(kb < 300, `${kb.toFixed(0)} kB`);
});
test(`the pieces towers are built from: at most ${LIMIT.pieces} kB`, () => {
  const kb = KIT_BUILD.reduce((a, id) => a + KB(`models/structures/${id}.glb`), 0);
  assert.ok(kb < LIMIT.pieces, `${kb.toFixed(0)} kB`);
});
test(`the first wave's monsters: at most ${LIMIT.firstWave} kB on any map`, () => {
  for (let seed = 2; seed < 12; seed++) {
    const kinds = new Set(planWave(1, seed, 0, 3).groups.map((g) => g.kind));
    const kb = [...kinds].reduce((a, k) => a + KB(`models/horde/${k}.glb`) + KB(`anim/${k}.bin`), 0);
    assert.ok(kb < LIMIT.firstWave, `seed ${seed}: ${[...kinds].join()} ${kb.toFixed(0)} kB`);
  }
});
