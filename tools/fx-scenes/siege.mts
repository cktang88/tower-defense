// One shot into a crowd on the real road: gun, shot, mark, blast, bodies in the air, landing, getting up. A Siege Orb, or GUN=meteor|mine|bolt|beam;
// the clock starts with the first event of the kind START (muzzle).
//   LR_ACES=1 node --import tsx tools/lightrender/shot.mts tools/fx-scenes/siege.mts out.png 640 360
// T=0.05,1,...: seconds after the shot, one picture each  DIST=62 zoom  EL=fire  MODS=giant  CROWD=60  BIG=1: every fifth is an ogre  HP=0.5: health of every other goblin, as a share of a hit  AHEAD=6: metres along the road to look at  LR_BIOME=barrows
import type * as T from 'three/webgpu';
export default async (THREE: typeof T) => {
  await (await import('../structures-scenes/node-assets.mts')).useNodeAssets(THREE);
  const g: any = globalThis, noop: any = new Proxy(() => noop, { get: () => noop, set: () => true, apply: () => noop });
  const el2d = () => ({ style: {}, clientWidth: 640, clientHeight: 480, width: 0, height: 0, appendChild() {}, getContext: () => noop });
  const base = await ((await import('../lightrender/examples/environment.mts')).default as any)(THREE), { map, env } = base, engine: any = base.engine;
  g.document ??= {}; const ce = g.document.createElement?.bind(g.document);
  g.document.createElement = (tag: string) => (tag === 'canvas' || !ce ? el2d() : ce(tag)); g.document.body ??= el2d(); g.getComputedStyle ??= () => ({ position: 'relative' });
  engine.renderer = { ...engine.renderer, domElement: { parentElement: el2d() } };
  const { World } = await import('../../src/sim/world.ts'), { canBuild, pathPoint, heightAt, floorAt } = await import('../../src/sim/map.ts'), { ENEMY_INDEX, ENEMY_TYPES } = await import('../../src/sim/enemies.ts');
  const { TowerRenderer } = await import('../../src/render/structures/towers.ts'), { HordeRenderer } = await import('../../src/render/horde/index.ts'), { loadHordeAssetsNode } = await import('../horde/assets-node.mts'), { FxRenderer } = await import('../../src/render/fx/index.ts');
  const w: any = new World(map, 3), P = { x: 0, z: 0, tx: 0, tz: 0 }, path = map.paths[0], N = Number(process.env.CROWD ?? 60), D = Number(process.env.DIST ?? 62);
  let S = 0, gun: any = null; // a straight piece of road with room for the gun beside it
  for (let s = 45; s < path.length - 40 && !gun; s += 2) {
    pathPoint(path, s - 14, P); const was = P.tx; pathPoint(path, s, P);
    if (Math.abs(P.tx - was) > 0.25 || heightAt(map, P.x, P.z) < 0) continue;
    let hill = false; for (let q = 3; q < 20; q += 2) for (const o of [-6, 0, 6]) hill ||= heightAt(map, P.x + o, P.z + q) > heightAt(map, P.x, P.z) + 0.6; if (hill) continue; // nothing between it and the camera
    for (const k of [1, -1]) for (const r of process.env.NEAR ? process.env.NEAR.split(',').map(Number) : [11, 13, 9]) { const x = P.x - P.tz * r * k, z = P.z + P.tx * r * k; if (!gun && canBuild(map, x, z)) { gun = w.placeTower({ delivery: process.env.GUN ?? 'cannon', element: process.env.EL ?? 'fire', mods: (process.env.MODS ?? '').split(',').filter(Boolean), when: 'none', what: 'nova' }, x, z); S = s; } }
  }
  if (!gun) throw new Error('no open spot on this map: try another LR_SEED');
  const kinds = ['goblin', 'goblin', 'skeleton', 'goblin', 'orc'];
  for (let k = 0; k < N; k++) {
    const kind = k === 7 || (process.env.BIG && k % 5 === 2) ? 'ogre' : kinds[k % 5], i = w.spawn(ENEMY_INDEX[kind as 'goblin'], 0, 0, 1, Math.max(1, S - 24 + (k / N) * 24)), off = (((k * 7) % 11) / 11) * 5 - 2.5;
    pathPoint(path, w.eS[i], P); w.eX[i] = P.x - P.tz * off; w.eZ[i] = P.z + P.tx * off; w.eMaxHp[i] = w.eHp[i] = kind === 'goblin' && k % 2 ? 120 * Number(process.env.HP ?? 0.5) : kind === 'ogre' ? 50000 : Number(process.env.TOUGH ?? 5000);
  }
  pathPoint(path, S + Number(process.env.AHEAD ?? -2), P);
  const tx = (P.x * 3 + gun.x) / 4, tz = (P.z * 3 + gun.z) / 4, ty = Math.max(0, heightAt(map, tx, tz)), camera = base.camera as T.PerspectiveCamera;
  camera.fov = 38; camera.aspect = 16 / 9; camera.near = 0.5; camera.far = 900; camera.position.set(tx, ty + Math.sin(0.98) * D, tz + Math.cos(0.98) * D); camera.lookAt(tx, ty, tz); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  engine.camera = camera; env.clearArea(tx, tz + 5, 17); // no tree may stand in front of the shot
  const a = await loadHordeAssetsNode(), horde: any = new HordeRenderer(engine, { assets: false }); horde.useAssets(a.models, a.anim); horde.setBiome(process.env.LR_BIOME ?? 'barrows');
  const guns = new TowerRenderer(engine), fx: any = new FxRenderer(engine); fx.groundAt = (x: number, z: number) => floorAt(map, x, z);
  fx.foeAt = (i: number, serial: number, o: any) => { if (!w.eAlive[i] || (serial >= 0 && w.eSerial[i] !== serial)) return false; o.x = w.eX[i]; o.y = w.hitY(i); o.z = w.eZ[i]; o.r = ENEMY_TYPES[w.eType[i]].radius * w.eScale[i] * 0.7; return true; };
  (await import('../../src/render/fx/land.ts')).setLand(map); fx.flip.use(await (await import('../fxbake/pictures.mts')).flipPictures(THREE));
  if (!base.scene.children.includes(fx.group)) base.scene.add(fx.group);
  let t = 10, age = 0, high = 0;
  const step = () => { w.tick(1 / 40); w.lives = 99; const e = w.drain().events; t += 1 / 40; horde.update(w, 1 / 40, t); guns.sync(w.towers, 1 / 40, t); fx.frame({ projectiles: w.projectiles, fields: w.fields, beams: w.beams, events: e, numbers: [], dt: 1 / 40, time: t, alive: w.aliveCount, bosses: [], towers: w.towers, stones: w.boulders.stones, platesOf: (o: any) => w.plates.platesOf(o), cranes: { world: w, back: 0 } }); return e; };
  // SPECS=steelstorm,...: its paths, the old ones with PATHS2=0  LEVEL=9  MATE=bolt,harpoon: other towers on this side of the road, APART=11 metres at least  CLOSE=1: as near to the road as there is room  TOUGH=1e6: health of the rest  GROWN=60: seconds a Lone Giant has grown  LINK=1: the mates fire through it (GUN=prism)
  (await import('../../src/sim/paths.ts')).PATHS.on = process.env.PATHS2 !== '0';
  if (process.env.LEVEL) gun.level = Number(process.env.LEVEL);
  if (process.env.SPECS) gun.specs = process.env.SPECS.split(',');
  gun.grown = Number(process.env.GROWN ?? 0);
  const els = ['fire', 'frost', 'lightning', 'poison'];
  for (const [k, d] of (process.env.MATE ?? '').split(',').filter(Boolean).entries()) {
    let u: any = null, best = 1e9, x0 = 0, z0 = 0; const lone = (x: number, z: number) => canBuild(map, x, z) && !w.towers.some((o: any) => Math.hypot(o.x - x, o.z - z) < 6);
    for (let r = Number(process.env.APART ?? 7); r < 15; r++) for (let a = 0; a < 12; a++) { const x = gun.x + Math.cos(a * 0.52 + k * 2.4) * r, z = gun.z + Math.sin(a * 0.52 + k * 2.4) * r, d = process.env.CLOSE ? Math.hypot(x - P.x, z - P.z) : 0; if (d < best && lone(x, z)) { best = d; x0 = x; z0 = z; } }
    if (best < 1e9) u = w.placeTower({ delivery: d, element: els[k % 4], mods: [], when: 'none', what: 'nova' }, x0, z0);
    if (u) { u.level = Number(process.env.LEVEL ?? 1); if (process.env.LINK) u.link = gun.id; else if (d === 'bolt' && process.env.QUIET) u.cooldown = 1e9; }
  }
  w.recompileAll();
  gun.cooldown = 1.2;
  if (process.env.AOE) gun.stats.aoe = Number(process.env.AOE); // the reach of an Obelisk, metres
  if (process.env.HOLD) for (let i = 0; i < w.eCount; i++) w.eSpeed[i] = 0; // they stay where they are
  // NEAR=7,8: metres from the road the gun may stand, best first
  // START=slide: when the boulders of a Landslide come back near the gun
  // NTH=2: the second event of the kind START  FOLLOW=1: the camera goes to where it happens (0.5: between there and the gun)
  let seen: any = null, nth = Number(process.env.NTH ?? 1);
  for (let k = 0; k < (process.env.HOLD || process.env.START ? 2400 : 400) && !seen; k++) for (const e of [...step(), ...(process.env.START === 'slide' ? w.boulders.stones.filter((o: any) => o.slide && Math.hypot(o.x - gun.x, o.z - gun.z) < 34).map((o: any) => ({ t: 'slide', x: o.x, z: o.z })) : [])] as any[]) if (!seen && e.t === (process.env.START ?? 'muzzle') && (process.env.PLATE === undefined || e.plate === Number(process.env.PLATE)) && --nth <= 0) seen = e;
  if (!seen) console.log(`never saw a ${process.env.START ?? 'muzzle'}`);
  if (process.env.FOLLOW && seen) { const ex = seen.x ?? gun.x, ez = seen.z ?? gun.z, f = Number(process.env.FOLLOW), cx = gun.x + (ex - gun.x) * f, cz = gun.z + (ez - gun.z) * f, cy = heightAt(map, ex, ez); camera.position.set(cx, cy + Math.sin(0.98) * D, cz + Math.cos(0.98) * D); camera.lookAt(cx, cy, cz); camera.updateMatrixWorld(); env.clearArea(cx, cz + 5, 17); }
  env.setShadowFocus?.(tx, tz, 80);
  if (process.env.SHOW) for (let i = 0; i < 3; i++) console.log('foe', w.eX[i], w.eY[i], w.eZ[i], 'gun', gun.x, gun.z, 'look', tx, ty, tz);
  return { scene: base.scene, camera, frames: (process.env.T ?? '0.05,1.1,1.75,2.1,2.5,3.2').split(',').map(Number).map((at) => ({ t: at, before: () => {
    for (; age < at - 1e-6; age += 1 / 40) { if (step().some((e: any) => e.t === 'explode')) console.log(`burst at ${age.toFixed(2)} s`); for (let i = 0; i < w.eCount; i++) if (w.eAir[i]) high = Math.max(high, w.eY[i] - heightAt(map, w.eX[i], w.eZ[i])); }
    env.update(0.016, t);
    if (process.env.SHOW) console.log('slabs', fx.paths3.slabs.map((s: any) => [s.x, s.y, s.z, s.at - t].map((v) => +v.toFixed(1)).join(' ')).join(' | '), 'gun', gun.x, gun.y, gun.z);
    let air = 0, dead = 0, down = 0; for (let i = 0; i < w.eCount; i++) { if (w.eAir[i]) w.eAlive[i] ? air++ : dead++; if (w.eAlive[i] && w.eDown[i] > 0) down++; }
    console.log(`${at} s: ${air} alive and ${dead} dead in the air, ${down} lying, highest so far ${high.toFixed(1)} m`);
  } })) };
};
