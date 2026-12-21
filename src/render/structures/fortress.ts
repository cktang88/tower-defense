import * as THREE from 'three/webgpu';
import type { Engine } from '../engine';
export function buildFortress(engine: Engine, x: number, y: number, z: number) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  engine.scene.add(group);
  return { group, update(_dt: number, _time: number, _livesFrac: number) {}, gate: new THREE.Vector3(x, y, z + 15) };
}
