// Pools with nothing in them (shots, sparks, decals, spell debris before the first shot) are taken out of the picture.
// three goes through every visible object each frame and in each pass, and builds its shader, also when it draws nothing.
import type * as THREE from 'three/webgpu';
import type { Warmer } from './warm';

type Drawn = THREE.Object3D & { material?: THREE.Material; geometry?: THREE.InstancedBufferGeometry; isInstancedMesh?: boolean; count?: number };

/** would drawing this put nothing on screen? */
export function empty(q: THREE.Object3D): boolean {
  const o = q as Drawn, g = o.geometry;
  return o.count === 0 || !!g && (g.drawRange.count === 0 || (g.isInstancedBufferGeometry === true && g.instanceCount === 0));
}

const RESCAN = 30;
/** Objects are put to sleep through their layers, so whoever owns `visible` never notices. */
export class Sleeper {
  private pools: Drawn[] = [];
  private asleep = new Map<Drawn, number>();
  /** has been in the picture: never held back again */
  private seen = new WeakSet<Drawn>();
  private age = RESCAN;
  constructor(private scene: THREE.Scene, private warmer: Warmer, /** build a shader now: something is waiting to be seen */ private hurry: (o: THREE.Object3D) => void) {}

  /** once a frame, before anything is drawn. `hold`: a pool that fills before its shader is written stays hidden until it is */
  frame(hold: boolean): void {
    if (++this.age >= RESCAN) this.scan();
    for (const o of this.pools) {
      if (!o.visible) continue; // hidden by its owner: nothing is waiting to see it
      const was = this.asleep.get(o), none = empty(o), wait = !none && hold && !this.seen.has(o) && !this.warmer.isWritten(o);
      if (wait && !this.warmer.isReady(o)) this.hurry(o);
      if (none || wait) { if (was === undefined) { this.asleep.set(o, o.layers.mask); o.layers.mask = 0; } continue; }
      this.seen.add(o);
      if (was !== undefined) { this.asleep.delete(o); o.layers.mask = was; }
    }
  }
  get sleeping(): number { return this.asleep.size; }

  /** which objects are pools: those whose size changes, or that are empty now */
  private scan(): void {
    this.age = 0;
    const live = new Set<Drawn>();
    this.scene.traverse((q) => {
      const o = q as Drawn;
      if (o.material && (o.isInstancedMesh || o.geometry?.isInstancedBufferGeometry || this.asleep.has(o) || empty(o))) live.add(o);
    });
    for (const o of this.asleep.keys()) if (!live.has(o)) this.asleep.delete(o);
    this.pools = [...live];
  }
}
