// Area-tower part render: one nova / mine / summon / meteor tower (env AREA=nova|mine|summon|meteor, MODS=a,b)
// running in a real sim against a column of grunts, drawn with the real tower model + FxRenderer, as a strip.
//   AREA=mine node --import tsx tools/lightrender/shot.mts tools/lightrender/examples/area-towers.mts out.png 480 360
// Frames are sim times (s). No horde renderer: enemies are grey capsules.
import type * as T from 'three/webgpu';

export default async (THREE: typeof T) => {
  const g = globalThis as any;
  // DamageNumbers draws on a 2D canvas: give it a no-op context
  const noop: any = new Proxy(() => noop, { get: () => noop, apply: () => noop });
  const fakeEl = () => ({ style: {}, width: 1, height: 1, getContext: () => noop, appendChild() {}, addEventListener() {}, getRootNode() { return this; } });
  const origCreate = g.document.createElement;
  g.document.createElement = (tag: string) => (tag === 'canvas' ? fakeEl() : origCreate(tag));
  g.getComputedStyle = () => ({ position: 'relative' });

  const AREA = (process.env.AREA ?? 'mine') as 'nova' | 'mine' | 'summon' | 'meteor';
  const MODS = (process.env.MODS ? process.env.MODS.split(',') : []) as any[];
  const EL = (process.env.EL ?? 'fire') as any;
  const { generateMap, heightAt, pathPoint, canBuild } = await import('../../../src/sim/map.ts');
  const { World } = await import('../../../src/sim/world.ts');
  const { designTower } = await import('../../../src/render/structures/design.ts');
  const { instantiate, animateInst } = await import('../../../src/render/structures/towers.ts');
  const { FxRenderer } = await import('../../../src/render/fx/index.ts');
  const { useNodeAssets } = await import('../../structures-scenes/node-assets.mts');
  await useNodeAssets(THREE); // kit bodies, as in the game

  const seed = 3, map = generateMap(seed), w = new World(map, seed);
  const p = map.paths[0], pp = { x: 0, z: 0, tx: 0, tz: 0 };
  let tw: any = null, s0 = 0;
  for (let s = 60; s < p.length - 20 && !tw; s += 3) {
    pathPoint(p, s, pp);
    for (const off of [8, -8, 10, -10]) {
      const x = pp.x + pp.tz * off, z = pp.z - pp.tx * off;
      if (canBuild(map, x, z)) { tw = w.placeTower({ delivery: AREA, element: EL, mods: MODS, when: 'none', what: 'nova' }, x, z); s0 = s; break; }
    }
  }
  tw.level = Number(process.env.LEVEL ?? 3); w.recompile(tw);
  for (let k = 0; k < 30; k++) w.spawn(0, 0, 0, 40, Math.max(0, s0 - 16 - k * 0.8));

  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x2a2e36);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a2e22, 1.3));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.4); sun.position.set(20, 40, 12); scene.add(sun);
  const gy = heightAt(map, tw.x, tw.z);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardNodeMaterial({ color: 0x5a4c3a, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(tw.x, gy - 4, tw.z); scene.add(ground);
  // the road as a lighter strip of dots
  const roadM = new THREE.MeshStandardNodeMaterial({ color: 0x8a7a5e, roughness: 1 });
  for (let s = s0 - 40; s < s0 + 30; s += 1) { pathPoint(p, s, pp); const m = new THREE.Mesh(new THREE.CircleGeometry(2.6, 10), roadM); m.rotation.x = -Math.PI / 2; m.position.set(pp.x, heightAt(map, pp.x, pp.z) + 0.02, pp.z); scene.add(m); }
  // the tower's pad (terrain is not drawn)
  { const m = new THREE.Mesh(new THREE.CircleGeometry(4, 16), new THREE.MeshStandardNodeMaterial({ color: 0x5f5a50, roughness: 1 })); m.rotation.x = -Math.PI / 2; m.position.set(tw.x, gy + 0.01, tw.z); scene.add(m); }

  // plain lit stone stand-in material: the structure shader wants the game's environment
  const inst = instantiate(designTower(tw.recipe, tw.level), new THREE.MeshStandardNodeMaterial({ color: 0x8a8478, roughness: 0.85 }), false);
  inst.root.position.set(tw.x, tw.y, tw.z);
  if (AREA === 'summon') inst.root.rotation.y = tw.aimYaw;
  scene.add(inst.root);
  const camera = new THREE.PerspectiveCamera(42, 4 / 3, 0.5, 600);
  const fwd = AREA === 'summon' ? tw.aimYaw : Math.atan2(pp.x - tw.x, pp.z - tw.z);
  pathPoint(p, s0 - Number(process.env.LOOKBACK ?? 10), pp);
  const fx0 = AREA === 'summon' ? tw.x + Math.sin(fwd) * 6 : (tw.x + pp.x) / 2, fz0 = AREA === 'summon' ? tw.z + Math.cos(fwd) * 6 : (tw.z + pp.z) / 2;
  const cx = fx0, cz = fz0;
  const side = fwd + 1.1;
  const D = Number(process.env.DIST ?? 16);
  camera.position.set(cx + Math.sin(side) * D, gy + D * (AREA === 'meteor' ? 0.9 : 0.6), cz + Math.cos(side) * D);
  camera.lookAt(cx, gy + (AREA === 'meteor' ? 6 : 2), cz);

  const engine: any = { scene, camera, quality: 'high', fx: null, renderer: { domElement: { parentElement: fakeEl() } } };
  const fx = new FxRenderer(engine);
  fx.towerLookup = (id: number) => w.towers.find((t: any) => t.id === id);
  fx.groundAt = (x: number, z: number) => heightAt(map, x, z);
  // grunts as capsules
  const capM = new THREE.MeshStandardNodeMaterial({ color: 0x9a948a, roughness: 0.8 });
  const caps: T.Mesh[] = [];
  for (let i = 0; i < 40; i++) { const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.9, 3, 8), capM); scene.add(m); caps.push(m); }

  let simT = 0, time = 0;
  const advance = (to: number) => {
    const dt = 1 / 30;
    while (simT < to) {
      w.tick(dt); simT += dt; time += dt;
      const out = w.drain();
      tw.muzzleY = inst.muzzle.getWorldPosition(new THREE.Vector3()).y - tw.y;
      animateInst(inst, dt, time, tw.aimYaw - inst.root.rotation.y + inst.root.rotation.y, tw.aimPitch, tw.firing, true);
      inst.root.updateMatrixWorld(true);
      fx.frame({ projectiles: w.projectiles, fields: w.fields, beams: w.beams, events: out.events, numbers: [], dt, time, alive: w.aliveCount, towers: w.towers });
    }
    let c = 0;
    for (let i = 0; i < w.eCount && c < caps.length; i++) if (w.eAlive[i]) { caps[c].visible = true; caps[c++].position.set(w.eX[i], w.eY[i] + 0.8, w.eZ[i]); }
    for (; c < caps.length; c++) caps[c].visible = false;
  };
  const times = (process.env.TIMES ?? '1.2,1.5,2.4,3.6').split(',').map(Number);
  return { scene, camera, frames: times.map((t) => ({ t, before: () => advance(t) })) };
};
