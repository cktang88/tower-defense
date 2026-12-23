// Reaction callouts: every reaction the sim reports plays its own effect where it happened, and now and then carries
// its name. The names teach: LabelGate shows each one the first few times this player ever makes it, and from then on once
// a wave at most. There is never more than one on screen, and the tower report tells the rest.
import { crowd } from '../horde/crowd';
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { FxEvent } from '../../sim/types';
import { MARK } from './marks';
import type { Moments } from './moments';
import { ss } from '../fx/tslutil';

type N = any;
const { Fn, attribute, positionGeometry, uv, vec2, vec3, vec4, float, texture, cameraViewMatrix, cameraProjectionMatrix, clamp, mix, uniform, max } = TSL as N;

export type Reaction = Extract<FxEvent, { t: 'reaction' }>['name'];
/** row order of public/assets/ui/callouts.png (tools/pack-callouts.py) */
export const LABELS: Reaction[] = ['steam', 'flashfire', 'shatter', 'livewire', 'grounding'];
const TINT: Record<Reaction, [number, number, number]> = {
  steam: [0.86, 0.94, 1.0], flashfire: [1.0, 0.5, 0.08], shatter: [0.45, 0.85, 1.0], livewire: [1.0, 0.86, 0.2], grounding: [0.68, 0.46, 1.0],
};
/** seconds a name stays; `new`: while it is still being learnt */
export const LABEL_LIFE = { new: 2.6, known: 1.5 };
/** showings until a name is known, and the seconds between two of them */
export const LEARN = { times: 3, apart: 12 };
/** height of the letters on screen: a share of the window, but never too small to read on a phone */
export const letterPx = (windowH: number, isNew: boolean): number => Math.max(11, windowH * 0.018) * (isNew ? 1.2 : 1);
/** the letters take this much of a row of the sheet */
const LETTER = 46 / 96;
const FOV = 2 * Math.tan((19 * Math.PI) / 180);

/** Decides which reactions get a written name. */
export class LabelGate {
  /** showings so far, ever: the game puts the player's own record here */
  made: Record<string, number> = {};
  /** called when `made` has changed */
  learnt: () => void = () => {};
  wave = 0;
  private told: Record<string, number> = {}; private next: Record<string, number> = {}; private any = -1;
  reset() { this.told = {}; this.next = {}; }
  isNew(name: string): boolean { return (this.made[name] ?? 0) < LEARN.times; }
  /** the seconds it may stay, or 0: no name this time */
  allow(name: string, now: number): number {
    const fresh = this.isNew(name);
    if (now < this.any || now < (this.next[name] ?? -1) || (!fresh && this.told[name] === this.wave)) return 0;
    const life = fresh ? LABEL_LIFE.new : LABEL_LIFE.known;
    this.told[name] = this.wave; this.next[name] = now + LEARN.apart; this.any = now + life;
    if (fresh) { this.made[name] = (this.made[name] ?? 0) + 1; this.learnt(); }
    return life;
  }
}

export class Callouts {
  readonly gate = new LabelGate();
  readonly mesh: THREE.Mesh;
  private uPos: N = uniform(new THREE.Vector3()); private uRow: N = uniform(0); private uAge: N = uniform(1); private uTint: N = uniform(new THREE.Vector3(1, 1, 1)); private uSize: N = uniform(0.03);
  private age = 1; private life = 1; private clock = 0; private isNew = false;
  private lastFx: Record<string, number> = {};
  private ready = false;
  private atlas = new THREE.Texture();

