// CPU micro-bench for HordeAnimator.update alone (no rendering): a headless World at N alive units.
//   node --import tsx tools/anim/bench.mts [alive=8000] [frames=120]
import fs from 'node:fs';
import { generateMap } from '../../src/sim/map.ts';
import { World } from '../../src/sim/world.ts';
import { planWave, launchWave } from '../../src/sim/waves.ts';
import { HordeAnimator } from '../../src/render/horde/anim/animator.ts';

const [aliveS = '8000', framesS = '120'] = process.argv.slice(2);
const TARGET = Number(aliveS), FRAMES = Number(framesS);
const seed = 3;
const w = new World(generateMap(seed), seed);
w.diff.hp = 40; w.lives = 1e9; w.maxLives = 1e9; w.lastStandUsed = true;
let wave = 18;
while (w.aliveCount < TARGET) { if (w.spawnQueue.length < 3000) launchWave(w, planWave(wave++, seed)); w.tick(1 / 30); w.drain(); }
const man = JSON.parse(fs.readFileSync(new URL('../../public/assets/anim/manifest.json', import.meta.url), 'utf8'));
const an = new HordeAnimator(man);
const atk = new Float32Array(w.eX.length);
const ms: number[] = [];
let ev = 0;
for (let f = -30; f < FRAMES; f++) {
  w.tick(1 / 30); w.drain(); // like tools/horde/bench.mts: one sim tick per frame (cold caches)
  const t = performance.now();
  an.update(w, 1 / 30, atk);
  if (process.env.LOD) for (let i = 0; i < w.eCount; i++) an.lod[i] = i % 10 < 3 ? 0 : i % 10 < 6 ? 1 : 2;
  if (f >= 0) { ms.push(performance.now() - t); ev += an.eventCount; }
}
ms.sort((a, b) => a - b);
console.log(`alive=${w.aliveCount} eCount=${w.eCount} animator.update p50=${ms[ms.length >> 1].toFixed(2)} ms p90=${ms[Math.floor(ms.length * 0.9)].toFixed(2)} ms footfalls/frame=${(ev / FRAMES).toFixed(1)}`);
