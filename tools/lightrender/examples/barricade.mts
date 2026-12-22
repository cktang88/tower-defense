// Example: render one game part (the palisade) on a grey ground plane, three frames as it takes damage.
import type * as T from 'three/webgpu';
export default async (THREE: typeof T) => {
  const { BarricadeRenderer } = await import('../../../src/render/barricades.ts');
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x3a3d44);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a2e22, 1.2));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.4); sun.position.set(8, 14, 6); scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardNodeMaterial({ color: 0x6b5a44, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const engine = { scene } as any;
  const br = new BarricadeRenderer(engine);
  const { jobs } = await import('../../../src/perf/scheduler.ts');
  const { generateMap, heightAt } = await import('../../../src/sim/map.ts');
  const map = generateMap(1);
  const world: any = { barricades: [{ id: 1, x: 0, z: 0, yaw: 0.3, hp: 400, maxHp: 400, hitT: 0, atk: 0 }], map };
  const y = heightAt(map, 0, 0); ground.position.y = y;
  const camera = new THREE.PerspectiveCamera(40, 4 / 3, 0.1, 200); camera.position.set(9, y + 8, 12); camera.lookAt(0, y + 1, 0);
  const frames = [400, 220, 60].map((hp) => ({ t: hp, before: () => { world.barricades[0].hp = hp; br.update(world, 0); jobs.frame('loading', 1e6); br.update(world, 0); } }));
  return { scene, camera, frames };
};
