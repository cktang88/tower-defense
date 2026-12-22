// Ground effects with monsters in them, on the real battlefield: two fields that touch, one alone, and element ground of the same kind.
//   KIND=venom [KIND2=burn] LR_ACES=1 LR_BIOME=barrows LR_TARGET=-12,-28 DIST=40,62 node --import tsx tools/lightrender/shot.mts tools/lightrender/examples/ground-air.mts out.png 640 420
// KIND=burn|ice|static|singularity|venom|arcane|gold  DIST: camera distances, one after another  AT: seconds after the fields start (they last 5)
// LATE=60: that many fields of every kind along two roads, with five foes each
// PLAIN=1: a level board of grass, snow and sand instead of the battlefield (fast)
// MIGHT=2: the wild version  STACK=1..8: stacks on the monsters  FOES=0: none  BARE=1: no effects at all
import type * as T from 'three/webgpu';

export default async (THREE: typeof T) => {
  const g = globalThis as any, c2 = new Proxy({}, { get: (o: any, k) => (k in o ? o[k] : () => ({ width: 0 })), set: (o: any, k, v) => { o[k] = v; return true; } });
  const mk = () => ({ width: 640, height: 420, style: {}, getContext: () => c2, appendChild() {}, remove() {}, setAttribute() {}, addEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 420 }) });
  g.document.createElement = mk; g.document.body = mk(); g.getComputedStyle = () => ({ position: 'relative' });
  let rs = 7; Math.random = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
  const kind = process.env.KIND ?? 'venom', EL: Record<string, string> = { burn: 'fire', ice: 'frost', static: 'lightning', singularity: 'gravity', venom: 'poison', arcane: 'arcane', gold: 'gold' };
  const second = process.env.KIND2 ?? kind; // of the two fields that touch, the second is of this kind
  const [tx, tz] = (process.env.LR_TARGET ??= '-12,-28').split(',').map(Number), stack = Number(process.env.STACK ?? 4);
  const { map, scene, camera, env } = process.env.PLAIN ? await plain(THREE) : await ((await import('./environment.mts')).default as any)(THREE);
  const { heightAt } = await import('../../../src/sim/map.ts'), { World } = await import('../../../src/sim/world.ts'), { ENEMY_TYPES } = await import('../../../src/sim/enemies.ts');
  const { FxRenderer } = await import('../../../src/render/fx/index.ts'), { HordeRenderer } = await import('../../../src/render/horde/index.ts'), { ElementFx } = await import('../../../src/render/elements/index.ts');
  const { loadHordeAssetsNode } = await import('../../horde/assets-node.mts');
  if (process.env.MIGHT) (await import('../../../src/render/fx/might.ts')).setMight(Number(process.env.MIGHT));
  await (await import('../../fxbake/pictures.mts')).lightFires(THREE);
  const y = (x: number, z: number) => Math.max(0, heightAt(map, x, z)), engine = { renderer: { domElement: mk() }, scene, camera, fx: null, quality: 'low' } as any;
  const w: any = new World(map, 3), horde: any = new HordeRenderer(engine, { assets: false }), a = await loadHordeAssetsNode();
  horde.useAssets(a.models, a.anim); horde.setBiome(process.env.LR_BIOME ?? 'barrows');
  const el: any = new ElementFx(engine); el.attach(horde); el.setWorld(map);
  const fx: any = new FxRenderer(engine); fx.groundAt = y; if (fx.flip) fx.flip.ready = true;
  const spots: [number, number, number][] = [[-7, 0, 3.4], [-3, 2, 3], [5.5, -4, 2.8]], fields: any[] = [], late: string[] = [];
  const each = Number(process.env.EACH ?? 6);
  if (process.env.LATE) { // a late wave: 60 fields of every kind along two roads, 300 foes in them
    let q0 = 77; const n = Number(process.env.LATE), rnd = () => (q0 = (q0 * 16807) % 2147483647) / 2147483647, // its own dice: the same battle whatever the code draws
      K = ['burn', 'venom', 'static', 'ice', 'burn', 'venom', 'gold', 'arcane']; spots.length = 0;
    for (let i = 0; i < n; i++) spots.push([rnd() * 64 - 32, (i % 2 ? 9 : -11) + rnd() * 7 - 3.5, 2.5 + rnd()]);
    late.push(...spots.map((_, i) => K[i % 8]));
    for (let i = 0; i < n * 5; i++) { const [sx, sz, r] = spots[i % n], b = i * 2.4, q = r * Math.sqrt(rnd()), m = w.eCount; w.spawn(ENEMY_TYPES.findIndex((e: any) => e.kind === ['goblin', 'orc', 'skeleton', 'goblin', 'orc', 'imp', 'ogre'][i % 7]), 0, 0, 1e3, 40); w.eX[m] = tx + sx + Math.cos(b) * q; w.eZ[m] = tz + sz + Math.sin(b) * q; w.eY[m] = 0; w.eYaw[m] = b; }
  } else if (process.env.FOES !== '0') {
    const put = (k: string, x: number, z: number, yaw: number) => { const n = w.eCount; w.spawn(ENEMY_TYPES.findIndex((e: any) => e.kind === k), 0, 0, 1e3, 40); w.eX[n] = tx + x; w.eZ[n] = tz + z; w.eY[n] = y(tx + x, tz + z); w.eYaw[n] = yaw; };
    for (const [sx, sz, r] of spots) for (let i = 0; i < each; i++) { const b = i * 2.4 + sx, q = r * 0.85 * Math.sqrt((i + 0.5) / each); put(i === 0 ? 'ogre' : i % 3 === 1 ? 'orc' : i % 3 === 2 ? 'skeleton' : 'goblin', sx + Math.cos(b) * q, sz + Math.sin(b) * q, 0.4 + i * 0.3); }
    for (let i = 0; i < 9; i++) put(i % 2 ? 'goblin' : 'orc', 6.7 + Math.cos(i * 2.4) * Math.sqrt(i) * 0.95, 6.6 + Math.sin(i * 2.4) * Math.sqrt(i) * 0.9, 0.6); // a pack on sick ground
  }
  const START = 20, STATUS: Record<string, [string, number][]> = { venom: [['ePoison', stack], ['ePoisonT', 3]], burn: [['eBurn', stack * 0.6]], static: [['eShock', 0.5 + stack * 0.2]], ice: [['eChill', stack]], singularity: [['eGrav', 2]], arcane: [], gold: [] };
  let t = START - 1;
  const step = (dt: number) => {
    t += dt; const age = t - START;
    if (age >= 0 && !fields.length) for (const [i, [x, z, r]] of spots.entries()) fields.push({ active: true, kind: late[i] ?? (i === 1 ? second : kind), element: EL[late[i] ?? (i === 1 ? second : kind)], x: tx + x, z: tz + z, y: y(tx + x, tz + z) + (kind === 'singularity' ? 2.2 : 0), radius: r, life: 5, maxLife: 5, towerId: 1 });
    for (const f of fields) { f.life = 5 - age; f.active = f.life > 0; }
    if (age >= 0) {
      for (let i = 0; i < w.eCount; i++) for (const [k, v] of STATUS[late.length ? late[i % late.length] : kind]) w[k][i] = v;
      const S = w.surface; for (let i = 0; i < 9; i++) { const k = S.cell(tx + 4.5 + (i % 3) * 2, tz + 4.5 + Math.floor(i / 3) * 2); if (age < 4) { if (kind === 'venom') S.shed(k, 5, 0.6, 1); if (kind === 'burn' && S.kind[k] !== 1) S.ignite(k, 9, 1); if (kind === 'ice') S.glaze(k, 1); } }
      S.update(dt, () => 0.99);
    }
    el.beginFrame(dt, t); horde.update(w, dt, t);
    fx.frame({ projectiles: [], fields, beams: [], events: [], numbers: [], dt, time: t, alive: w.eCount, bosses: [], towers: [] });
    el.update(w, 5, dt, []); env.update(dt, t);
  };
  const dists = (process.env.DIST ?? '40').split(',').map(Number), ats = (process.env.AT ?? '0.25,1.2,2.9,4.75').split(',').map(Number), frames: any[] = [];
  const aim = (d: number) => { const p = 0.98, h = y(tx, tz); camera.position.set(tx, h + Math.sin(p) * d, tz + Math.cos(p) * d); camera.lookAt(tx, h, tz); camera.updateMatrixWorld(); };
  aim(dists[0]); while (t < START - 0.02) step(1 / 30);
  for (const at of ats) for (const d of dists) frames.push({ t: at, before: () => { aim(d); while (t < START + at) step(1 / 30); step(1e-4); if (process.env.BARE) { fx.group.visible = el.group.visible = horde.status.pool.mesh.visible = false; const q = scene.getObjectByName('element-ground'); if (q) q.visible = false; } if (process.env.SAY) scene.traverse((o: any) => { const n = o.geometry?.instanceCount; if (o.visible && n && n !== Infinity && /^(fx|air|boil|horde-status|element|patch)/.test(o.name)) console.log(at, d, o.name, n, 'x', (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3); }); } });
  return { scene, camera, frames, effects: () => [fx.group, el.group, scene.getObjectByName('element-ground'), horde.status.pool.mesh].filter(Boolean) };
};

