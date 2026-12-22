// Marks over towers (src/render/markers.ts) at zoom 62 and 120, on grass and on snow (SNOW=1): specialise, rune fits, can level.
import type * as T from 'three/webgpu';
export default async (THREE: typeof T) => {
  const { MarkerRenderer } = await import('../../../src/render/markers.ts');
  const { TowerRenderer } = await import('../../../src/render/structures/towers.ts');
  const { gameplayCamera } = await import('../metrics.mts');
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x202020);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a2e22, 1.6));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.4); sun.position.set(20, 40, 10); scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshStandardNodeMaterial({ color: process.env.SNOW ? 0xdfe6ee : 0x4c5230, roughness: 1 })); ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const engine = { scene, renderer: { shadowMap: { enabled: false } }, time: { value: 1 }, quality: 'high' } as any;
  const towers = new TowerRenderer(engine), marks = new MarkerRenderer(scene);
  const { World } = await import('../../../src/sim/world.ts'); const { generateMap } = await import('../../../src/sim/map.ts');
  const w = new World(generateMap(3), 3), kinds = ['bolt', 'cannon', 'arc', 'nova', 'beam'], els = ['lightning', 'fire', 'frost', 'poison', 'arcane'];
  for (let k = 0; k < 10; k++) { const t = w.placeTower({ delivery: kinds[k % 5], element: els[k % 5], mods: [], when: 'none', what: 'nova' } as any, (k % 5) * 8 - 16, k < 5 ? -4 : 5); t.y = 0; t.level = k < 5 ? 3 : 1; }
  towers.sync(w.towers, 0.03, 1);
  marks.set(w.towers.slice(0, 10).map((t, k) => ({ id: t.id, meaning: k < 5 ? 'spec' : k < 7 ? 'fit' : 'level' })), (id) => { const t = w.towerById(id)!; return { x: t.x, y: 0, z: t.z, top: towers.topOf(id) }; });
  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.5, 900);
  const look = (d: number, t: number) => ({ t, before: () => { marks.frame(t); towers.sync(w.towers, 0.03, 1); camera.position.set(0, Math.sin(0.98) * d, Math.cos(0.98) * d); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(); } });
  return { scene, camera, frames: [look(62, 0.65), look(120, 0.65)] };
};
