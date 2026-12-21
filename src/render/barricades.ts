// Spiked timber palisades thrown across the road. Logs splinter away as the horde batters them.
import * as THREE from 'three/webgpu';
import type { Engine } from './engine';
import { markInk, INK } from './post/ink';
import type { World } from '../sim/world';
import { heightAt } from '../sim/map';
import { mulberry32 } from '../sim/rng';

interface Pal { id: number; group: THREE.Group; logs: THREE.Object3D[]; base: { rx: number; rz: number; y: number }[] }

const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.9, flatShading: true });
const woodDark = new THREE.MeshStandardMaterial({ color: 0x3e2a1a, roughness: 0.95, flatShading: true });
const iron = new THREE.MeshStandardMaterial({ color: 0x45403c, roughness: 0.5, metalness: 0.8 });
const logGeo = (() => {
  const shaft = new THREE.CylinderGeometry(0.2, 0.24, 2.6, 7);
  shaft.translate(0, 1.3, 0);
  return shaft;
})();
const tipGeo = (() => { const g = new THREE.ConeGeometry(0.2, 0.6, 7); g.translate(0, 2.9, 0); return g; })();
const beamGeo = new THREE.BoxGeometry(10.2, 0.22, 0.22);
const spikeGeo = (() => { const g = new THREE.ConeGeometry(0.07, 0.9, 5); g.rotateX(Math.PI / 2); g.translate(0, 0, 0.45); return g; })();

export class BarricadeRenderer {
  private pals = new Map<number, Pal>();
  constructor(private engine: Engine) {}

  private build(id: number): Pal {
    const rnd = mulberry32(id * 977);
    const group = new THREE.Group();
    const logs: THREE.Object3D[] = [];
    const base: Pal['base'] = [];
    const n = 18;
    for (let k = 0; k < n; k++) {
      const log = new THREE.Group();
      const shaft = new THREE.Mesh(logGeo, rnd() < 0.3 ? woodDark : wood);
      const tip = new THREE.Mesh(tipGeo, wood);
      shaft.castShadow = tip.castShadow = true;
      log.add(shaft, tip);
      const x = (k - (n - 1) / 2) * 0.56 + (rnd() - 0.5) * 0.1;
      log.position.set(x, 0, (rnd() - 0.5) * 0.15);
      const rx = 0.22 + (rnd() - 0.5) * 0.12, rz = (rnd() - 0.5) * 0.12;
      log.rotation.set(rx, 0, rz);
      log.scale.y = 0.8 + rnd() * 0.35;
      base.push({ rx, rz, y: 0 });
      group.add(log);
      logs.push(log);
    }
    for (const y of [0.7, 1.7]) {
      const beam = new THREE.Mesh(beamGeo, woodDark);
      beam.position.set(0, y, 0.25 + y * 0.2);
      beam.rotation.x = 0.22;
      beam.castShadow = true;
      group.add(beam);
    }
    // iron spikes facing the horde (+z of the palisade is "toward the enemy")
    for (let k = 0; k < 9; k++) {
      const sp = new THREE.Mesh(spikeGeo, iron);
      sp.position.set((k - 4) * 1.1, 1.2 + (k % 2) * 0.5, -0.2);
      sp.rotation.y = Math.PI;
      sp.rotation.x = -0.25;
      group.add(sp);
    }
    markInk(group, INK.structure);
    this.engine.scene.add(group);
    return { id, group, logs, base };
  }

  update(w: World, time: number) {
    const live = new Set<number>();
    for (const b of w.barricades) {
      live.add(b.id);
      let p = this.pals.get(b.id);
      if (!p) { p = this.build(b.id); this.pals.set(b.id, p); }
      const y = heightAt(w.map, b.x, b.z);
      p.group.position.set(b.x, y, b.z);
      // logs span across the road: rotate so the row is perpendicular to the path direction, spikes facing back up the road
      p.group.rotation.y = b.yaw + Math.PI;
      const f = Math.max(0, b.hp / b.maxHp);
      const shake = b.hitT > 0 ? Math.sin(time * 70) * 0.03 : 0;
      p.logs.forEach((log, k) => {
        // logs splinter away one by one as health drops (outer ones first)
        const order = Math.abs(k - (p!.logs.length - 1) / 2) / ((p!.logs.length - 1) / 2);
        const gone = f < 0.25 + order * 0.6 && (k % 3 !== 1);
        log.visible = !gone || f > 0.9;
        log.rotation.x = p!.base[k].rx + (1 - f) * 0.35 * ((k % 2) * 2 - 1) + shake;
        log.rotation.z = p!.base[k].rz + (1 - f) * 0.25 * (k % 3 - 1);
      });
    }
    for (const [id, p] of this.pals) if (!live.has(id)) { this.engine.scene.remove(p.group); this.pals.delete(id); }
  }
}
