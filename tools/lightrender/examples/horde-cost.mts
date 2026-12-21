// What a crowd costs to draw: LR_N units with a mix of statuses filling the view, LR_FRAMES identical frames.
//   LR_N=1500 node --import tsx tools/lightrender/shot.mts tools/lightrender/examples/horde-cost.mts out.png 960 540
// Software rendering: compare two builds with it, do not read it as a GPU frame time.
import type * as T from 'three/webgpu';

export default async (THREE: typeof T) => {
  const { HordeRenderer } = await import('../../../src/render/horde/index.ts');
  const { ENEMY_TYPES } = await import('../../../src/sim/enemies.ts');
  const { MAX_ENEMIES: M } = await import('../../../src/sim/types.ts');
  const { loadHordeAssetsNode } = await import('../../horde/assets-node.mts');
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x4a4e52);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x4a3e30, 1.2), new THREE.DirectionalLight(0xfff0d8, 2.4));
  const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 900); camera.position.set(0, 52, 34); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  const horde = new HordeRenderer({ scene, camera, quality: 'low' } as any, { assets: false });
  const a = await loadHordeAssetsNode(); horde.useAssets(a.models, a.anim);
  const N = Number(process.env.LR_N ?? 1500), f = () => new Float32Array(M), u = () => new Uint8Array(M);
  const v: any = { eCount: N, eAlive: u(), eType: u(), eX: f(), eY: f(), eZ: f(), eYaw: f(), eHp: f(), eMaxHp: f(), eScale: f(), eAnim: f(), eAir: u(), eSpin: f(), eFlash: f(), eFrozen: f(), eChill: f(), eBurn: f(), ePoison: f(), eShield: f(), eAffix: new Uint16Array(M), eBuried: u(), eDying: f(), eShock: f() };
  const kinds = ['goblin', 'orc', 'skeleton', 'goblin', 'shaman', 'ogre'].map((k) => ENEMY_TYPES.findIndex((d) => d.kind === k));
  const side = Math.ceil(Math.sqrt(N * 1.8));
  for (let i = 0; i < N; i++) {
    v.eAlive[i] = 1; v.eType[i] = kinds[i % 6]; v.eScale[i] = 1; v.eMaxHp[i] = v.eHp[i] = 100;
    v.eX[i] = ((i % side) / side - 0.5) * 74; v.eZ[i] = (Math.floor(i / side) / (N / side) - 0.5) * 46; v.eYaw[i] = i;
    if (!process.env.LR_CLEAN) { const s = i % 5; if (s === 1) v.eBurn[i] = 3; if (s === 2) v.eChill[i] = 4; if (s === 3) v.ePoison[i] = 4; if (s === 4) v.eShock[i] = 0.5; }
  }
  for (let k = 0; k < 30; k++) horde.update(v, 1 / 30, k / 30);
  let last = 0; const ms: number[] = [];
  const frames = Array.from({ length: Number(process.env.LR_FRAMES ?? 12) }, (_, t) => ({ t, before: () => {
    const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; }; // CPU time: other processes do not count
    const now = cpu(); if (t > 2) ms.push(now - last);
    if (t > 3 && t % 4 === 3) { const s = [...ms].sort((x, y) => x - y); console.log(`cpu per frame ${s[s.length >> 1].toFixed(1)} ms (median of ${s.length}, min ${s[0].toFixed(1)})`); }
    horde.update(v, 1 / 60, 1 + t / 60); last = cpu();
  } }));
  return { scene, camera, frames };
};
