// Inspector portrait framing: what the close-up camera (src/render/inspect-view.ts portraitPose) sees for every
// enemy kind, standing in a small crowd so the near-plane cut is exercised.
//   node --import tsx tools/lightrender/shot.mts tools/lightrender/examples/inspector-portrait.mts out.png 360 160
// env: ASPECT=2.25 (window shape), TYPES=goblin,orc,... (default: all ten)
import type * as T from 'three/webgpu';

export default async (THREE: typeof T) => {
  const { HordeRenderer } = await import('../../../src/render/horde/index.ts');
  const { ENEMY_TYPES } = await import('../../../src/sim/enemies.ts');
  const { MAX_ENEMIES } = await import('../../../src/sim/types.ts');
  const { InspectView } = await import('../../../src/render/inspect-view.ts');
  const { visualSize } = await import('../../../src/game/inspect.ts');
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x3a3530);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x4a3e30, 1.2));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.4); sun.position.set(6, 14, 10); scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardNodeMaterial({ color: 0x5b4c3a, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  const engine = { scene, camera, quality: 'low' } as any;
  const view = new InspectView(engine);
  view.portraitCam.layers.enableAll(); // framing only: the crowd and the ground belong in this picture
  view.portraitCam.aspect = Number(process.env.ASPECT ?? 2.25);
  const horde = new HordeRenderer(engine, { assets: false });
  const { loadHordeAssetsNode } = await import('../../horde/assets-node.mts');
  const a = await loadHordeAssetsNode();
  horde.useAssets(a.models, a.anim);
  const N = MAX_ENEMIES;
  const v: any = {
    eCount: 0, eAlive: new Uint8Array(N), eType: new Uint8Array(N), eX: new Float32Array(N), eY: new Float32Array(N), eZ: new Float32Array(N),
    eYaw: new Float32Array(N), eHp: new Float32Array(N), eMaxHp: new Float32Array(N), eScale: new Float32Array(N), eAnim: new Float32Array(N),
    eAir: new Uint8Array(N), eSpin: new Float32Array(N), eFlash: new Float32Array(N), eFrozen: new Float32Array(N), eChill: new Float32Array(N),
    eBurn: new Float32Array(N), ePoison: new Float32Array(N), eShield: new Float32Array(N), eAffix: new Uint16Array(N), eBuried: new Uint8Array(N),
    eDying: new Float32Array(N), eVuln: new Float32Array(N), ePhase: new Uint8Array(N), eShock: new Float32Array(N), eGrav: new Float32Array(N),
  };
  const kinds = (process.env.TYPES ?? ENEMY_TYPES.map((d) => d.kind).join(',')).split(',');
  let time = 0;
  const frames = kinds.map((kind, f) => ({
    t: f,
    before: () => {
      const t = ENEMY_TYPES.findIndex((d) => d.kind === kind);
      // the subject at the origin facing +z, two goblins in front of it (between it and the lens) and one behind
      const crowd: [number, number, number, number][] = [[t, 0, 0, 0], [0, 0.9, 1.6, 0.2], [0, -1.4, 2.4, -0.4], [0, 1.6, -2.5, 0.1]];
      v.eCount = crowd.length;
      crowd.forEach(([ty, x, z, yaw], i) => {
        v.eAlive[i] = 1; v.eType[i] = ty; v.eX[i] = x; v.eY[i] = 0; v.eZ[i] = z; v.eYaw[i] = yaw; v.eScale[i] = 1; v.eHp[i] = v.eMaxHp[i] = 100;
      });
      for (let s = 0; s < 20; s++) { time += 1 / 30; horde.update(v, 1 / 30, time); }
      const sz = visualSize(v, 0);
      view.aim({ x: 0, y: 0, z: 0, yaw: 0, h: sz.h, r: sz.r, lift: sz.lift, type: t }, 0, true);
    },
  }));
  return { scene, camera: view.portraitCam, frames };
};
