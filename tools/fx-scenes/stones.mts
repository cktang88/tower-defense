// The boulder of every element side by side on a bit of road, close up:
//   LR_ACES=1 node --import tsx tools/lightrender/shot.mts tools/fx-scenes/stones.mts out.png 1400 420
import type * as T from 'three/webgpu';
export default async (THREE: typeof T) => {
  const { BoulderFx } = await import('../../src/render/fx/boulder.ts'), { ALL_ELEMENTS } = await import('../../src/sim/components.ts');
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x15181d);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 40), new THREE.MeshStandardNodeMaterial({ color: 0x4a4a4c, roughness: 1 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  scene.add(new THREE.HemisphereLight(0x9fb8e0, 0x40382e, 0.9));
  const sun = new THREE.DirectionalLight(0xffe2b8, 3.2); sun.position.set(-12, 18, 8); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 12, bottom: -12, far: 60 }); scene.add(sun);
  const fx = new BoulderFx(); scene.add(fx.group);
  const all = ALL_ELEMENTS.map((element, k) => ({ id: k + 1, element, wait: 0, state: 1, x: (k - 3) * 5.4, y: 2.1, z: 0, r: 2.1, went: 30, lift: 0 }));
  for (let k = 0; k < 40; k++) { for (const s of all) s.z = 4 - k * 0.1; fx.frame(all as never, 50 + k / 60); }
  const camera = new THREE.PerspectiveCamera(30, Number(process.argv[4] ?? 1400) / Number(process.argv[5] ?? 420), 0.1, 200); camera.position.set(0, 20, 17); camera.lookAt(0, 1.2, 0);
  return { scene, camera };
};
