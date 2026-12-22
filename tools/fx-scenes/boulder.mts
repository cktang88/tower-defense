// One boulder rolling through a real wave, in Node: sim, cradle, stone, horde and effects (no post stack).
//   LR_ACES=1 EL=fire MODS= WAVE=8 SEC=22 DIST=62 T=0,0.8,1.6 node --import tsx tools/lightrender/shot.mts tools/fx-scenes/boulder.mts out.png 800 500
// T: seconds after the stone starts to roll, one picture each. LAYOUT-SEED: SEED. DIR=1 for a stone that chases them. AT: the camera looks this far along the course.
import type * as T from 'three/webgpu';
import { stage } from '../lightrender/stage.mts';

export default async (THREE: typeof T) => {
  const E = process.env, el = (E.EL ?? 'fire') as any, mods = (E.MODS ?? '').split(',').filter(Boolean) as any[], dist = Number(E.DIST ?? 62), W = Number(process.argv[4] ?? 800), H = Number(process.argv[5] ?? 500);
  const s = await stage(THREE, { wave: Number(E.WAVE ?? 8), seed: Number(E.SEED ?? 3), seconds: Number(E.SEC ?? 22), dist, w: W, h: H });
  const { courses } = await import('../../src/sim/boulder.ts');
  const { canBuild, heightAt, pathPoint } = await import('../../src/sim/map.ts');
  const { instantiate, animateInst } = await import('../../src/render/structures/towers.ts');
  const { designTower } = await import('../../src/render/structures/design.ts');
  const { FxRenderer } = await import('../../src/render/fx/index.ts');
  const { setLand } = await import('../../src/render/fx/land.ts');
  const { useNodeAssets } = await import('../structures-scenes/node-assets.mts');
  await useNodeAssets(THREE);
  const w = s.w, m = w.map, P = { x: 0, z: 0, tx: 0, tz: 0 };
  // the spot whose stone meets the most of them
  let best: any = null;
  for (let x = -80; x <= 80; x += 4) for (let z = -60; z <= 80; z += 4) if (canBuild(m, x, z)) for (const c of courses(m, x, heightAt(m, x, z), z, 13, 11)) {
    if (c.dir !== Number(E.DIR ?? -1) || c.length < 40) continue;
    let n = 0; for (let d = 6; d < 40; d += 3) { pathPoint(m.paths[c.path], c.s + c.dir * d, P); n += w.nearAt(P.x, heightAt(m, P.x, P.z) + 1, P.z, 3).length; }
    if (!best || n > best.n) best = { n, c, x, z };
  }
  const recipe = { delivery: 'boulder', element: el, mods, when: 'none', what: 'nova' } as any;
  const t = w.placeTower(recipe, best.x, best.z); t.way = best.c.key; t.level = Number(E.LV ?? 1); w.recompile(t); t.cooldown = 0;
  console.log('meets', best.n, 'way', Math.round(best.c.length), 'm');
  const inst = instantiate(designTower(recipe, t.level), undefined, false); inst.root.position.set(t.x, t.y, t.z); s.scene.add(inst.root);
  // no DOM here: the damage numbers get a canvas that draws nothing
  const g: any = globalThis, noop: any = new Proxy(() => noop, { get: () => noop, set: () => true, apply: () => noop });
  const box = () => ({ style: {}, clientWidth: W, clientHeight: H, width: 0, height: 0, appendChild() {}, getContext: () => noop });
  g.document ??= {}; const ce = g.document.createElement?.bind(g.document);
  g.document.createElement = (tag: string) => (tag === 'canvas' || !ce ? box() : ce(tag)); g.getComputedStyle ??= () => ({ position: 'relative' }); g.devicePixelRatio ??= 1;
  const engine: any = { scene: s.scene, camera: s.camera, quality: 'high', fx: null, renderer: { domElement: { parentElement: box() } } };
  setLand(m);
  const fx: any = new FxRenderer(engine); fx.groundAt = (x: number, z: number) => heightAt(m, x, z); fx.numbers.frame = () => {}; fx.numbers.spawn = () => {};
  fx.flip.use(await (await import('../fxbake/pictures.mts')).flipPictures(THREE)); // the recorded smoke and fire
  let time = 100;
  const play = (sec: number) => {
    for (let q = 0; q < sec - 1e-6; q += 1 / 60) {
      s.game.update(1 / 60); const out = w.drain(); time += 1 / 60; s.draw(1 / 60, out.events);
      (inst as any).load = 1 - Math.min(1, Math.max(0, t.cooldown) * t.stats.rate); inst.wind = (inst as any).load < 1 ? 1 : 0;
      animateInst(inst, 1 / 60, time, t.aimYaw, 0, 0, true);
      fx.frame({ stones: w.boulders.stones, projectiles: w.projectiles, fields: w.fields, beams: w.beams, events: out.events, numbers: [], dt: 1 / 60, time, alive: w.aliveCount, towers: w.towers });
    }
  };
  for (let k = 0; k < 600 && !w.boulders.stones.some((b: any) => b.state === 1); k++) play(1 / 60);
  pathPoint(m.paths[best.c.path], best.c.s + best.c.dir * Number(E.AT ?? 14), P);
  const pitch = Number(E.PITCH ?? 0.98), y = heightAt(m, P.x, P.z); s.camera.position.set(P.x, y + Math.sin(pitch) * dist, P.z + Math.cos(pitch) * dist); s.camera.lookAt(P.x, y, P.z); s.camera.updateMatrixWorld();
  let now = 0;
  const step = (to: number) => {
    play(to - now); now = to;
    const b = w.boulders.stones[0]; console.log(`${to}s`, b ? `v ${b.v.toFixed(1)} hit ${b.bodies}` : 'gone', 'flying', (() => { let n = 0; for (let i = 0; i < w.eCount; i++) if (w.eAir[i] && (w.eAlive[i] || w.eDying[i] > 0)) n++; return n; })(), 'dealt', Math.round(t.damageDealt));
  };
  return { scene: s.scene, camera: s.camera, frames: (E.T ?? '0,0.8,1.6').split(',').map(Number).map((q) => ({ t: q, before: () => step(q) })) };
};
