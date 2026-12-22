// The heatmap over a real land after a real wave: glows, badges, where enemies died (render/heat.ts). No browser.
//   LR_BY=damage|value   LR_DIST, LR_TARGET, LR_BIOME as in environment.mts
import type * as T from 'three/webgpu';
export default async (THREE: typeof T) => {
  const { scene, camera, env, map } = await ((await import('./environment.mts')).default as any)(THREE);
  const { World } = await import('../../../src/sim/world.ts');
  const { canBuild } = await import('../../../src/sim/map.ts');
  const { reportOf } = await import('../../../src/game/towerstats.ts');
  const { MarkerBoard, heatMarkers } = await import('../../../src/render/heat.ts');
  const { designTower } = await import('../../../src/render/structures/design.ts');
  const { instantiate } = await import('../../../src/render/structures/towers.ts');
  const { useNodeAssets } = await import('../../structures-scenes/node-assets.mts');
  await useNodeAssets(THREE);
  const w = new World(map, 3) as any, kinds = [['bolt', 'fire', ['split']], ['arc', 'lightning', ['chain']], ['cannon', 'fire', ['explosive']], ['nova', 'frost', []], ['bolt', 'poison', []], ['meteor', 'fire', []]];
  let n = 0;
  for (let z = -40; z < 50 && n < 16; z += 5) for (let x = -44; x < 44 && n < 16; x += 9) if (canBuild(map, x, z) && w.towers.every((t: any) => Math.hypot(t.x - x, t.z - z) > 9)) {
    const [delivery, element, mods] = kinds[n++ % kinds.length] as any, t = w.placeTower({ delivery, element, mods, when: 'none', what: 'nova' }, x, z); w.led.spend(t.id, 100 + (n % 4) * 60);
    const inst = instantiate(designTower(t.recipe, 4), new THREE.MeshStandardNodeMaterial({ color: 0x8a8478, roughness: 0.85 }), false); inst.root.position.set(t.x, t.y, t.z); scene.add(inst.root);
  }
  w.lives = w.maxLives = 1e6;
  for (let k = 0; k < 900; k++) w.spawn(k % 5, k % map.paths.length, 0, 3, k % 60);
  for (let k = 0; k < 1500; k++) { w.tick(1 / 30); w.events.length = 0; w.numbers.length = 0; }
  w.led.close(1, w.towers);
  const b = new MarkerBoard(), rep = reportOf(w.led.info, w.led.waves[0]);
  b.set(heatMarkers(rep, w.led.waves[0], (process.env.LR_BY ?? 'damage') as 'damage', map, env.bridges, (id: number) => { const t = w.towerById(id); return t && { x: t.x, y: t.y, z: t.z, top: 5.8 }; }));
  b.show.value = 1; b.px.value = 2 * Math.tan((camera.fov * Math.PI) / 360) / 720; b.mesh.visible = true; scene.add(b.mesh);
  console.log(rep.rows.map((t: any) => `${t.name} ${Math.round(t.dealt)} ${Math.round(t.share * 100)}%`).join('\n'));
  return { scene, camera };
};
