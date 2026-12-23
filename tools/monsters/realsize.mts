// Lightrender scene: one of every monster, walking, through the real HordeRenderer (render scale, LOD pick, hover) at the
// game camera (38 deg lens). This is the size and contrast check: a run starts at zoom 62, where the 25 px floor applies.
//   BODY=1 BIOME=barrows|frost|inferno DIST=62 node --import tsx tools/lightrender/shot.mts tools/monsters/realsize.mts out.png 1280 720
//   python3 -I tools/monsters/realsize.py out.png 62 crop.png
// BODY=1 hides blob shadows and overlays, which would count as monster. MODE=portrait shows the inspector framing
// (MAIN = main camera distance, SP=0 stands still). MODE=crowd packs blocks of the small kinds.
// HEADS=1 draws and measures the heads alone.
// (tools/monsters/biome.mts shows crowds; do not measure size there.)
import type * as T from 'three/webgpu';
export default async (THREE: typeof T) => {
  const { HordeRenderer } = await import('../../src/render/horde/index.ts');
  const { ENEMY_TYPES } = await import('../../src/sim/enemies.ts');
  const { MAX_ENEMIES } = await import('../../src/sim/types.ts');
  const { portraitPose } = await import('../../src/render/inspect-view.ts');
  const { visualSize } = await import('../../src/game/inspect.ts');
  const { BIOMES } = await import('../../src/render/environment/biomes.ts');
  const { roadMaterial } = await import('./biome.mts');
  const biome = process.env.BIOME ?? 'barrows', B: any = (BIOMES as any)[biome];
  process.env.LR_ACES ??= '1'; process.env.LR_EXPOSURE ??= String(B.exposure); // the game's tone mapping (read by shot.mts afterwards)
  const ROAD = 1; // roads sit at y = 1: HordeRenderer lifts units on low ground a little
  const mode = process.env.MODE ?? 'size', dist = Number(process.env.DIST ?? 85);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(B.fogColor);
  scene.add(new THREE.HemisphereLight(B.hemiSky, B.hemiGround, B.hemiIntensity * 1.6));
  const sun = new THREE.DirectionalLight(B.sunColor, B.sunIntensity);
  sun.position.set(Math.sin(B.sunAzimuth) * Math.cos(B.sunElevation), Math.sin(B.sunElevation), Math.cos(B.sunAzimuth) * Math.cos(B.sunElevation)).multiplyScalar(50); scene.add(sun);
  const back = new THREE.DirectionalLight(B.backColor, B.backIntensity); back.position.set(-sun.position.x, 20, -sun.position.z); scene.add(back);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), roadMaterial(THREE, biome, Number(process.env.LR_EXPOSURE ?? 1)));
  ground.rotation.x = -Math.PI / 2; ground.position.y = ROAD; scene.add(ground);
  const camera = new THREE.PerspectiveCamera(mode === 'size' ? 38 : 30, mode === 'size' ? 16 / 9 : 1, 0.1, 900);
  const mainCam = new THREE.PerspectiveCamera(); const md = Number(process.env.MAIN ?? 62); mainCam.position.set(0, Math.sin(.98) * md, Math.cos(.98) * md);
  const horde = new HordeRenderer({ scene, camera: process.env.MAIN ? mainCam : camera, quality: 'high' } as any, { assets: false });
  (horde as any).setBiome(biome);
  if (process.env.FARSIZE) horde.farSize = Number(process.env.FARSIZE); // FARSIZE=99 forces the far-crowd mesh, to look at it up close
  const { loadHordeAssetsNode } = await import('../horde/assets-node.mts');
  const a = await loadHordeAssetsNode();
  if (process.env.HEADS) for (const [kind, m] of Object.entries(a.models as Record<string, any>)) { // HEADS=1: only what hangs on the head joint, to measure heads by themselves
    const head = (a.anim as any).manifest.types[kind].jointNames.indexOf('Head');
    for (const { geom } of m.lods) { const J = geom.attributes.skinIndex, W = geom.attributes.skinWeight, ix = geom.index!, keep: number[] = [], on = (i: number) => { let b = 0; for (let e = 1; e < 4; e++) if (W.getComponent(i, e) > W.getComponent(i, b)) b = e; return J.getComponent(i, b) === head; };
      for (let t = 0; t < ix.count; t += 3) if (on(ix.getX(t))) keep.push(ix.getX(t), ix.getX(t + 1), ix.getX(t + 2)); geom.setIndex(keep); }
  }
  horde.useAssets(a.models, a.anim);
  const N = MAX_ENEMIES, f32 = () => new Float32Array(N), u8 = () => new Uint8Array(N);
  const v: any = { eCount: 0, eAlive: u8(), eType: u8(), eX: f32(), eY: f32(), eZ: f32(), eYaw: f32(), eHp: f32(), eMaxHp: f32(), eScale: f32(), eAnim: f32(), eAir: u8(), eSpin: f32(), eFlash: f32(), eFrozen: f32(), eChill: f32(), eBurn: f32(), ePoison: f32(), eShield: f32(), eAffix: new Uint16Array(N), eBuried: u8(), eDying: f32(), eVuln: f32(), ePhase: u8(), eShock: f32(), eGrav: f32() };
  let time = 0; const SP = Number(process.env.SP ?? 1);
  const order = ['goblin', 'orc', 'skeleton', 'shaman', 'imp', 'wraith', 'burrower', 'ogre', 'juggernaut', 'boss'].map((k) => ENEMY_TYPES.findIndex((d) => d.kind === k));
  const walk = (list: [number, number, number][], steps: number) => {
    v.eCount = list.length;
    for (let s = steps; s >= 0; s--) {
      list.forEach(([t, x, z], i) => { const d: any = ENEMY_TYPES[t]; v.eAlive[i] = 1; v.eType[i] = t; v.eX[i] = x; v.eY[i] = ROAD; v.eZ[i] = z - s * d.speed * SP / 30; v.eYaw[i] = 0; v.eScale[i] = 1; v.eHp[i] = v.eMaxHp[i] = 100; v.eAnim[i] += d.speed / 30; });
      time += 1 / 30; horde.update(v, 1 / 30, time);
    }
  };
  if (mode === 'size') {
    camera.position.set(0, ROAD + Math.sin(0.98) * dist, Math.cos(0.98) * dist); camera.lookAt(0, ROAD, 0); camera.updateMatrixWorld();
    const xs = [-34, -29, -24, -19, -14, -9, -1.5, 9, 18.5, 30];
    return { scene, camera, frames: [0, 1, 2, 3].map((t) => ({ t, before: () => { horde.group.visible = t > 0; if (t) { walk(order.map((o, i) => [o, xs[i] * dist / 85, 0]), 30 + t * 4); if (process.env.BODY) horde.group.traverse((o: any) => { if (o.isMesh) o.visible = /^horde-.*-lod/.test(o.name); }); } } })) };
  }
  if (mode === 'crowd') { // MODE=crowd DIST=62: blocks of one kind packed at the sim's own spacing (touching radii)
    camera.fov = 38; camera.aspect = 16 / 9; camera.updateProjectionMatrix();
    camera.position.set(0, ROAD + Math.sin(0.98) * dist, Math.cos(0.98) * dist); camera.lookAt(0, ROAD, 0); camera.updateMatrixWorld();
    const list: [number, number, number][] = [];
    ['goblin', 'skeleton', 'orc', 'imp', 'shaman'].forEach((k, b) => { const t = ENEMY_TYPES.findIndex((d) => d.kind === k), g = ENEMY_TYPES[t].radius * 2; for (let i = 0; i < 48; i++) { const c = i % 6, r = Math.floor(i / 6); list.push([t, (b - 2) * 12.5 + (c - 2.5 + (r % 2) * 0.5) * g, (r - 3.5) * g * 0.9]); } });
    return { scene, camera, frames: [{ t: 0, before: () => walk(list, 40) }] };
  }
  return { scene, camera, frames: order.map((t) => ({ t, before: () => {
    walk([[t, 0, 0]], Number(process.env.STEPS ?? 37));
    const z = visualSize(v, 0); const lift = z.lift;
    const p = portraitPose({ x: 0, y: ROAD, z: 0, yaw: 0, h: z.h, r: z.r, lift, type: t });
    camera.position.set(p.px, p.py, p.pz); camera.near = p.near; camera.lookAt(p.tx, p.ty, p.tz); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  } })) };
};
