// Element signs on foes, drawn by the real HordeRenderer and ElementFx over a fake world on flat ground.
//   SHOW=statue|gold|props|verbs|react|fury  node --import tsx tools/lightrender/shot.mts tools/lightrender/examples/element-units.mts out.png 960 420
// CAM=game: the gameplay camera at zoom 62 (default: close). GROUND=hex. FRAMES=t,t,...: seconds, one picture each.
import type * as T from 'three/webgpu';

export default async (THREE: typeof T) => {
  const { HordeRenderer } = await import('../../../src/render/horde/index.ts');
  const { ElementFx } = await import('../../../src/render/elements/index.ts');
  const { ENEMY_TYPES } = await import('../../../src/sim/enemies.ts');
  const { MAX_ENEMIES: M } = await import('../../../src/sim/types.ts');
  const { loadHordeAssetsNode } = await import('../../horde/assets-node.mts');
  const { generateMap } = await import('../../../src/sim/map.ts');
  const { Surface } = await import('../../../src/sim/surface.ts');
  const show = process.env.SHOW ?? 'statue';
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x4a4e52);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x4a3e30, 1.2));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.4); sun.position.set(6, 14, 10); scene.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshStandardNodeMaterial({ color: Number(process.env.GROUND ?? 0x5b4c3a), roughness: 1 }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const camera = new THREE.PerspectiveCamera(38, Number(process.env.ASPECT ?? 960 / 420), 0.5, 500);
  const d = Number(process.env.DIST ?? (process.env.CAM === 'game' ? 62 : 22)), pitch = process.env.CAM === 'game' ? 0.98 : 0.42, cx = Number(process.env.CX ?? 0);
  camera.position.set(cx, Math.sin(pitch) * d + 1.4, Math.cos(pitch) * d); camera.lookAt(cx, 1.4, 0); camera.updateMatrixWorld();
  const engine = { scene, camera, quality: 'low' } as any;
  const horde = new HordeRenderer(engine, { assets: false });
  const a = await loadHordeAssetsNode(); horde.useAssets(a.models, a.anim);
  const fx = new ElementFx(engine); fx.attach(horde);
  const map = generateMap(1); map.heights = map.heights.map(() => 0); map.bridges = [];
  fx.setWorld(map);
  { const { PNG } = await import('pngjs'); const fs = await import('node:fs'); const g = PNG.sync.read(fs.readFileSync('public/assets/ui/callouts.png'));
    const flip = new Uint8Array(g.data.length); for (let y = 0; y < g.height; y++) flip.set(g.data.subarray(y * g.width * 4, (y + 1) * g.width * 4), (g.height - 1 - y) * g.width * 4);
    fx.callouts.useAtlas(new THREE.DataTexture(flip, g.width, g.height)); }
  const f = () => new Float32Array(M), u = () => new Uint8Array(M);
  const w: any = { eCount: 0, eAlive: u(), eType: u(), eX: f(), eY: f(), eZ: f(), eYaw: f(), eHp: f(), eMaxHp: f(), eScale: f(), eAnim: f(), eAir: u(), eSpin: f(), eFlash: f(), eFrozen: f(), eChill: f(), eBurn: f(), ePoison: f(), eShield: f(), eAffix: new Uint16Array(M), eBuried: u(), eDying: f(), eShock: f(), eGrav: f(),
    eStatue: u(), eIce: f(), eCarry: f(), eTrait: u(), eRewound: u(), eFury: f(), eShoved: f(), eGround: f(), eVx: f(), eVz: f(), eSerial: f(), piles: [], towers: [], surface: new Surface(map), map };
  const foe = (kind: string, x: number, z: number, set: Record<string, number> = {}) => {
    const i = w.eCount++; w.eAlive[i] = 1; w.eType[i] = ENEMY_TYPES.findIndex((q) => q.kind === kind); w.eX[i] = x; w.eZ[i] = z; w.eYaw[i] = set.yaw ?? 0.3; w.eScale[i] = 1; w.eMaxHp[i] = w.eHp[i] = 100;
    for (const [k, v] of Object.entries(set)) if (w[k]) w[k][i] = v;
    return i;
  };
  let t = 0; const at: [number, () => void][] = []; const ev: any[] = []; const every: ((t: number) => void)[] = [];
  const mod = await import('./element-shows.mts');
  (mod as any).shows[show]({ foe, w, ev, at: (s: number, fn: () => void) => at.push([s, fn]), every: (fn: (t: number) => void) => every.push(fn), fx, map });
  const run = (to: number) => {
    while (t < to - 1e-6) {
      t += 1 / 30;
      for (const q of at) if (q[0] <= t) { q[1](); q[0] = Infinity; }
      for (const q of every) q(t);
      fx.beginFrame(1 / 30, t); horde.update(w, 1 / 30, t); fx.update(w, 1, 1 / 30, ev.splice(0));
    }
  };
  return { scene, camera, frames: (process.env.FRAMES ?? '1').split(',').map(Number).map((s) => ({ t: s, before: () => run(s) })) };
};
