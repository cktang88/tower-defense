// One projectile tower firing at a few stand-in enemies: sim + tower model + FX, no browser.
//   D=bolt EL=fire MODS=pierce,split node --import tsx tools/lightrender/shot.mts tools/fx-scenes/firing.mts out.png 640 480
// ZOOM=62 looks from the game's camera at that distance instead (YAW turns it).
// FOE=juggernaut picks the enemy. Frames are a strip in time (T, seconds of sim, comma list). Enemies are plain capsules (the horde is not loaded).
import type * as T from 'three/webgpu';
import { useNodeAssets, stage } from '../structures-scenes/node-assets.mts';
export default async (THREE: typeof T) => {
  await useNodeAssets(THREE);
  const { World } = await import('../../src/sim/world.ts');
  const { generateMap, canBuild, pathPoint, heightAt } = await import('../../src/sim/map.ts');
  const { ENEMY_INDEX, ENEMY_TYPES } = await import('../../src/sim/enemies.ts');
  const { instantiate, animateInst } = await import('../../src/render/structures/towers.ts');
  const { designTower } = await import('../../src/render/structures/design.ts');
  const { uTime } = await import('../../src/render/structures/materials.ts');
  const { FxRenderer } = await import('../../src/render/fx/index.ts');
  const { gameplayCamera } = await import('../lightrender/metrics.mts');
  const { MUZZLE } = await import('../../src/sim/muzzles.ts');
  const d = (process.env.D || 'bolt') as any, el = (process.env.EL || 'fire') as any;
  const mods = (process.env.MODS || '').split(',').filter(Boolean) as any[];
  const LV = Number(process.env.LV || 3), N = Number(process.env.N || 6);
  const times = (process.env.T || '0.6,1.2,1.8,2.4').split(',').map(Number);

  const w = new World(generateMap(3), 3);
  const P = { x: 0, z: 0, tx: 0, tz: 0 };
  // a spot beside a flat stretch of road, roughly level with it
  let spot = { x: 0, z: 0 }, S0 = 70;
  outer: for (let s0 = 60; s0 < 400; s0 += 10) {
    pathPoint(w.map.paths[0], s0, P);
    const ry = heightAt(w.map, P.x, P.z);
    for (let off = 8; off < 14; off += 0.5) for (const sg of [1, -1]) {
      const x = P.x - P.tz * off * sg, z = P.z + P.tx * off * sg;
      if (canBuild(w.map, x, z) && Math.abs(heightAt(w.map, x, z) - ry) < 0.8) { spot = { x, z }; S0 = s0; break outer; }
    }
  }
  const t = w.placeTower({ delivery: d, element: el, mods, when: 'none', what: 'recast' }, spot.x, spot.z);
  t.level = LV; (w as any).recompileAll?.();
  for (let k = 0; k < N; k++) w.spawn((ENEMY_INDEX as any)[process.env.FOE || 'goblin'], 0, 0, 400, S0 - 14 + k * 3.5);

  const scene = stage(THREE, 400);
  const ground = scene.children.find((o: any) => o.isMesh) as T.Mesh; ground.position.set(t.x, t.y - 0.02, t.z);
  const inst = instantiate(designTower(t.recipe, LV), undefined, false);
  inst.rig = MUZZLE[d]; inst.root.position.set(t.x, t.y, t.z); scene.add(inst.root);
  // DOM stubs for the damage-number overlay (FxRenderer draws numbers on a 2D canvas; not rendered here)
  const g: any = globalThis;
  const noop: any = new Proxy(() => noop, { get: () => noop, set: () => true, apply: () => noop });
  const el2d = () => ({ style: {}, clientWidth: 640, clientHeight: 480, width: 0, height: 0, appendChild() {}, getContext: () => noop });
  g.document ??= {}; const ce = g.document.createElement?.bind(g.document);
  g.document.createElement = (tag: string) => (tag === 'canvas' || !ce ? el2d() : ce(tag)); g.document.body ??= el2d();
  g.getComputedStyle ??= () => ({ position: 'relative' }); g.devicePixelRatio ??= 1;
  const engine: any = { scene, camera: null, quality: 'high', fx: null, renderer: { domElement: { parentElement: el2d() } } };
  const camera = new THREE.PerspectiveCamera(42, 4 / 3, 0.3, 500);
  engine.camera = camera;
  const fx = new FxRenderer(engine);
  if (!scene.children.includes(fx.group)) scene.add(fx.group);
  fx.groundAt = (x: number, z: number) => heightAt(w.map, x, z);
  fx.foeAt = (i, serial, o) => { if (!w.eAlive[i] || (serial >= 0 && w.eSerial[i] !== serial)) return false; o.x = w.eX[i]; o.y = w.hitY(i); o.z = w.eZ[i]; o.r = ENEMY_TYPES[w.eType[i]].radius * w.eScale[i] * 0.7; return true; };
  const foes: T.Mesh[] = [];
  const foeMat = new THREE.MeshStandardNodeMaterial({ color: 0x6a3a2a, roughness: 0.8 });
  for (let k = 0; k < N; k++) { const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.45, 0.9, 4, 8), foeMat); scene.add(m); foes.push(m); }
  let simT = 0;
  const step = (until: number) => {
    while (simT < until) {
      const dt = 1 / 60; simT += dt;
      w.tick(dt);
      const out = w.drain();
      uTime.value = simT;
      if (d === 'harpoon') { inst.load = 1 - Math.min(1, Math.max(0, t.cooldown) * t.stats.rate); inst.wind = inst.load < 1 ? 1 : 0; }
      animateInst(inst, dt, simT, t.aimYaw, t.aimPitch, Math.min(1, t.firing), true);
      fx.frame({ projectiles: w.projectiles, fields: w.fields, beams: w.beams, events: out.events, numbers: [], dt, time: simT, alive: w.aliveCount, towers: w.towers });
    }
    for (let k = 0; k < N; k++) {
      const alive = w.eAlive[k]; foes[k].visible = !!alive;
      const h = ENEMY_TYPES[w.eType[k]].height * w.eScale[k];
      foes[k].position.set(w.eX[k], w.eY[k] + h * 0.5, w.eZ[k]); foes[k].scale.setScalar(h / 1.8);
    }
    // camera: beside and behind the tower, looking along its aim toward what it shoots at
    const tg = t.aimTarget !== undefined && t.aimTarget >= 0 && w.eAlive[t.aimTarget] ? t.aimTarget : 0;
    const ex = w.eX[tg], ez = w.eZ[tg];
    const fx0 = ex - t.x, fz0 = ez - t.z, fl = Math.hypot(fx0, fz0) || 1, ux = fx0 / fl, uz = fz0 / fl;
    const D = Number(process.env.CAM || 1);
    camera.position.set(t.x - ux * 7 * D + uz * 9 * D, t.y + 8 * D, t.z - uz * 7 * D - ux * 9 * D);
    camera.lookAt(t.x + ux * fl * 0.45, t.y + 3, t.z + uz * fl * 0.45); camera.updateMatrixWorld(); camera.updateProjectionMatrix();
    if (process.env.ZOOM) camera.copy(gameplayCamera(new THREE.Vector3(t.x + ux * 3, t.y + 1, t.z + uz * 3), Number(process.env.ZOOM), 0.98, Number(process.env.YAW || 0), Number(process.env.ASPECT || 4 / 3)));
    if (process.env.LR_DEBUG) console.log("tower", t.x.toFixed(1), t.y.toFixed(1), t.z.toFixed(1), "foe0", ex.toFixed(1), w.eY[0].toFixed(1), ez.toFixed(1), "cam", camera.position.toArray().map((n) => n.toFixed(1)).join(), "aim", t.aimYaw.toFixed(2), t.aimPitch.toFixed(2), "projs", w.projectiles.filter((p) => p.active).length);
  };
  return { scene, camera, frames: times.map((tt) => ({ t: tt, before: () => step(tt) })) };
};