  constructor(scene: THREE.Object3D, private moments: Moments) {
    const m = new THREE.NodeMaterial();
    m.transparent = true; m.depthTest = false; m.depthWrite = false;
    m.vertexNode = Fn(() => {
      const mv = cameraViewMatrix.mul(vec4(this.uPos.add(vec3(0, this.uAge.mul(1.6), 0)), 1));
      // it stands just above the spot, and is as large at every zoom; a quick pop, then still
      const h = mv.z.negate().mul(this.uSize).mul(mix(float(1.25), float(1), ss(0, 0.1, this.uAge)));
      return cameraProjectionMatrix.mul(vec4(mv.xy.add(positionGeometry.xy.mul(vec2(h.mul(512 / 96), h))).add(vec2(0, h.mul(1.3))), mv.z, 1));
    })();
    const t: N = texture(this.atlas, vec2(uv().x, uv().y.add(float(LABELS.length - 1).sub(this.uRow)).div(LABELS.length)));
    const fade = ss(0, 0.05, this.uAge).mul(ss(1, 0.75, this.uAge));
    m.fragmentNode = vec4(mix(vec3(0.02, 0.015, 0.03), this.uTint.mul(uv().y.mul(0.35).add(0.8)), t.x), max(t.x, t.y.mul(0.85)).mul(fade));
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
    this.mesh.name = 'reaction-label'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 60; this.mesh.visible = false;
    scene.add(this.mesh);
    if (typeof createImageBitmap === 'function') new THREE.TextureLoader().load('./assets/ui/callouts.png', (q) => this.useAtlas(q), undefined, () => console.warn('[elements] reaction labels unavailable'));
  }
  useAtlas(t: THREE.Texture) {
    const a = this.atlas as any;
    a.image = t.image; a.isDataTexture = (t as any).isDataTexture; a.flipY = (t as any).isDataTexture ? false : true;
    a.colorSpace = THREE.NoColorSpace; a.minFilter = a.magFilter = THREE.LinearFilter; a.generateMipmaps = false; a.needsUpdate = true;
    this.ready = true;
  }

  /** x, y, z: where it happened; ground: floor height there */
  reaction(name: Reaction, x: number, y: number, z: number, ground: number, now: number) {
    if (now - (this.lastFx[name] ?? -9) >= 0.5) { this.lastFx[name] = now; this.effect(name, x, y, z, ground + 0.13); }
    if (!this.ready) return;
    const fresh = this.gate.isNew(name), life = this.gate.allow(name, this.clock);
    if (!life) return;
    this.life = life; this.isNew = fresh; this.age = 0;
    this.uPos.value.set(x, Math.max(y, ground) + 2.5, z); this.uRow.value = LABELS.indexOf(name); this.uTint.value.set(...TINT[name]);
  }

  private effect(name: Reaction, x: number, y: number, z: number, g: number) {
    const M = this.moments, r = () => Math.random() - 0.5;
    switch (name) {
      case 'steam': // a white column rolls up and out
        // over foes it is three small puffs that are soon gone
        for (let i = 0, pk = crowd.thin(x, z), n = Math.round(7 - 4 * pk), s = 1 - 0.4 * pk; i < n; i++) M.add(MARK.PUFF, x + r() * 3.6, g + 0.5 + i * 0.55, z + r() * 3.6, (3.4 + i * 0.35) * s, (3.4 + i * 0.35) * s, (1.2 + i * 0.08) * (1 - 0.4 * pk), { dx: 0.78, dy: 0.86, dz: 0.95, grow: 1.8, delay: i * 0.05 });
        return;
      case 'flashfire': // a green rim runs out with fire on its heels
        M.add(MARK.FLARE, x, g, z, 11, 0, 0.6); M.add(MARK.FLARE, x, g + 0.02, z, 6, 0, 0.45, { delay: 0.08 });
        return;
      case 'shatter': // white cracks across the floor; the shards themselves come from the statue
        M.add(MARK.PUFF, x, g + 1, z, 4, 3.2, 0.7, { dx: 0.6, dy: 0.8, dz: 0.95, k: 0.8, grow: 2.5 });
        return;
      case 'livewire': // the current earths itself
        M.add(MARK.WIRE, x, g, z, 9, 0, 0.55);
        return;
      case 'grounding': // spikes drive in from all sides
        M.add(MARK.SLAM, x, g, z, 7.5, 0, 0.6); M.add(MARK.CHEVRON, x, (y + g) / 2 + 1, z, 2.6, Math.max(3, y - g + 1), 0.5);
    }
  }

  /** dt on the wall clock: at triple speed there is no less to read */
  update(dt: number) {
    this.clock += dt; this.age += dt;
    this.mesh.visible = this.age < this.life;
    const H = typeof innerHeight === 'number' ? innerHeight : 720;
    this.uSize.value = (FOV * letterPx(H, this.isNew)) / LETTER / H;
    this.uAge.value = Math.min(1, this.age / this.life);
  }
}
