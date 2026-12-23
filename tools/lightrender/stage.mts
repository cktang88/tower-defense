// A real wave of the real game on the real battlefield, in Node: Game + World (towers, equipped roads, verbs), the
// environment, the HordeRenderer and ElementFx. No DOM effects (tower shots, numbers) and no post stack.
// Used by examples/real-wave.mts (pictures) and coverage.mts (how much of the monsters the effects hide).
import type * as T from 'three/webgpu';

const store: Record<string, string> = {};
(globalThis as any).localStorage ??= { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };

export interface StageOpts {
  wave: number; seed?: number; seconds?: number;
  /** what the horde has adapted to: element and 0..0.5 as World.adaptive holds it */
  adapted?: Record<string, number>;
  /** one tower per entry beside the road, element names */
  towers?: string[];
  /** camera distance (62 = the game's default zoom) */
  dist?: number; w?: number; h?: number;
  /** which road to look at: 'crowd' = the densest 12 m on any road (default), 'gear' = the densest equipped spot */
  look?: 'crowd' | 'gear';
  /** foes per road on top of the plan, 1 = as planned */
  tune?: (w: any, g: any) => void;
  /** false: no terrain or props, only lights (coverage measurements) */
  env?: boolean;
}

export async function stage(THREE: typeof T, o: StageOpts) {
  const { Game } = await import('../../src/game/game.ts');
  const { ELEMENT_INDEX } = await import('../../src/render/fx/palette.ts');
  const { pathPoint, heightAt } = await import('../../src/sim/map.ts');
  const g = new Game(); g.toast = () => {};
  g.newRun(o.seed ?? 3, { startWave: o.wave, layout: process.env.LAYOUT ? Number(process.env.LAYOUT) : undefined }); // LAYOUT=6: this battlefield, not the seed's own
  const w = g.world as any;
  for (const [e, v] of Object.entries(o.adapted ?? {})) { w.adaptive[ELEMENT_INDEX[e as 'fire']] = v; }
  process.env.LR_BIOME = g.biome; process.env.LR_SEED = String(o.seed ?? 3); process.env.LR_LAYOUT = String(g.map.layout);
  w.gold = 1e6;
  const shapes = ['nova', 'cannon', 'bolt', 'arc'];
  (o.towers ?? []).forEach((element, k) => { // spread over the roads' middle thirds, as a player would
    const path = g.map.paths[k % g.map.paths.length], p = pathPoint(path, path.length * (0.3 + 0.12 * Math.floor(k / g.map.paths.length)), { x: 0, z: 0, tx: 0, tz: 0 });
    const recipe = { delivery: shapes[(k + Math.floor(k / shapes.length)) % shapes.length], element, mods: [], when: 'none', what: 'nova' } as any;
    for (const key of [`delivery:${recipe.delivery}`, `element:${element}`]) g.run.unlocked.add(key);
    for (const r of [6, 8, 10, 12, 15]) for (const s of [1, -1]) { const x = p.x - p.tz * r * s, z = p.z + p.tx * r * s; if (g.canPlace(x, z)) { g.placeTower(recipe, x, z); return; } }
  });
  const built = w.towers.length;
  g.startWave();
  for (let t = 0; t < (o.seconds ?? 24); t += 1 / 30) { g.update(1 / 30); if (t < (o.seconds ?? 24) - 0.5) w.drain(); }
  o.tune?.(w, g);

  let base: any;
  if (o.env === false) {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 900), sun = new THREE.DirectionalLight(0xffcf8a, 3); sun.position.set(-40, 60, -50);
    scene.background = new THREE.Color(0); scene.add(new THREE.HemisphereLight(0x7f9ccc, 0x2e2618, 0.8), sun);
    base = { scene, camera, engine: { scene, camera, quality: 'low' }, env: { update() {} } };
  } else base = await ((await import('./examples/environment.mts')).default as any)(THREE);
  const { HordeRenderer } = await import('../../src/render/horde/index.ts');
  const { ElementFx } = await import('../../src/render/elements/index.ts');
  const { loadHordeAssetsNode } = await import('../horde/assets-node.mts');
  // the spot to look at
  const C = 6, cell = new Map<number, { n: number; x: number; z: number }>();
  for (let i = 0; i < w.eCount; i++) {
    if (!w.eAlive[i] || w.ePath[i] < 0 || Math.max(Math.abs(w.eX[i]), Math.abs(w.eZ[i])) > 82) continue;
    const worth = o.look === 'gear' ? (w.eTrait[i] ? 1 : 0.05) : 1, k = Math.floor(w.eX[i] / C) * 1000 + Math.floor(w.eZ[i] / C), c = cell.get(k) ?? { n: 0, x: 0, z: 0 };
    c.n += worth; c.x += w.eX[i] * worth; c.z += w.eZ[i] * worth; cell.set(k, c);
  }
  let best = { n: 0, x: 0, z: 0 }; for (const c of cell.values()) if (c.n > best.n) best = c;
  const spot = process.env.AT?.includes(',') ? process.env.AT : '', [ax, az] = spot.split(',').map(Number); // AT=x,z: look there, not at the thickest crowd
  const tx = spot ? ax : best.x / (best.n || 1), tz = spot ? az : best.z / (best.n || 1), ty = Math.max(0, heightAt(g.map, tx, tz)), d = o.dist ?? 62;
  // the game's camera tips up until no ridge stands in the way (CameraRig.clearance in src/main.ts)
  let pitch = 0.98;
  const clear = (p: number) => { for (let k = 1; k <= 16; k++) if (heightAt(g.map, tx, tz + (Math.cos(p) * d * k) / 16) + 4 > ty + (Math.sin(p) * d * k) / 16 + (k < 2 ? 4 : 0)) return false; return true; };
  while (o.env !== false && pitch < 1.45 && !clear(pitch)) pitch += 0.03;
  const camera = base.camera as T.PerspectiveCamera;
  camera.fov = 38; camera.aspect = (o.w ?? 1280) / (o.h ?? 720); camera.near = 0.5; camera.far = 900;
  camera.position.set(tx, ty + Math.sin(pitch) * d, tz + Math.cos(pitch) * d); camera.lookAt(tx, ty, tz); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); base.camera.updateMatrixWorld();
  const horde = new HordeRenderer(base.engine, { assets: false });
  const a = await loadHordeAssetsNode(); horde.useAssets(a.models, a.anim); horde.setBiome(g.biome);
  const fx = new ElementFx(base.engine); fx.attach(horde); fx.setWorld(g.map);
  let time = 100;
  const draw = (dt: number, events: any[]) => { time += dt; fx.beginFrame(dt, time); horde.update(w, dt, time); fx.update(w, g.run.wave, dt, events); base.env.update(dt, time); };
  /** play on for `sec` seconds with the renderers running */
  const play = (sec: number) => { for (let t = 0; t < sec; t += 1 / 30) { g.update(1 / 30); draw(1 / 30, w.drain().events); } };
  play(0.7); // ground, statues and props ease in
  return { THREE, scene: base.scene as T.Scene, camera, horde, fx, env: base.env, game: g, w, play, draw, built };
}
