// Shock rings, scorch marks and foot shadows on sloping land: none may be cut off by the ground.
//   LR_ACES=1 LR_TARGET=0,-30 LR_DIST=40 node --import tsx tools/lightrender/shot.mts tools/lightrender/examples/lean.mts out.png 1280 720
import type * as T from 'three/webgpu';
export default async (THREE: typeof T) => {
  const s = await ((await import('./environment.mts')).default as any)(THREE), { heightAt } = await import('../../../src/sim/map.ts');
  const { DecalPool, DGLOW, DDARK } = await import('../../../src/render/fx/decals.ts'), { InstPool } = await import('../../../src/render/horde/pool.ts');
  const { blobMaterial } = await import('../../../src/render/horde/overlays.ts'), { packLean } = await import('../../../src/render/horde/lean.ts');
  (await import('../../../src/render/fx/land.ts')).setLand(s.map);
  const mat = blobMaterial(); mat.side = THREE.DoubleSide;
  const [tx, tz] = (process.env.LR_TARGET ?? '0,5').split(',').map(Number), at = (x: number, z: number) => heightAt(s.map, x, z);
  const glow = new DecalPool(64, 'glow'), dark = new DecalPool(64, 'dark'), feet = new InstPool(new THREE.PlaneGeometry(1, 1), ['iPos', 'iSz'], mat, 512);
  for (const p of [glow, dark]) { p.begin(3.1); s.scene.add(p.mesh); }
  for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) {
    const x = tx + i * 14, z = tz + j * 13, y = at(x, z); if (y < -3) continue;
    glow.add(x, y + 0.08, z, 6, 1, 0.55, 0.2, 1.2, DGLOW.SHOCK, 0.55, 0, i * 0.3 + j); dark.add(x, y + 0.05, z, 3, 0.05, 0.04, 0.03, 1, DDARK.SCORCH, 0.2, 0, i * 0.2 + j);
  }
  for (let x = tx - 30; x < tx + 30; x += 3) for (let z = tz - 20; z < tz + 20; z += 3) {
    const y = at(x, z); if (y < -3) continue;
    feet.data.set([x, y, z, packLean(s.map, x, y, z), 2.4, 0.8, 0, 1], feet.count++ * 8);
  }
  feet.commit(); feet.mesh.renderOrder = 1; s.scene.add(feet.mesh); glow.end(); dark.end();
  return s;
};
