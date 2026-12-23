// Lightrender strip: goblin, ogre and warlord in every status, drawn by the real HordeRenderer from a fake
// HordeView (body shading + the status VFX pools), one frame per status.
//   node --import tsx tools/lightrender/shot.mts tools/lightrender/examples/status-fx.mts out.png 420 340
// env: PROCEDURAL=1 (procedural meshes instead of the sculpts), STATUS=none,hit,burn,... (frame list),
//      TYPES=goblin,ogre,boss, CAM=game (gameplay camera distance instead of the close view)
import type * as T from 'three/webgpu';

export default async (THREE: typeof T) => {
  if (!process.env.OLD) await (await import('../../fxbake/pictures.mts')).lightFires(THREE);
  const { HordeRenderer } = await import('../../../src/render/horde/index.ts');
  const { ENEMY_TYPES } = await import('../../../src/sim/enemies.ts');
  const { MAX_ENEMIES } = await import('../../../src/sim/types.ts');
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x4a4e52);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x4a3e30, 1.2));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.4); sun.position.set(6, 14, 10); scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardNodeMaterial({ color: 0x5b4c3a, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const kinds = (process.env.TYPES ?? 'goblin,ogre,boss').split(',');
  const xs = kinds.map((_, k) => [-5.2, -1.2, 5.2][k] ?? k * 4);
  const camera = new THREE.PerspectiveCamera(32, Number(process.env.ASPECT ?? 420 / 340), 0.5, 500);
  const far = process.env.CAM === 'game';
  camera.position.set(0.4, far ? 46 : 8, far ? 30 : 27); camera.lookAt(0.4, far ? 2 : 4.2, 0);
  camera.updateMatrixWorld();

  const engine = { scene, camera, quality: 'low' } as any;
  const horde = new HordeRenderer(engine, { assets: false });
  if (!process.env.PROCEDURAL) {
    const { loadHordeAssetsNode } = await import('../../horde/assets-node.mts');
    const a = await loadHordeAssetsNode();
    horde.useAssets(a.models, a.anim);
  }
  const N = MAX_ENEMIES;
  const v: any = {
    eCount: kinds.length, eAlive: new Uint8Array(N), eType: new Uint8Array(N), eX: new Float32Array(N), eY: new Float32Array(N), eZ: new Float32Array(N),
    eYaw: new Float32Array(N), eHp: new Float32Array(N), eMaxHp: new Float32Array(N), eScale: new Float32Array(N), eAnim: new Float32Array(N),
    eAir: new Uint8Array(N), eSpin: new Float32Array(N), eFlash: new Float32Array(N), eFrozen: new Float32Array(N), eChill: new Float32Array(N),
    eBurn: new Float32Array(N), ePoison: new Float32Array(N), eShield: new Float32Array(N), eAffix: new Uint16Array(N), eBuried: new Uint8Array(N),
    eDying: new Float32Array(N), eVuln: new Float32Array(N), ePhase: new Uint8Array(N), eShock: new Float32Array(N), eGrav: new Float32Array(N), eBleedN: new Uint8Array(N), eCurse: new Float32Array(N),
  };
  const statuses = (process.env.STATUS ?? 'none,hit,burn,chill,frozen,shock,poison,gravity,marked,bleed,curse').split(',');
  let time = 0; const UP = Number(process.env.ALOFT ?? 0); if (UP) v.aloft = () => true; // ALOFT=3 TYPES=imp,imp,imp: flyers
  const frames = statuses.map((st, f) => ({
    t: f,
    before: () => {
      for (let i = 0; i < kinds.length; i++) {
        const t = ENEMY_TYPES.findIndex((d) => d.kind === kinds[i]);
        v.eAlive[i] = 1; v.eType[i] = t; v.eX[i] = xs[i]; v.eY[i] = UP; v.eZ[i] = 0; v.eYaw[i] = 0.35; v.eScale[i] = 1;
        v.eMaxHp[i] = 100; v.eHp[i] = 70;
        for (const k of ['eFlash', 'eFrozen', 'eChill', 'eBurn', 'ePoison', 'eVuln', 'eShock', 'eGrav', 'eBleedN', 'eCurse']) v[k][i] = 0;
        v.eAffix[i] = 0; v.ePhase[i] = 0;
      }
      // run the status for a while (char, rime and poison creep with exposure)
      const steps = 75;
      for (let s = 0; s < steps; s++) {
        const last = s === steps - 1;
        for (let i = 0; i < kinds.length; i++) {
          if (st === 'burn') v.eBurn[i] = 2.5;
          if (st === 'chill') v.eChill[i] = Math.min(5, s * 0.08);
          if (st === 'frozen') { v.eFrozen[i] = 1; v.eChill[i] = 0; }
          if (st === 'shock') v.eShock[i] = 0.6;
          if (st === 'poison') v.ePoison[i] = Math.min(8, s * 0.12);
          if (st === 'gravity') v.eGrav[i] = 0.5;
          if (st === 'bleed') v.eBleedN[i] = 8;
          if (st === 'curse') v.eCurse[i] = 6;
          if (st === 'marked') { v.eVuln[i] = 2; v.eAffix[i] = i === 0 ? 1 : 0; v.ePhase[i] = i === 2 ? 1 : 0; }
          if (st === 'hit') v.eFlash[i] = last ? 1 : 0;
        }
        time += 1 / 30;
        horde.update(v, 1 / 30, time);
      }
    },
  }));
  return { scene, camera, frames };
};
