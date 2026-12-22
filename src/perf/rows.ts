// The steady-state half of ?perf=1: where the frame's time goes, how much is drawn, and whether the battle keeps its pace.
import type { Game } from '../game/game';
import type { HordeRenderer } from '../render/horde';
import type { Engine } from '../render/engine';
import { fxSkipped } from '../render/fx/view';
import { perf } from './monitor';
import type { Quality } from './quality';
import { perfRow } from './readout';

export function mountRows(o: { game: Game; engine: Engine; horde: HordeRenderer; quality: Quality }): void {
  const { game, engine, horde } = o, r = engine.renderer;
  perfRow(() => {
    const parts = [...perf.mean].filter(([, ms]) => ms >= 0.05).sort((a, b) => b[1] - a[1]);
    return `CPU ${parts.reduce((s, [, ms]) => s + ms, 0).toFixed(1)} ms: ${parts.slice(0, 9).map(([n, ms]) => `${n} ${ms.toFixed(1)}`).join(', ')}`;
  });
  // graphics card time, where the browser lets us ask (Chrome rounds it to 0.1 ms)
  let gpu = 0, busy = false;
  if (engine.gpuTimer) perfRow(() => {
    if (!busy) { busy = true; Promise.resolve(r.resolveTimestampsAsync('render')).then((ms) => { if (typeof ms === 'number' && ms > 0) gpu = ms; }).catch(() => {}).finally(() => { busy = false; }); }
    return gpu ? `Graphics card ${gpu.toFixed(1)} ms` : 'Graphics card: no timing from this browser yet';
  });
  perfRow(() => {
    const i = r.info.render, l = horde.lodCount, c = r.domElement;
    return `${game.world.aliveCount} foes (drawn ${l[0]} near, ${l[1]} crowd, ${l[2]} far, ${l[3]} as quads; ${horde.culled} out of view) · ${i.drawCalls} draw calls · ${(i.triangles / 1e6).toFixed(2)}M triangles · ${c.width}x${c.height}`;
  });
  perfRow(() => `Effect pieces left out: ${fxSkipped.last} (out of view, under 2 px, or over their share of the screen)`);
  perfRow(() => `Quality ${o.quality.governor.label}`);
  perfRow(() => {
    const k = game.clock;
    return `Battle step ${k.cost.toFixed(1)} ms${k.pace < 0.97 ? ` · BATTLE AT ${(k.pace * 100).toFixed(0)}% SPEED (computer can't keep up)` : ''}${k.dropped > 1 ? ` · ${k.dropped.toFixed(0)} s lost so far` : ''}`;
  });
}
