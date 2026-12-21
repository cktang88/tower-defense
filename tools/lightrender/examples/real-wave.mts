// A real wave in Node (tools/lightrender/stage.mts). Shoot with LR_ACES=1 for the game's brightness.
//   LR_ACES=1 WAVE=9 ADAPT=frost:0.3 TOWERS=frost,fire SEC=24 DIST=62 node --import tsx tools/lightrender/shot.mts tools/lightrender/examples/real-wave.mts out.png 1280 720
// DBG=mask,mask: one picture per HordeRenderer.debugTerms mask. LOOK=gear. FXOFF=1.
import type * as T from 'three/webgpu';
import { stage } from '../stage.mts';

export default async (THREE: typeof T) => {
  const s = await stage(THREE, {
    wave: Number(process.env.WAVE ?? 9), seed: Number(process.env.SEED ?? 3), seconds: Number(process.env.SEC ?? 24), dist: Number(process.env.DIST ?? 62), look: process.env.LOOK as 'gear' | undefined,
    adapted: Object.fromEntries((process.env.ADAPT ?? '').split(',').filter(Boolean).map((q) => { const [e, v] = q.split(':'); return [e, Number(v ?? 0.3)]; })), towers: (process.env.TOWERS ?? '').split(',').filter(Boolean),
  });
  const w = s.w, n = { alive: w.aliveCount, geared: 0, statues: 0, fury: 0, burning: 0 };
  for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) { if (w.eTrait[i]) n.geared++; if (w.eStatue[i]) n.statues++; if (w.eFury[i] > 0) n.fury++; if (w.eBurn[i] > 0) n.burning++; }
  console.log('biome', s.game.biome, 'towers', s.built, JSON.stringify(n));
  if (process.env.FXOFF) { s.fx.group.visible = false; s.horde.status.pool.mesh.visible = false; }
  if (process.env.VAR) { // body light variants: fill,value,rimK;...
    const m = await import('../../../src/render/horde/material.ts');
    return { scene: s.scene, camera: s.camera, frames: process.env.VAR.split(';').map((q, t) => ({ t, before: () => { const [f, v, r] = q.split(',').map(Number); m.hordeFill.value = f; m.hordeValue.value = v; m.hordeRimK.value = r; } })) };
  }
  const dbg = (process.env.DBG ?? '0').split(',').map(Number);
  return { scene: s.scene, camera: s.camera, frames: dbg.map((m) => ({ t: m, before: () => { s.horde.debugTerms.value = m; } })) };
};
