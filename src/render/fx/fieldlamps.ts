// The light that burning ground, lightning and magic throw on the land and the air round them: a few lamps that go where the
// largest fields lie. They are painted into the lamp map (render/lamps.ts), so a pixel pays nothing for them.
import * as THREE from 'three/webgpu';
import type { Field } from '../../sim/types';
import { ELEMENTS } from '../../sim/components';
import { Lamp } from '../lamps';

const MANY = 10, STRONG: Record<Field['kind'], number> = { burn: 13, static: 11, singularity: 9, arcane: 9, ice: 6, venom: 6, gold: 7 };
/** an element's light: its colour, so deep that it still reads as that colour on brown earth */
export function lightOf(element: Field['element'], c: THREE.Color): THREE.Color { if (element === 'fire') return c.setRGB(1, 0.38, 0.09); c.setHex(ELEMENTS[element].color); const m = Math.max(c.r, c.g, c.b) || 1; return c.setRGB((c.r / m) ** 1.25, (c.g / m) ** 1.25, (c.b / m) ** 1.25); }

export class FieldLamps {
  private lamps: Lamp[] = []; private of: (Field | null)[] = []; private picked: Field[] = [];
  constructor(parent: THREE.Object3D) { for (let i = 0; i < MANY; i++) { const l = new Lamp(0xffffff, 0, 13, 1.7); l.name = 'field light'; parent.add(l); this.lamps.push(l); this.of.push(null); } }
  /** once a frame. A field keeps its lamp as long as it lies, so no light jumps about */
  update(fields: readonly Field[], dt: number): void {
    const P = this.picked; P.length = 0;
    for (const f of fields) if (f.active && f.radius >= 1.5) P.push(f);
    for (let i = 0; i < MANY; i++) {
      const l = this.lamps[i]; let f = this.of[i];
      if (f && !(f.active && P.includes(f))) f = this.of[i] = null;
      if (!f && l.intensity < 0.05) for (const n of P) if (!this.of.includes(n) && !this.of.some((o) => o && (o.x - n.x) ** 2 + (o.z - n.z) ** 2 < 16)) { f = this.of[i] = n; break; } // several on one place shine as one
      if (f) { l.position.set(f.x, f.y + 2.4, f.z); lightOf(f.element, l.color); l.distance = 8 + f.radius * 1.6; }
      const goal = f ? STRONG[f.kind] * Math.min(1, f.life / 0.6) : 0;
      l.intensity += (goal - l.intensity) * Math.min(1, dt * 7); if (l.intensity < 0.05 && !f) l.intensity = 0;
    }
  }
}
