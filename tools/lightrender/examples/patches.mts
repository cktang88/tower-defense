// Burning, frozen, poisoned ... ground on the real battlefield: one patch behind, ten on one place in front.
//   LR_ACES=1 LR_TARGET=0,-30 LR_DIST=40 node --import tsx tools/lightrender/shot.mts tools/lightrender/examples/patches.mts out.png 1280 720
import type * as T from 'three/webgpu';
export default async (THREE: typeof T) => {
  const s = await ((await import('./environment.mts')).default as any)(THREE), { heightAt } = await import('../../../src/sim/map.ts');
  const { PatchRenderer } = await import('../../../src/render/fx/patches.ts');
  const p = new PatchRenderer(), [tx, tz] = (process.env.LR_TARGET ?? '0,5').split(',').map(Number), at = (x: number, z: number) => Math.max(0, heightAt(s.map, x, z));
  p.ground = at; s.scene.add(p.mesh); p.begin(7.3, 0);
  for (let k = 0; k < 7; k++) for (const [z, n] of [[-8, 1], [4, 10]]) for (let i = 0; i < n; i++) {
    const q = n > 1 ? 0.55 * Math.sqrt(i) : 0, x = tx + (k - 3) * 8.6 + Math.cos(i * 2.4) * q, y = tz + z + Math.sin(i * 2.4) * q;
    p.add(k, x, at(x, y) + 0.05, y, 3.4, 1);
  }
  p.merge(); p.end();
  return s;
};
