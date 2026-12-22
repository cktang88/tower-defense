// Smelters: squat stone forge-houses with a roaring chimney and a crucible of molten gold.
import { Lamp } from './lamps';
import * as THREE from 'three/webgpu';
import type { Engine } from './engine';
import type { World } from '../sim/world';
import { heightAt } from '../sim/map';
import { kit, kitAdd, kitReady, kitVersion, loadKit } from './structures/kit';
import { GeoBuilder } from './structures/geo';
import { structureMaterial, newState } from './structures/materials';

const kitMat = structureMaterial();
const kitState = newState();

const stone = new THREE.MeshStandardMaterial({ color: 0x8a8478, roughness: 0.9, flatShading: true });
const stoneDark = new THREE.MeshStandardMaterial({ color: 0x5e5951, roughness: 0.92, flatShading: true });
const timber = new THREE.MeshStandardMaterial({ color: 0x6a4a30, roughness: 0.88 });
const slate = new THREE.MeshStandardMaterial({ color: 0x4e4a44, roughness: 0.8, flatShading: true });
const iron = new THREE.MeshStandardMaterial({ color: 0x3e3a36, roughness: 0.5, metalness: 0.8 });
const molten = new THREE.MeshStandardMaterial({ color: 0xffb040, emissive: 0xff8a1a, emissiveIntensity: 1.6, roughness: 0.4 });
const ember = new THREE.MeshStandardMaterial({ color: 0xff7a2a, emissive: 0xff5a10, emissiveIntensity: 1.8 });
const goldBar = new THREE.MeshStandardMaterial({ color: 0xe8b84a, roughness: 0.3, metalness: 0.95 });

/** faces roughly toward the map centre and the fortress */
export const smelterYaw = (x: number, z: number): number => Math.atan2(-x, -z - 40) + Math.PI;
export function smelterMesh(seed: number): THREE.Group {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
  };
  if (kitReady() && kit('blacksmith')) {
    // CC0 kit forge: the KayKit blacksmith (stone forge-house with its own chimney and anvil yard) on a
    // flagstone plinth, plus a stone pile and a barrel; the crucible, gold bars and furnace light stay ours
    const b = new GeoBuilder(seed + 5);
    b.aoHeight = 2.5;
    kitAdd(b, 'blacksmith', 0, 0, 0, Math.PI, { w: 5.6 });
    kitAdd(b, 'stone_pile', -2.6, 0, 1.9, seed * 0.7, { w: 1.3 });
    kitAdd(b, 'barrel', 2.6, 0, 1.6, seed, { h: 0.85 });
    const m = new THREE.Mesh(b.build(), kitMat);
    m.userData.st = kitState;
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  } else {
  // plinth + house
  add(new THREE.BoxGeometry(5.4, 0.5, 4.4), stoneDark, 0, 0.25, 0);
  add(new THREE.BoxGeometry(4.6, 2.4, 3.6), stone, 0, 1.7, 0);
  for (const x of [-2.25, 2.25]) for (const z of [-1.75, 1.75]) add(new THREE.BoxGeometry(0.3, 2.5, 0.3), timber, x, 1.75, z);
  add(new THREE.BoxGeometry(4.8, 0.25, 0.25), timber, 0, 2.95, 1.8);
  add(new THREE.BoxGeometry(4.8, 0.25, 0.25), timber, 0, 2.95, -1.8);
  // pitched slate roof
  const roof = new THREE.CylinderGeometry(0.01, 2.6, 1.6, 4, 1); roof.rotateY(Math.PI / 4); roof.scale(1.25, 1, 1);
  add(roof, slate, 0, 3.85, 0);
  // chimney with ember mouth
  add(new THREE.BoxGeometry(1.0, 3.2, 1.0), stoneDark, 1.4, 4.2, -0.6);
  add(new THREE.BoxGeometry(1.2, 0.3, 1.2), stone, 1.4, 5.9, -0.6);
  add(new THREE.BoxGeometry(0.6, 0.12, 0.6), ember, 1.4, 6.06, -0.6);
  // furnace mouth on the front
  add(new THREE.BoxGeometry(1.3, 1.1, 0.1), ember, -0.6, 1.2, 1.83);
  add(new THREE.BoxGeometry(1.6, 0.2, 0.25), iron, -0.6, 1.85, 1.86);
  }
  // crucible + gold bars outside
  const cr = add(new THREE.CylinderGeometry(0.6, 0.45, 0.7, 12), iron, 1.6, 0.85, 2.4);
  cr.name = 'crucible';
  const pool = add(new THREE.CircleGeometry(0.52, 14), molten, 1.6, 1.21, 2.4); pool.rotation.x = -Math.PI / 2; pool.name = 'pool';
  for (let k = 0; k < 3 + (seed % 3); k++) add(new THREE.BoxGeometry(0.5, 0.18, 0.24), goldBar, -1.8 + (k % 2) * 0.55, 0.6 + Math.floor(k / 2) * 0.19, 2.5, 0.1 * k);
  const light = new Lamp(0xff8a2a, 18, 9, 2); light.position.set(-0.6, 1.4, 2.6); g.add(light); light.name = 'glow';
  return g;
}

export class EconomyRenderer {
  private views = new Map<number, THREE.Group>();
  private kitV = -1;
  constructor(private engine: Engine) { void loadKit(); }
  update(w: World, time: number) {
    if (kitReady() && this.kitV !== kitVersion()) {
      this.kitV = kitVersion();
      for (const v of this.views.values()) this.engine.scene.remove(v);
      this.views.clear();
    }
    const live = new Set<number>();
    for (const m of w.smelters) {
      live.add(m.id);
      let v = this.views.get(m.id);
      if (!v) {
        v = smelterMesh(m.id);
        v.position.set(m.x, heightAt(w.map, m.x, m.z), m.z);
        v.rotation.y = smelterYaw(m.x, m.z);
        this.engine.scene.add(v);
        this.views.set(m.id, v);
      }
      const glow = v.getObjectByName('glow') as Lamp;
      glow.intensity = 14 + Math.sin(time * 7 + m.id) * 3 + Math.sin(time * 13.1) * 2;
    }
    for (const [id, v] of this.views) if (!live.has(id)) { this.engine.scene.remove(v); this.views.delete(id); }
  }
}
