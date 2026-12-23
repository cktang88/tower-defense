// Every small light in the world (braziers, gates, the fortress heart, spell flashes) in one texture.
//
// A real point light costs every lit pixel on screen a full lighting calculation, whether it is near or not, and the scene
// had fourteen. Lamps are painted into a map of the board instead (1.6 m a texel, on the processor, only where they reach),
// and a lit pixel reads that map once. `Lamp` is used like a PointLight: color, intensity, distance, decay. The number of
// lamps is not baked into any shader, so they can come and go in play.
import * as THREE from 'three/webgpu';
import { texture, positionWorld, normalWorld, uniform, saturate, dot, float, abs, cameraPosition, vec3 } from 'three/tsl';
import { MAP_HALF } from '../sim/map';

type N = any;
/** how much brighter everything that shines by itself is drawn (flames, windows, furnaces): 1 in plain light, more against a low sun (post/stack.ts) */
export const shine = uniform(1);
const F32 = new Float32Array(1), U32 = new Uint32Array(F32.buffer);
/** what THREE.DataUtils.toHalfFloat gives, for numbers a half can hold; too small ones are zero */
export function toHalf(v: number): number { F32[0] = v; const u = U32[0], e = (u >>> 23) & 255; return e < 113 ? 0 : ((u >>> 16) & 0x8000) | (((u & 0x7fffffff) >>> 13) - 0x1c000); }
/** the reach of one lamp at strength 1, worked out once for as long as it hangs where it is */
interface Pool { X: number; Y: number; Z: number; R: number; decay: number; ax: number; az: number; bx: number; bz: number; v: Float32Array }
const SIZE = 128, TEXEL = (MAP_HALF * 2) / SIZE, MOST = 64;
/** metres above and below a lamp's height where its light has died away (the gorge floor under a bridge lamp stays dark) */
const REACH_Y = 16;

export class Lamp extends THREE.Object3D {
  readonly isLamp = true;
  color: THREE.Color;
  /** metres round it that stay as they are: a tower's light falls on the ground, not on the tower */ hollow = 0;
  constructor(color: THREE.ColorRepresentation = 0xffffff, public intensity = 1, public distance = 16, public decay = 2) { super(); this.color = new THREE.Color(color); }
  dispose(): void { this.removeFromParent(); }
}

/** the light object the renderer sees: the lamp map, and the soft light from behind that has no highlight of its own */
export class LampField extends THREE.Light {
  readonly isLampField = true;
  readonly map: THREE.DataTexture;
  readonly back = uniform(new THREE.Color(0)); readonly backDir = uniform(new THREE.Vector3(0, 1, 0));
  /** the lit edge a low sun behind the scene draws round things that stand up: its colour, black for none; where the sun stands (level) */
  readonly edge = uniform(new THREE.Color(0)); readonly edgeDir = uniform(new THREE.Vector3(0, 0, -1));
  /** how much stronger the lamps are than they say: more under a low sun */
  readonly gain = uniform(1);
  /** false: no shader has the lit edge at all (Low) */
  edged = true;
  /** height of the ground, to know how far below a lamp the lit surface is */
  ground: (x: number, z: number) => number = () => 0;
  private stale = false; private lamps: Lamp[] = []; private age = 1e9;
  private on: Lamp[] = []; private used = -1;
  private pools = new WeakMap<Lamp, Pool>(); private rested = 0;
  private stamp = new Float32Array(MOST * 7);
  private sum = new Float32Array(SIZE * SIZE * 4);
  /** the texels that are not zero: x0, z0, x1, z1 */
  private box = [0, 0, -1, -1];
  constructor() {
    super(0xffffff, 1);
    this.name = 'lamp-field';
    this.map = new THREE.DataTexture(new Uint16Array(SIZE * SIZE * 4), SIZE, SIZE, THREE.RGBAFormat, THREE.HalfFloatType);
    this.map.magFilter = this.map.minFilter = THREE.LinearFilter;
    this.map.wrapS = this.map.wrapT = THREE.ClampToEdgeWrapping;
    this.map.generateMipmaps = false; this.map.colorSpace = THREE.NoColorSpace; this.map.needsUpdate = true;
  }

  /** once a frame. Repaints only when a lamp moved or changed */
  update(scene: THREE.Object3D): void {
    if (++this.age > 40) { this.age = 0; this.pools = new WeakMap(); this.lamps.length = 0; scene.traverse((o) => { if ((o as Lamp).isLamp) this.lamps.push(o as Lamp); }); }
    const st = this.stamp, on = this.on;
    on.length = 0;
    for (const l of this.lamps) {
      if (l.intensity <= 0.01 || on.length >= MOST) continue;
      let o: THREE.Object3D | null = l;
      while (o && o !== scene && o.visible) o = o.parent;
      if (o === scene) on.push(l);
    }
    let same = on.length === this.used;
    this.used = on.length;
    for (let i = 0; i < on.length; i++) {
      const l = on[i], e = l.matrixWorld.elements, k = i * 7;
      for (let j = 0; j < 7; j++) {
        const v = j < 3 ? e[12 + j] : j === 3 ? l.intensity : j === 4 ? l.color.r : j === 5 ? l.color.g : l.color.b;
        if (Math.abs(st[k + j] - v) > (j === 3 ? 0.02 * (1 + v) : 0.02)) { same = false; st[k + j] = v; }
      }
    }
    this.rested++;
    if (!same) this.stale = true;
    // a flicker is as lively at every other frame, and the picture is only sent half as often
    if (this.stale && this.rested > 1) { this.stale = false; this.rested = 0; this.paint(); }
  }

