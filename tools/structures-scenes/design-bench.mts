// Cold vs cached designTower cost per delivery (the level-up hitch TowerRenderer.prewarm hides).
//   node --import tsx tools/structures-scenes/design-bench.mts
import { installGlobals } from '../lightrender/env.mts';
installGlobals();
const THREE = await import('three/webgpu');
const { useNodeAssets } = await import('./node-assets.mts');
await useNodeAssets(THREE as any);
const { designTower } = await import('../../src/render/structures/design.ts');
for (const d of ['bolt','cannon','beam','arc','nova','mine','summon','meteor']) {
  const r: any = { delivery: d, element: 'fire', mods: [], when: 'none', what: 'nova' };
  designTower(r, 2); const t0 = performance.now(); designTower(r, 4); const t1 = performance.now(); designTower(r, 4); const t2 = performance.now();
  console.log(d.padEnd(7), 'cold', (t1 - t0).toFixed(1), 'ms  cached', (t2 - t1).toFixed(2), 'ms');
}
process.exit(0);
