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

test("a copy of the shadow material is what three draws a shadow with, or the shader built ahead is never found (Warmer.warmShadow)", async () => {
  const THREE = await import('three/webgpu'), { vec4, positionLocal, float } = await import('three/tsl'), { shadowCopy, solidShadows } = await import('../src/render/shadowcut');
  const from = new THREE.NodeMaterial() as any; from.colorNode = vec4(0, 0, 0, 1); from.isShadowPassMaterial = true; from.blending = THREE.NoBlending; from.fog = false;
  const r = Object.create(THREE.WebGPURenderer.prototype); r._cacheShadowNodes = new WeakMap(); r._currentSourceMaterial = null;
  Object.defineProperty(r, 'shadowMap', { value: { type: THREE.PCFShadowMap } }); solidShadows(r);
  const values = (m: any) => [...Object.keys(m).filter((k) => !/^(is[A-Z]|_)|^(version|uuid|userData)$/.test(k)).map((k) => { const v = m[k]; return `${k}: ${v?.isNode ? 'node ' + v.id : v && typeof v === 'object' ? '{}' : typeof v === 'function' ? 'fn' : v}`; }), m.customProgramCacheKey()];
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera();
  for (const make of [() => ({}), () => ({ side: THREE.DoubleSide, positionNode: positionLocal.mul(2) }), () => ({ maskNode: float(1).greaterThan(0.5), shadowSide: THREE.BackSide }), () => ({ alphaTest: 0.5, colorNode: vec4(1) })]) {
    const m = Object.assign(new THREE.MeshStandardNodeMaterial(), make()) as any, o = new THREE.Mesh(new THREE.BufferGeometry(), m);
    let drawn: string[] = [];
    r._handleObjectFunction = (_o: unknown, used: any) => { drawn = values(used); };
    scene.overrideMaterial = from; r.renderObject(o, scene, cam, o.geometry, m, null, null, null, null);
    assert.ok(drawn.length > 40); assert.deepEqual(values(shadowCopy(r, from, m)), drawn);
  }
});

test('the march nobody sees of an opening battle comes a slice a frame on screen, and ends where it does without one', async () => {
  const { LEVELS } = await import('../src/game/levels');
  for (const l of [LEVELS[0], LEVELS.at(-1)!]) {
    const start = (sight: boolean) => { const g = new Game(); g.newRun(undefined, { level: l.id }); if (sight) g.sight = () => false; g.startWave(); return g; };
    const whole = start(false), sliced = start(true) as any;
    let frames = 0; while (sliced.offstage && frames < 5000) { frames++; sliced.marchUnseen(); }
    assert.ok(frames > 0); assert.equal(sliced.offstage, null);
    const state = (g: any) => [g.run.waveTime.toFixed(6), g.world.aliveCount, [...g.world.eX.slice(0, 20)], [...g.world.eZ.slice(0, 20)]];
    assert.deepEqual(state(sliced), state(whole), l.id);
  }
});

test("nothing slows the battle so much that it looks hung", async () => {
  const g = new Game() as any; g.newRun(3); g.startWave(); g.hitStop = 0.35;
  const t0 = g.world.time; for (let k = 0; k < 12; k++) g.frame(1 / 60);
  assert.ok(g.world.time - t0 >= 0.05, `${(g.world.time - t0).toFixed(3)} s of battle in 0.2 s`);
});