  /** three's own falloff, times how squarely the light meets flat ground and upright things between them */
  private pool(l: Lamp): Pool {
    const e = l.matrixWorld.elements, X = e[12], Y = e[13], Z = e[14], R = l.distance || 30;
    let p = this.pools.get(l);
    if (p && p.X === X && p.Y === Y && p.Z === Z && p.R === R && p.decay === l.decay) return p;
    const h = Math.max(3.2, Y - this.ground(X, Z)), h2 = h * h, R4 = R * R * R * R;
    // the outermost texels stay dark: beyond the board the edge is repeated
    const ax = Math.max(1, Math.ceil((X - R + MAP_HALF) / TEXEL - 0.5)), bx = Math.min(SIZE - 2, Math.floor((X + R + MAP_HALF) / TEXEL - 0.5));
    const az = Math.max(1, Math.ceil((Z - R + MAP_HALF) / TEXEL - 0.5)), bz = Math.min(SIZE - 2, Math.floor((Z + R + MAP_HALF) / TEXEL - 0.5));
    const n = Math.max(0, bx - ax + 1) * Math.max(0, bz - az + 1);
    if (!p) this.pools.set(l, (p = { X, Y, Z, R, decay: l.decay, ax, az, bx, bz, v: new Float32Array(n) }));
    else { p.X = X; p.Y = Y; p.Z = Z; p.R = R; p.decay = l.decay; p.ax = ax; p.az = az; p.bx = bx; p.bz = bz; if (p.v.length < n) p.v = new Float32Array(n); }
    const v = p.v; let k = 0;
    if (n) for (let z = az; z <= bz; z++) for (let x = ax; x <= bx; x++) {
      const dx = (x + 0.5) * TEXEL - MAP_HALF - X, dz = (z + 0.5) * TEXEL - MAP_HALF - Z, d2 = dx * dx + dz * dz + h2, w = 1 - (d2 * d2) / R4, d = Math.sqrt(d2), r = l.hollow ? Math.min(1, Math.max(0, (Math.hypot(dx, dz) - l.hollow) / 1.6)) : 1;
      v[k++] = w <= 0 ? 0 : (l.decay === 2 ? 1 / d2 : Math.pow(d, -l.decay)) * w * w * (0.35 + (0.65 * h) / d) * r;
    }
    return p;
  }

  private paint(): void {
    const S = this.sum, D = this.map.image.data as Uint16Array, B = this.box;
    for (let z = B[1]; z <= B[3]; z++) { const a = (z * SIZE + B[0]) * 4, b = (z * SIZE + B[2] + 1) * 4; S.fill(0, a, b); D.fill(0, a, b); }
    let x0 = SIZE, z0 = SIZE, x1 = -1, z1 = -1;
    for (const l of this.on) {
      const p = this.pool(l), { ax, az, bx, bz, v, Y } = p; if (ax > bx || az > bz) continue;
      const r = l.color.r * l.intensity, g = l.color.g * l.intensity, b = l.color.b * l.intensity;
      x0 = Math.min(x0, ax); x1 = Math.max(x1, bx); z0 = Math.min(z0, az); z1 = Math.max(z1, bz);
      let i = 0;
      for (let z = az; z <= bz; z++) for (let k = (z * SIZE + ax) * 4, end = (z * SIZE + bx) * 4; k <= end; k += 4) {
        const a = v[i++]; if (a === 0) continue;
        S[k] += r * a; S[k + 1] += g * a; S[k + 2] += b * a;
        if (S[k + 3] === 0 || Y > S[k + 3]) S[k + 3] = Y;
      }
    }
    B[0] = x0; B[1] = z0; B[2] = x1; B[3] = z1;
    for (let z = z0; z <= z1; z++) for (let k = (z * SIZE + x0) * 4, end = (z * SIZE + x1 + 1) * 4; k < end; k++) if (S[k] !== 0) D[k] = toHalf(S[k]);
    this.map.needsUpdate = true;
  }
}

class LampFieldNode extends (THREE.AnalyticLightNode as N) {
  static get type() { return 'LampFieldNode'; }
  setup(builder: N): void {
    const L = (this as N).light as LampField, P: N = positionWorld, n: N = normalWorld;
    const t: N = (texture(L.map, P.xz.div(MAP_HALF * 2).add(0.5)) as N).level(0);
    const y: N = saturate(float(1).sub(abs(P.y.sub(t.a)).sub(REACH_Y / 2).div(REACH_Y / 2)));
    builder.context.irradiance.addAssign(t.rgb.mul(L.gain as N).mul(y).mul(n.y.mul(0.35).add(0.65)));
    builder.context.irradiance.addAssign((L.back as N).mul(saturate(dot(n, L.backDir as N))));
    if (!L.edged || builder.material.transparent || builder.material.isMeshBasicNodeMaterial || builder.material.userData.noEdge) return; // nor on what takes no light at all
    // not on what lies flat (ground, floors): that would be a sheen over the whole land in a level view
    const V: N = (cameraPosition as N).sub(P).normalize().toVar(), side: N = saturate(dot(n, L.edgeDir as N).mul(0.8).add(0.3)), against: N = saturate(dot(V, L.edgeDir as N).mul(-0.6).add(0.5));
    const rim: N = saturate(float(1).sub(saturate(dot(n, V)))).pow(3.5).mul(side).mul(against).mul(saturate(float(1.15).sub(n.y.mul(n.y).mul(1.3))));
    builder.context.reflectedLight.directSpecular.addAssign((L.edge as N).mul(vec3(rim)));
  }
}
/** teach a renderer the lamp field; once, before anything is drawn */
export function useLampField(renderer: THREE.WebGPURenderer): void {
  const lib = (renderer as N).library;
  if (lib && !lib.lightNodes?.has?.(LampField)) lib.addLight(LampFieldNode, LampField);
}
