// Cost of the crowd pass alone (src/sim/crowd.ts), ms per tick at 1k / 5k / 10k / 15k alive on a real map, and what the
// crowd looks like: overlap on drawn sizes, crowding per ground cell. Same waves with collisions off and on.
//   node --import tsx tools/perf/crowdbench.mts [seed]
import { generateMap } from '../../src/sim/map';
import { World } from '../../src/sim/world';
import { planWave, launchWave } from '../../src/sim/waves';
import { overlaps, density } from '../horde/crowdstats.mts';

const seed = Number(process.argv[2] ?? 7) || 7, targets = [1000, 5000, 10000, 15000];
for (const on of [false, true]) {
  const w = new World(generateMap(seed), seed);
  w.crowd.on = on; w.heroEnabled = false; w.lives = w.maxLives = 1e9; w.lastStandUsed = true; w.diff.hp = 1e4; w.diff.speed = 0.6;
  let ms: number[] = [], tick: number[] = [];
  const step = w.crowd.step.bind(w.crowd);
  w.crowd.step = (dt) => { const a = performance.now(); step(dt); ms.push(performance.now() - a); };
  let wave = 18, at = 0;
  for (let k = 0; k < 9000 && at < targets.length; k++) {
    if (w.spawnQueue.length < 3000) launchWave(w, planWave(wave++, seed));
    const a = performance.now(); w.tick(1 / 30); tick.push(performance.now() - a); w.drain();
    if (w.aliveCount < targets[at]) { if (ms.length > 90) { ms.shift(); tick.shift(); } continue; }
    const mid = (l: number[]) => l.sort((x, y) => x - y)[l.length >> 1].toFixed(2);
    console.log(`collisions ${on ? 'on ' : 'off'} ${String(w.aliveCount).padStart(6)} alive  crowd ${mid(ms)} ms  tick ${mid(tick)} ms  ${overlaps(w)}  ${density(w)}`);
    ms = []; tick = []; at++;
  }
}
