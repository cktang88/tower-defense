// Ground decals, immediate mode (begin/add/end every frame): shockwave rings, meteor warning circles, rune
// stamps, floor vortex (additive pass) and scorch / blood /
// void / rime stains (alpha pass). Burning, frozen, venomous ground is in patches.ts. Patterns are pure math in TSL; per-instance branches keep the cost to the
// one pattern a decal uses. Ring/fissure ideas adapted from VFXPlayground2Gen2ThreeJS GroundDecals + Horizon
// floor vortex (MIT, (c) 2026 mohamedachrefelouafi) and spell-vfx-pack rings.js (MIT, (c) 2026 Techartist).
import * as THREE from 'three/webgpu';
import {
  Fn, If, attribute, uniform, vec2, vec3, vec4, float, uv, exp, max, min, mix, smoothstep, sin, cos, length, abs,
  pow, atan, fract, floor, log, positionLocal, varying, normalize, cameraPosition, renderGroup } from 'three/tsl';
import { fnoise, noise } from './noise';
import { Cover, far, seen } from './view';
import { ss, capHDR, addGain, hem, PAD } from './tslutil';
import { drape, follows, landFlat, levelNode } from './land';

export const DGLOW = { SHOCK: 0, WARN: 1, RUNE: 2, GLOW: 3, VORTEX: 4, SPARKLE: 5, CRATER: 6 } as const;
export const DDARK = { SCORCH: 0, SPLAT: 1, VOID: 2, RIME: 3, CRACK: 4 } as const;

export class DecalPool {
  readonly mesh: THREE.Mesh;
  readonly capacity: number;
  private A: Float32Array; private B: Float32Array; private Cc: Float32Array; private lie: Float32Array;
  private attrs: THREE.InstancedBufferAttribute[];
  private geo: THREE.InstancedBufferGeometry;
  private n = 0; private fine: THREE.BufferAttribute; private coarse: THREE.BufferAttribute;
  readonly uTime = uniform(0).setGroup(renderGroup);

