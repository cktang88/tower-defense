// Work that once fell into one frame and held up the picture (docs/design/performance.md, "Hitches in a whole wave").
import { ENEMY_TYPES } from '../src/sim/enemies';
import { test } from 'node:test';
import './css-stub.mjs';
import assert from 'node:assert/strict';
import { gloss } from '../src/ui/glossary';
import { Game } from '../src/game/game';
import { bendJob, groundBend } from '../src/render/elements/ground';
import { SPELL_BAR } from '../src/render/fx/spells';

test('the end of a wave draws the interface once, with everything that happened in it', () => {
  const g = new Game(); g.newRun(3); g.world.lives = 1e6; g.startWave();
  const w = g.world as any; w.spawnQueue.length = 0; for (let i = 0; i < w.eCount; i++) w.eAlive[i] = 0; w.aliveCount = 0;
  const seen: string[] = []; g.on(() => seen.push(g.run.phase));
  for (let k = 0; k < 200 && g.run.phase === 'wave'; k++) { seen.length = 0; (g as any).runSteps(1, 1 / 30); }
  assert.notEqual(g.run.phase, 'wave'); assert.deepEqual(seen, [g.run.phase]);
  g.emit(); assert.equal(seen.length, 2, 'and it is heard again afterwards');
});

test('a text is searched for terms once, and marked the same every time', () => {
  const t = 'Chilled enemies carry its lightning twice as far. A champion is a champion.', a = gloss(t), seen = new Set<string>();
  assert.equal(gloss(t), a); assert.equal(gloss(t, { seen }), a); assert.ok(seen.size > 0);
  assert.notEqual(gloss(t, { seen }), a, 'what a card has marked already is not marked again');
  assert.equal(gloss(t, { self: [...seen][0] }).includes(`kw:${[...seen][0]}"`), false);
});

test('where the ground bends is worked out in small steps, and kept', () => {
  const job = bendJob(true); let n = 0, r = job.next(); while (!r.done) { n++; r = job.next(); }
  assert.ok(n >= 40, `${n} steps`); assert.equal(groundBend(true), r.value);
});

test('the beams of a boss\'s war cry are made ahead', () => assert.ok(SPELL_BAR.beam >= 2));

test("the boss's shape comes in steps, and is the same as in one go", async () => {
  const { getModel, modelJob } = await import('../src/render/horde/models');
  const t = ENEMY_TYPES.findIndex((e) => e.kind === 'boss'), job = modelJob(t);
  let steps = 0, r = job.next();
  while (!r.done) { steps++; r = job.next(); }
  assert.ok(steps >= 8, `${steps} steps`);
  assert.equal(getModel(t), r.value, 'made once');
  assert.equal(r.value.height, ENEMY_TYPES[t].height);
});

test("a copy of the shadow material has the original's key, or the shader built ahead is never found (Warmer.warmShadow)", async () => {
  const THREE = await import('three/webgpu'), { vec4 } = await import('three/tsl');
  const from = new THREE.NodeMaterial() as any; from.colorNode = vec4(0, 0, 0, 1); from.isShadowPassMaterial = true; from.blending = THREE.NoBlending; from.fog = false;
  const own = new from.constructor().copy(from), key = (m: any) => Object.keys(m).filter((k) => !/^(is[A-Z]|_)|^(visible|version|uuid|name|opacity|userData)$/.test(k)).map((k) => `${k}:${typeof m[k] === 'object' ? m[k] && '{}' : m[k]}`).join();
  assert.equal(key(own), key(from));
  assert.equal(own.customProgramCacheKey(), from.customProgramCacheKey());
});
