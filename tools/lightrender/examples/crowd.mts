// The packed road of a real late wave, with solid bodies (src/sim/crowd.ts) or without: before/after shots and frame strips.
//   LR_ACES=1 WAVE=19 SEC=40 node --import tsx tools/lightrender/shot.mts tools/lightrender/examples/crowd.mts out.png 1280 720
// SOLID=0: foes overlap as they used to. FRAMES=4 GAP=0.25: a strip, GAP seconds apart. AT=x,z: look here (default: the
// densest spot, printed). COUNT=0.5: half the bodies. DIST (62 = the game's default zoom).
import type * as T from 'three/webgpu';
import { stage } from '../stage.mts';
import { overlaps, density } from '../../horde/crowdstats.mts';

export default async (THREE: typeof T) => {
  const { Crowd } = await import('../../../src/sim/crowd.ts');
  if (process.env.SOLID === '0') Crowd.prototype.step = () => {};
  const K = Number(process.env.COUNT ?? 1);
  if (K !== 1) {
    const { Game } = await import('../../../src/game/game.ts');
    const P = Game.prototype as any, plan = P.planFor;
    P.planFor = function (...a: any[]) { const p = plan.apply(this, a); for (const g of p.groups) if (g.count > 20) { const n = Math.round(g.count * K); g.interval *= g.count / n; g.count = n; } return p; };
  }
  const s = await stage(THREE, { wave: Number(process.env.WAVE ?? 19), seed: Number(process.env.SEED ?? 3), seconds: Number(process.env.SEC ?? 40), dist: Number(process.env.DIST ?? 62) });
  if (process.env.AT) {
    const [x, z] = process.env.AT.split(',').map(Number), c = s.camera, dir = c.getWorldDirection(new THREE.Vector3()), k = -c.position.y / dir.y;
    c.position.x += x - (c.position.x + dir.x * k); c.position.z += z - (c.position.z + dir.z * k); c.updateMatrixWorld();
    s.play(1 / 30); // the horde only draws what the camera saw
  }
  const dir = s.camera.getWorldDirection(new THREE.Vector3()), k = -s.camera.position.y / dir.y;
  console.log('looking at', (s.camera.position.x + dir.x * k).toFixed(1), (s.camera.position.z + dir.z * k).toFixed(1), 'foes', s.w.aliveCount, overlaps(s.w), density(s.w));
  s.fx.group.visible = false;
  const n = Number(process.env.FRAMES ?? 1), gap = Number(process.env.GAP ?? 0.25);
  return { scene: s.scene, camera: s.camera, frames: Array.from({ length: n }, (_, t) => ({ t, before: () => { if (t) s.play(gap); } })) };
};