  constructor(capacity: number, kind: 'glow' | 'dark') {
    this.capacity = capacity;
    this.cover = new Cover(kind === 'glow' ? 0.45 : 0.35);
    this.A = new Float32Array(capacity * 4); this.B = new Float32Array(capacity * 4); this.Cc = new Float32Array(capacity * 4); this.lie = new Float32Array(capacity * 2);
    const plane = new THREE.PlaneGeometry(2, 2, 9, 9); // enough corners to lie on the land (land.ts)
    plane.rotateX(-Math.PI / 2);
    const geo = new THREE.InstancedBufferGeometry();
    // from far off half the corners will do: the same ones, every other line left out
    const line = [0, 2, 4, 5, 7, 9], few: number[] = []; for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) { const a = line[j] * 10 + line[i], b = line[j + 1] * 10 + line[i], c = line[j + 1] * 10 + line[i + 1], d = line[j] * 10 + line[i + 1]; few.push(a, b, d, b, c, d); }
    this.fine = plane.index!; this.coarse = new THREE.Uint16BufferAttribute(few, 1);
    geo.setIndex(this.fine); geo.setAttribute('position', plane.attributes.position); geo.setAttribute('uv', plane.attributes.uv);
    geo.instanceCount = 0;
    const mk = (name: string, arr: Float32Array, size = 4) => {
      const a = new THREE.InstancedBufferAttribute(arr, size); geo.setAttribute(name, a); return a;
    };
    this.attrs = [mk('dA', this.A), mk('dB', this.B), mk('dC', this.Cc), mk('dT', this.lie, 2)];
    this.geo = geo;
    const dA = attribute('dA', 'vec4'), dB = attribute('dB', 'vec4'), dC = attribute('dC', 'vec4'), dT = attribute('dT', 'vec2');
    const mat = new THREE.NodeMaterial();
    mat.transparent = true; mat.depthWrite = false; mat.side = THREE.DoubleSide; mat.forceSinglePass = true;
    mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -4;
    mat.blending = kind === 'glow' ? THREE.AdditiveBlending : THREE.NormalBlending;
    // shock rings, warnings and rune circles have their rim at the full radius: they get a little more room around it
    const room = kind === 'glow' ? dC.x.lessThan(2.5).select(float(PAD), float(1)) : float(1), size = dA.w.mul(room);
    const px = positionLocal.x.mul(size), pz = positionLocal.z.mul(size), wx = dA.x.add(px), wz = dA.z.add(pz), lie = drape(dT, wx, wz).toVar(), at = vec3(wx, dA.y.add(lie), wz);
    // it ends where the ground turns into a bank; in the air and on a bridge nothing stops it
    const holds = varying(dT.x.greaterThan(0).select(landFlat(wx, wz).mul(levelNode(lie, length(vec2(px, pz)))), float(1)));
    // brief rings and warnings are drawn a metre nearer than they are, on the same spot of the screen: small bumps do not cut them
    const near = kind === 'glow' ? dC.x.lessThan(1.5).select(float(1), float(0.5)) : float(0.35);
    mat.positionNode = at.add(normalize(cameraPosition.sub(at)).mul(near));
    const t = this.uTime;
    mat.fragmentNode = Fn(() => {
      const col = dB.xyz.toVar();
      const white = mix(col, vec3(1), 0.7).toVar();
      const c0 = uv().sub(0.5).mul(2).mul(room); // -1..1
      const rot = dC.z;
      const c = vec2(c0.x.mul(cos(rot)).sub(c0.y.mul(sin(rot))), c0.x.mul(sin(rot)).add(c0.y.mul(cos(rot)))).toVar();
      const r = length(c).toVar();
      const edge = hem(r.div(room)).mul(holds).toVar(); // nothing reaches the border of the quad
      const a = atan(c.y, c.x).toVar();
      const p = dC.y.toVar();
      const seed = dC.w.toVar();
      const out = vec4(0, 0, 0, 0).toVar();
      const k = dC.x.toVar();
      if (kind === 'glow') {
        If(k.lessThan(0.5), () => {
          // shockwave: torn bright band racing outward, faint dust fill behind it
          const e = float(1).sub(pow(float(1).sub(p), 3));
          const R = e.mul(0.94);
          const torn = noise(vec3(cos(a).mul(3), sin(a).mul(3), seed.mul(7).add(p.mul(2)))).mul(0.5).add(0.6);
          const w = mix(float(0.025), float(0.09), p);
          const band = exp(pow(r.sub(R).div(w), 2).negate()).mul(torn);
          const fill = ss(R, R.mul(0.3), r).mul(ss(0.0, R, r)).mul(0.12);
          const fade = pow(float(1).sub(p), 1.6);
          out.assign(vec4(mix(col, white, 0.45).mul(band.mul(1.8)).add(col.mul(fill)).mul(fade), 1));
        });
        If(k.greaterThanEqual(0.5).and(k.lessThan(1.5)), () => {
          // meteor warning: pulsing rim, filling disc, rotating rune ticks, crosshair
          const pulse = sin(t.mul(mix(float(6), float(22), p))).mul(0.5).add(0.5);
          const rim = exp(abs(r.sub(0.95)).mul(-70)).mul(1.6).add(exp(abs(r.sub(0.95)).mul(-12)).mul(0.25));
          const fillR = p.mul(0.95);
          const fillEdge = exp(abs(r.sub(fillR)).mul(-45)).mul(1.2).mul(ss(0.0, 0.05, p));
          const fill = ss(fillR, fillR.sub(0.05), r).mul(0.18).mul(float(0.6).add(pulse.mul(0.4)));
          const ang = a.add(t.mul(0.8));
          const ticks = ss(0.82, 0.97, abs(sin(ang.mul(12)))).mul(ss(0.78, 0.8, r)).mul(ss(0.88, 0.86, r));
          const cross = max(exp(abs(c.x).mul(-90)), exp(abs(c.y).mul(-90))).mul(ss(0.75, 0.2, r)).mul(ss(0.08, 0.15, r)).mul(0.6);
          const inner = exp(abs(r.sub(0.2)).mul(-60)).mul(0.7);
          const amp = mix(float(0.55), float(1.4), p).mul(float(0.7).add(pulse.mul(0.5)));
          out.assign(vec4(col.mul(rim.add(fill).add(ticks.mul(0.8)).add(cross).add(inner)).add(white.mul(fillEdge)).mul(amp).mul(ss(1.0, 0.98, r)), 1));
        });
        If(k.greaterThanEqual(1.5).and(k.lessThan(2.5)), () => {
          // rune circle: double ring, glyph band, hexagram, ticks
          const ring1 = exp(abs(r.sub(0.92)).mul(-80)).add(exp(abs(r.sub(0.8)).mul(-90)));
          const glyph = noise(vec3(floor(a.mul(24).div(6.283)).add(seed.mul(31)), floor(r.mul(30)), seed));
          const band = ss(0.81, 0.83, r).mul(ss(0.91, 0.89, r)).mul(ss(0.1, 0.4, glyph)).mul(abs(sin(a.mul(24).div(2))).mul(0.8));
          // hexagram: lines of two triangles, distance in polar via max of 3 rotated half-planes
          const tri1 = max(max(c.y.mul(-1), c.x.mul(0.866).add(c.y.mul(0.5))), c.x.mul(-0.866).add(c.y.mul(0.5)));
          const tri2 = max(max(c.y, c.x.mul(0.866).sub(c.y.mul(0.5))), c.x.mul(-0.866).sub(c.y.mul(0.5)));
          const hex = exp(abs(tri1.sub(0.39)).mul(-90)).add(exp(abs(tri2.sub(0.39)).mul(-90))).mul(ss(0.8, 0.75, r));
          const core = exp(abs(r.sub(0.25)).mul(-60)).mul(0.8);
          const glow = exp(r.mul(-2.5)).mul(0.15);
          // a white-hot rim, letters that light up one after the other, and a figure that stays in the shade of both
          const lap = pow(sin(a.add(t.mul(5)).add(seed.mul(9))).mul(0.5).add(0.5), 3), s = band.mul(lap.mul(1.8).add(0.5)).add(hex.mul(lap.mul(0.5).add(0.35))).add(core).add(glow.mul(ss(0.2, 0.7, r)));
          out.assign(vec4(mix(col, white, 0.75).mul(ring1).mul(lap.mul(0.8).add(0.8)).add(col.mul(s)).mul(ss(1.0, 0.97, r)), 1));
        });
        If(k.greaterThanEqual(2.5).and(k.lessThan(3.5)), () => {
          const n = noise(vec3(c.mul(3), t.mul(0.5).add(seed.mul(9))));
          const w = float(1).sub(r.mul(r)).max(0); // a pool of light has no rim
          const g = exp(r.mul(r).mul(-1.6)).mul(w.mul(w)).mul(float(0.8).add(n.mul(0.4)));
          out.assign(vec4(col.mul(g), 1));
        });
        If(k.greaterThanEqual(3.5).and(k.lessThan(4.5)), () => {
          // singularity floor vortex: log-spiral arms dragged inward
          const lr = log(r.add(0.02));
          const arms = pow(sin(a.mul(3).add(lr.mul(5)).add(t.mul(5))).mul(0.5).add(0.5), 5);
          const n = noise(vec3(a.mul(16 / (Math.PI * 2)), lr.mul(3).add(t.mul(2)), seed));
          const mask = ss(1.0, 0.35, r).mul(ss(0.08, 0.3, r));
          const lip = exp(abs(r.sub(0.3)).mul(-25)).mul(0.6);
          out.assign(vec4(col.mul(arms.mul(0.7).add(n.mul(0.25)).add(lip)).mul(mask), 1));
        });
        If(k.greaterThanEqual(5.5), () => {
          // the lip of a crater glows: a torn ring of embers that breaks up as it cools; its middle stays dark, or whoever stands there would be lit from below
          const n = noise(vec3(c.mul(5), seed.mul(9))), cool = float(1).sub(p);
          const lip = exp(pow(r.sub(0.72).add(n.mul(0.1)).div(0.1), 2).negate());
          const coal = ss(p.mul(0.9).sub(0.35), p.mul(0.9).add(0.25), n.mul(0.5).add(0.5).add(sin(t.mul(3).add(n.mul(20))).mul(0.08)));
          const gap = ss(-0.05, 0.4, noise(vec3(c.mul(3.3), seed.mul(5).add(4)))); // pieces of a rim, not a drawn ring
          out.assign(vec4(col.mul(lip.mul(coal).mul(gap).mul(cool.mul(0.7).add(0.3)).mul(ss(1.0, 0.9, p))), 1));
        });
        If(k.greaterThanEqual(4.5).and(k.lessThan(5.5)), () => {
          // gold sparkle pool
          const cellP = c.mul(9);
          const id = floor(cellP);
          const h = fract(sin(id.x.mul(127.1).add(id.y.mul(311.7)).add(seed)).mul(43758.5));
          const tw = pow(max(sin(t.mul(4).add(h.mul(40))), 0), 18);
          const dot = ss(0.12, 0.0, length(fract(cellP).sub(0.5)));
          const w = float(1).sub(r.mul(r)).max(0), g = exp(r.mul(r).mul(-1.4)).mul(w.mul(w)).mul(0.3);
          out.assign(vec4(col.mul(g).add(white.mul(dot.mul(tw).mul(2.5)).mul(ss(1.0, 0.8, r))), 1));
        });
        // persistent ground patterns stay under the bloom threshold; only brief impacts (shock, meteor warning) may bloom
        const lim = k.lessThan(1.5).select(float(1.8), float(0.5));
        out.assign(vec4(capHDR(out.xyz.mul(dB.w), lim).mul(addGain).mul(edge), 1));
      } else {
        If(k.lessThan(0.5), () => {
          // scorch: charred, noisy edge, soot rays
          const n = fnoise(vec3(c.mul(2.5), seed.mul(7)), 3, 2.0, 0.5);
          const rays = pow(abs(sin(a.mul(7).add(seed.mul(13)).add(n))), 3).mul(0.25);
          const d = ss(1.0, 0.35, r.add(n.mul(0.35)).sub(rays.mul(r)));
          out.assign(vec4(mix(col, col.mul(0.4), ss(0.5, 0.0, r)), d.mul(0.85)));
        });
        If(k.greaterThanEqual(0.5).and(k.lessThan(1.5)), () => {
          // splat: central blob + satellite droplets
          const n = noise(vec3(c.mul(3.0), seed.mul(9)));
          const blob = ss(0.55, 0.45, r.add(n.mul(0.25)));
          const sp = c.mul(4.5);
          const id = floor(sp);
          const h = fract(sin(id.x.mul(91.3).add(id.y.mul(47.7)).add(seed.mul(13))).mul(43758.5));
          const drop = ss(h.mul(0.3).add(0.05), 0.0, length(fract(sp).sub(0.5))).mul(ss(0.65, 0.8, h)).mul(ss(1.0, 0.5, r));
          const aa = max(blob, drop);
          const sheen = ss(0.3, 0.0, length(c.sub(vec2(-0.15, 0.15)))).mul(0.25);
          out.assign(vec4(col.add(sheen), aa.mul(0.9)));
        });
        If(k.greaterThanEqual(1.5).and(k.lessThan(2.5)), () => {
          const d = ss(1.0, 0.1, r);
          out.assign(vec4(col, d.mul(d).mul(0.85)));
        });
        If(k.greaterThanEqual(3.5), () => {
          // crack: earth-slam radial fissures racing outward + a broken ring and dished crater, embers in the
          // fissures cool off over the decal's life (progress p). Normal blending only: never additive.
          const n = fnoise(vec3(c.mul(3.0), seed.mul(11)), 3, 2.0, 0.5);
          const N = float(11);
          const u = a.div(6.2832).mul(N).add(n.mul(0.35)).add(seed.mul(3.7));
          const cell = floor(u);
          const hh = fract(sin(cell.mul(78.23).add(seed.mul(31))).mul(43758.5));
          const dist = abs(fract(u).sub(0.5)).mul(r).mul(6.2832).div(N);
          const reach = ss(0.0, 0.12, p).mul(hh.mul(0.45).add(0.6));
          const w = float(0.03).mul(float(1).sub(r.mul(0.7)));
          const fis = ss(w, w.mul(0.2), dist).mul(ss(reach.add(0.02), reach.sub(0.08), r)).mul(ss(0.04, 0.12, r));
          const ringR = float(0.32).add(n.mul(0.06));
          const ring = ss(0.035, 0.008, abs(r.sub(ringR))).mul(ss(0.3, 0.6, hh.add(n)));
          const crater = ss(0.34, 0.0, r.add(n.mul(0.1))).mul(0.45);
          const crack = max(fis, ring.mul(ss(0.02, 0.1, p)));
          const core = ss(w.mul(0.9), 0.0, dist).mul(ss(reach.add(0.02), reach.sub(0.08), r));
          const heat = float(1).sub(ss(0.1, 0.6, p)).mul(core);
          const fade = float(1).sub(ss(0.65, 1.0, p));
          const colr = mix(col, vec3(0.95, 0.26, 0.04), heat.mul(0.9));
          out.assign(vec4(colr, max(crack.mul(0.95), crater).mul(fade)));
        });
        If(k.greaterThanEqual(2.5).and(k.lessThan(3.5)), () => {
          // rime: pale frost crust with crystalline edge
          const n = fnoise(vec3(c.mul(4.0), seed.mul(5)), 3, 2.0, 0.5);
          const d = ss(1.0, 0.6, r.add(n.mul(0.3)));
          const vein = pow(float(1).sub(abs(n)), 6);
          out.assign(vec4(mix(col, vec3(0.9, 0.97, 1), vein.mul(0.6)), d.mul(float(0.08).add(vein.mul(0.35)))));
        });
        out.assign(vec4(out.xyz, out.w.mul(min(dB.w, 1)).mul(edge)));
      }
      return out;
    })();
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = kind === 'glow' ? 6 : 5;
  }

  private cover: Cover;
  begin(time: number) { this.n = 0; this.cover.begin(); this.uTime.value = time; }

  add(x: number, y: number, z: number, radius: number, r: number, g: number, b: number, intensity: number,
    kind: number, progress = 0, rot = 0, seed = 0) {
    if (this.n >= this.capacity || intensity <= 0.02) return;
    const share = seen(x, y, z, radius);
    if (!share || !this.cover.take(share, seed)) return;
    const i = this.n * 4;
    this.A[i] = x; this.A[i + 1] = y; this.A[i + 2] = z; this.A[i + 3] = radius;
    this.B[i] = r; this.B[i + 1] = g; this.B[i + 2] = b; this.B[i + 3] = intensity;
    this.Cc[i] = kind; this.Cc[i + 1] = progress; this.Cc[i + 2] = rot; this.Cc[i + 3] = seed;
    follows(x, y, z, radius, this.lie, this.n * 2);
    this.n++;
  }

  end() {
    const ix = far() > 0.4 ? this.coarse : this.fine; if (this.geo.index !== ix) this.geo.setIndex(ix);
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0;
    if (this.n === 0) return;
    if (this.n) for (const a of this.attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; }
  }

  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
