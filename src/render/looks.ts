// The looks won with Goals (game/goals.ts BANNERS, FINISHES): the cloth on the fortress and the militia flag, and the metal of every tower.
// Cheap: the metal is one shared uniform, the cloth is dyed once in the menu and never during a fight.
import * as THREE from 'three/webgpu';
import { BANNERS, FINISHES } from '../game/goals';
import { uFinish } from './structures/materials';
import { flagMat } from './militia';

const BASE = new THREE.Color(BANNERS.oxblood.cloth), MILITIA = flagMat.color.clone(), c = new THREE.Color();
interface Dyed { attr: THREE.BufferAttribute; at: number[]; was: Float32Array }

/** the vertices of the fortress painted as banner cloth: the default colour times a shade, rough and not metal */
function clothOf(root: THREE.Object3D): Dyed[] {
  const out: Dyed[] = [], seen = new Set<THREE.BufferGeometry>();
  root.traverse((o) => {
    const g = (o as THREE.Mesh).geometry; if (!g || seen.has(g)) return; seen.add(g);
    const attr = g.getAttribute('color') as THREE.BufferAttribute | undefined, mat = g.getAttribute('mat'); if (!attr || !mat || attr.itemSize !== 3) return;
    const at: number[] = [], was: number[] = [];
    for (let i = 0; i < attr.count; i++) {
      const k = attr.getX(i) / BASE.r;
      if (Math.abs(mat.getX(i) - 0.95) > 0.004 || mat.getY(i) > 0.01 || Math.abs(attr.getY(i) - BASE.g * k) > 0.002 || Math.abs(attr.getZ(i) - BASE.b * k) > 0.002) continue;
      at.push(i); was.push(k);
    }
    if (at.length) out.push({ attr, at, was: Float32Array.from(was) });
  });
  return out;
}

export class Looks {
  private cloth: Dyed[] | null = null;
  private banner = 'oxblood';
  private finish = '';
  /** call when the menu or a run opens; does nothing while the choice is the same. Returns the number of cloth vertices dyed. */
  apply(worn: { banner: string; finish: string }, fortress: THREE.Object3D | null): number {
    if (worn.finish !== this.finish) {
      this.finish = worn.finish;
      const m = FINISHES[worn.finish]?.metal; c.set(m || '#000000'); uFinish.value.set(c.r, c.g, c.b, m ? 1 : 0);
    }
    if (!fortress || worn.banner === this.banner) return 0;
    this.banner = worn.banner;
    c.set((BANNERS[worn.banner] ?? BANNERS.oxblood).cloth);
    let n = 0;
    for (const d of this.cloth ??= clothOf(fortress)) {
      d.at.forEach((v, i) => d.attr.setXYZ(v, c.r * d.was[i], c.g * d.was[i], c.b * d.was[i]));
      d.attr.needsUpdate = true; n += d.at.length;
    }
    flagMat.color.copy(worn.banner === 'oxblood' ? MILITIA : c);
    return n;
  }
}