/** a level board: grass, snow and sand side by side, with the ground the elements write on it */
async function plain(THREE: typeof T) {
  const TSL: any = await import('three/tsl'), { generateMap } = await import('../../../src/sim/map.ts'), { applyGroundLayers } = await import('../../../src/render/elements/ground.ts');
  const map: any = generateMap(3, 'barrows'); map.heights.fill(0);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1.5, 0.5, 900), sun = new THREE.DirectionalLight(0xffcf8a, 3); sun.name = 'sun'; sun.position.set(-50, 70, -20);
  scene.add(sun, new THREE.HemisphereLight(0x9cb2d6, 0x64563e, 1.8));
  const m = new THREE.MeshStandardNodeMaterial(), P = TSL.positionWorld, [tx] = (process.env.LR_TARGET ?? '0,0').split(',').map(Number), n = TSL.mx_noise_float(P.mul(1.3)).mul(0.12).add(1);
  const col = P.x.lessThan(tx - 5).select(TSL.vec3(0.07, 0.09, 0.03), P.x.lessThan(tx + 2).select(TSL.vec3(0.55, 0.6, 0.68), TSL.vec3(0.36, 0.24, 0.12))).mul(n);
  const E = applyGroundLayers({ color: col, rough: TSL.float(0.95), emissive: TSL.vec3(0), normal: TSL.vec3(0, 1, 0), road: TSL.float(0) });
  m.colorNode = E.color; m.roughnessNode = E.rough; m.emissiveNode = E.emissive;
  const g = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), m); g.rotation.x = -Math.PI / 2; scene.add(g);
  return { map, scene, camera, env: { update() {} } };
}
