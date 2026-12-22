// Barricades thrown across the road (structures/palisade.ts): the wall splinters stage by stage as the horde batters it.
import * as THREE from 'three/webgpu';
import { structureMaterial, newState, type StructState } from './structures/materials';
import { palisadeGeometry, palisadeJob, stageAt, STAGES, VARIANTS } from './structures/palisade';
import { jobs, PRI } from '../perf/scheduler';
import type { Engine } from './engine';
import { markInk, INK } from './post/ink';
import type { World } from '../sim/world';
import { heightAt } from '../sim/map';

/** beyond this the plain version is drawn (metres from the camera) */
const FAR = 95;
const cache = new Map<number, THREE.BufferGeometry>();
const key = (variant: number, stage: number, far: boolean): number => variant * 100 + stage * 2 + (far ? 1 : 0);
function geometry(variant: number, stage: number, far: boolean): THREE.BufferGeometry {
  const k = key(variant, stage, far);
  let g = cache.get(k);
  if (!g) cache.set(k, (g = palisadeGeometry(variant, stage, far)));
  return g;
}

const asked = new Set<number>();
/** have it built in slices between frames */
function ahead(variant: number, stage: number, far: boolean): void {
  const k = key(variant, stage, far);
  if (cache.has(k) || asked.has(k)) return;
  asked.add(k);
  jobs.add('barricade', function* () { const g = yield* palisadeJob(variant, stage, far); if (!cache.has(k)) cache.set(k, g); }, { priority: PRI.soon });
}

/** a barricade as it stands when new, stakes towards +z (also the ghost under the cursor) */
export function palisadeMesh(id: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry(id % VARIANTS, 0, false), structureMaterial());
  mesh.name = 'barricade'; mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData.st = { ...newState(), outline: 0.25 };
  markInk(mesh, INK.structure);
  return mesh;
}

interface Pal { mesh: THREE.Mesh; st: StructState; variant: number; shown: number }

export class BarricadeRenderer {
  private pals = new Map<number, Pal>();
  constructor(private engine: Engine) {}
  /** the three walls as they stand when new, so the first click on the road does not wait for them */
  prepare(): void { for (let v = 0; v < VARIANTS; v++) ahead(v, 0, false); }

  update(w: World, time: number) {
    const cam = this.engine.camera?.position;
    for (const b of w.barricades) {
      let p = this.pals.get(b.id);
      const f = Math.min(1, Math.max(0, b.hp / b.maxHp)), stage = stageAt(f), y = heightAt(w.map, b.x, b.z);
      if (!p) {
        const mesh = palisadeMesh(b.id), st = mesh.userData.st as StructState;
        if (stage) mesh.geometry = geometry(b.id % VARIANTS, stage, false);
        mesh.position.set(b.x, y, b.z);
        this.engine.scene.add(mesh);
        this.pals.set(b.id, (p = { mesh, st, variant: b.id % VARIANTS, shown: -1 }));
      }
      const m = p.mesh, d = cam ? (cam.x - b.x) ** 2 + (cam.y - y) ** 2 + (cam.z - b.z) ** 2 : 0, was = p.shown >= 0 && p.shown % 2 === 1;
      const far = d > (was ? FAR * 0.94 : FAR) ** 2, show = key(p.variant, stage, far);
      if (show !== p.shown) {
        // the last state stays up for the moment it takes to build the next
        if (cache.has(show) || p.shown < 0) { m.geometry = geometry(p.variant, stage, far); p.shown = show; } else ahead(p.variant, stage, far);
      } else if (stage + 1 < STAGES) ahead(p.variant, stage + 1, far);
      p.st.dmg = (1 - f) * 0.6;
      m.position.set(b.x, y, b.z);
      // the wall stands square to the road with its stakes towards the foe, and shudders under blows
      const hit = b.hitT > 0 ? 1 : 0;
      m.rotation.set(hit * Math.sin(time * 47) * 0.012, b.yaw + Math.PI, hit * Math.sin(time * 61) * 0.006, 'YXZ');
    }
    if (this.pals.size > w.barricades.length) for (const [id, p] of this.pals) if (!w.barricades.some((b) => b.id === id)) { this.engine.scene.remove(p.mesh); this.pals.delete(id); }
  }
}
