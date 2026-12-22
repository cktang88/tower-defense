// Immediate-mode camera-facing sprites, refilled every frame (begin/add/end): impact flashes, projectile heads,
// flame tongues, lensing halos, familiar wisps. One additive draw call. Glow model adapted from
// spell-vfx-pack/src/fx/glows.js (MIT, (c) 2026 Techartist).
import * as THREE from 'three/webgpu';
import {
  Fn, If, attribute, uniform, vec2, vec3, vec4, float, uv, exp, max, mix, smoothstep, cameraPosition, normalize,
  cross, sin, cos, length, abs, pow, atan, renderGroup, floor, min } from 'three/tsl';
import { fnoise, noise } from './noise';
import { Cover, seen } from './view';
import { flameColour, flameHeat, flipOn } from './flame';
import { landHeight } from './land';
import { ss, capHDR, addGain, rim, hem, pane, PAD } from './tslutil';

export const SPR = { GLOW: 0, STAR: 1, FLAME: 2, LENS: 3, ORB: 4, SPIRIT: 5, CLOUD: 6, RING: 7 } as const;

export class SpritePool {
  readonly mesh: THREE.Mesh;
  readonly capacity: number;
  private A: Float32Array; private B: Float32Array; private Cc: Float32Array;
  private attrs: THREE.InstancedBufferAttribute[];
  private geo: THREE.InstancedBufferGeometry;
  private n = 0;
  readonly uTime = uniform(0).setGroup(renderGroup);

  constructor(capacity: number) {
    this.capacity = capacity;
    this.A = new Float32Array(capacity * 4); this.B = new Float32Array(capacity * 4); this.Cc = new Float32Array(capacity * 4);
    const plane = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setIndex(plane.index); geo.setAttribute('position', plane.attributes.position); geo.setAttribute('uv', plane.attributes.uv);
    geo.instanceCount = 0;
    const mk = (name: string, arr: Float32Array) => {
      const a = new THREE.InstancedBufferAttribute(arr, 4); geo.setAttribute(name, a); return a;
    };
    this.attrs = [mk('sA', this.A), mk('sB', this.B), mk('sC', this.Cc)];
    this.geo = geo;
    const sA = attribute('sA', 'vec4'), sB = attribute('sB', 'vec4'), sC = attribute('sC', 'vec4');
    const mat = new THREE.NodeMaterial();
    mat.transparent = true; mat.depthWrite = false; mat.blending = THREE.AdditiveBlending; mat.side = THREE.DoubleSide; mat.forceSinglePass = true;
    const centre = sA.xyz;
    const toCam = normalize(cameraPosition.sub(centre));
    const right = normalize(cross(vec3(0, 1, 0), toCam));
    const upS = cross(toCam, right);
    const isFlame = sC.x.equal(SPR.FLAME);
    const up = isFlame.select(vec3(0, 1, 0), upS);
    // the thin ring runs close to its border: a little more room for it
    const c0 = uv().sub(0.5).mul(sC.x.greaterThan(6.5).select(float(PAD), float(1)));
    // flames are anchored at their base and taller than wide
    const yOff = isFlame.select(c0.y.add(0.5), c0.y);
    const rot = sC.y.mul(isFlame.select(float(0), float(1)));
    const ca = cos(rot), sa = sin(rot);
    const rx = c0.x.mul(ca).sub(yOff.mul(sa)), ry = c0.x.mul(sa).add(yOff.mul(ca));
    // a glow that reaches below the ground would end in a straight line: it comes nearer until it is clear of it, and shrinks by as much, so it looks the same
    const low = centre.y.sub(sA.w.mul(0.5).mul(sC.z).mul(upS.y)), sunk = isFlame.select(float(0), max(landHeight(centre.x, centre.z).add(0.05).sub(low), 0));
    const near = min(sunk.div(max(toCam.y, 0.2)), sA.w).add(0.3), size = sA.w.mul(float(1).sub(near.sub(0.3).div(max(length(cameraPosition.sub(centre)), 1))));
    mat.positionNode = centre.add(toCam.mul(near)).add(right.mul(rx.mul(size))).add(up.mul(ry.mul(size).mul(sC.z)));
    const t = this.uTime;
    mat.fragmentNode = Fn(() => {
      const c = uv().sub(0.5).toVar();
      const full = length(c).mul(2), r = full.mul(sC.x.greaterThan(6.5).select(float(PAD), float(1))).toVar();
      const out = vec3(0).toVar();
      const shape = floor(sC.x.add(0.5)).toVar(); // passed on per pixel it is 2.9999 in some rows, and equal(3) would stripe the piece
      const col = sB.xyz.toVar();
      const seed = sC.w.toVar();
      const whiteCore = mix(col, vec3(1), 0.25).toVar();
      If(shape.lessThan(0.5), () => {
        const core = exp(r.mul(r).mul(-24));
        const halo = exp(r.mul(-4.5)).mul(0.55);
        out.assign(col.mul(halo).add(whiteCore.mul(core.mul(2.2))));
      });
      If(shape.greaterThanEqual(0.5).and(shape.lessThan(1.5)), () => {
        // star flare: n rays (param) + hot core
        const a = atan(c.y, c.x).add(seed.mul(6.28));
        const rays = pow(abs(cos(a.mul(sC.y).mul(0.5))), 28).mul(max(float(1).sub(r), 0)).mul(2.2);
        const core = exp(r.mul(r).mul(-30)).mul(2.4);
        const halo = exp(r.mul(-5)).mul(0.5);
        out.assign(col.mul(halo.add(rays)).add(whiteCore.mul(core)));
      });
      const burn = flameHeat(c.x, c.y.add(0.5), seed, t).toVar();
      If(shape.equal(SPR.FLAME).and(flipOn.greaterThan(0.5)), () => { out.assign(flameColour(burn).rgb.mul(0.8)); });
      If(shape.equal(SPR.FLAME).and(flipOn.lessThan(0.5)), () => {
        // flame tongue: scrolling fbm eroding a teardrop, white-yellow root -> body -> dark-red tips
        const y = c.y.add(0.5);
        const n = fnoise(vec3(c.x.mul(3.0), y.mul(2.2).sub(t.mul(2.8)), seed.mul(9)), 3, 2.0, 0.5);
        // teardrop silhouette: round belly near the base, licking tongue toward the top
        const width = mix(float(0.46), float(0.02), pow(y, 0.65)).mul(ss(0.0, 0.18, y).mul(0.4).add(0.6));
        const dx = abs(c.x.add(n.mul(0.22).mul(y)));
        const body = ss(width, width.mul(0.15), dx).mul(ss(1.0, 0.45, y.add(n.mul(0.3)))).mul(ss(0.0, 0.1, y));
        const heat = body.mul(float(1).sub(y.mul(0.9)));
        const deep = vec3(col.x.mul(0.9), col.y.mul(0.25), col.z.mul(0.1));
        const fc = mix(mix(deep, col, ss(0.15, 0.5, heat)), whiteCore, ss(0.7, 1.0, heat).mul(0.7));
        out.assign(fc.mul(body).mul(1.4));
      });
      If(shape.greaterThanEqual(2.5).and(shape.lessThan(3.5)), () => {
        // lensing halo: thin incandescent photon ring + softer warped outer glow + Einstein arcs
        const a = atan(c.y, c.x);
        const n = noise(vec3(cos(a).mul(2.5), sin(a).mul(2.5), t.mul(1.5).add(seed.mul(10))));
        const ring = exp(abs(r.sub(0.5).add(n.mul(0.02))).mul(-60)).mul(2.6);
        const outer = exp(abs(r.sub(0.62).add(n.mul(0.06))).mul(-14)).mul(0.8);
        const arcs = pow(abs(sin(a.add(t.mul(0.8)).add(n))), 6).mul(exp(abs(r.sub(0.75)).mul(-18))).mul(0.9);
        const swirl = sin(a.mul(3).sub(r.mul(14)).add(t.mul(4))).mul(0.5).add(0.5).mul(exp(abs(r.sub(0.7)).mul(-8))).mul(0.35);
        const inner = ss(0.47, 0.5, r);
        out.assign(col.mul(outer.add(arcs).add(swirl)).add(whiteCore.mul(ring)).mul(inner));
      });
      If(shape.greaterThanEqual(3.5).and(shape.lessThan(4.5)), () => {
        // orb head: turbulent plasma disc with a white-hot centre
        const n = fnoise(vec3(c.x.mul(4), c.y.mul(4), t.mul(3).add(seed.mul(7))), 3, 2.0, 0.5);
        const d = r.add(n.mul(0.25));
        const core = ss(0.55, 0.0, d);
        const halo = exp(r.mul(-3.5)).mul(0.45);
        out.assign(mix(col, whiteCore, core).mul(core.mul(2.2)).add(col.mul(halo)));
      });
      If(shape.greaterThanEqual(4.5).and(shape.lessThan(5.5)), () => {
        // spirit: two orbiting motes + glowing heart with flickering corona
        const a = atan(c.y, c.x);
        const cor = noise(vec3(cos(a).mul(2), sin(a).mul(2), t.mul(4).add(seed.mul(5))));
        const heart = exp(r.mul(r).mul(-28)).mul(2.2);
        const corona = exp(abs(r.sub(0.35).add(cor.mul(0.12))).mul(-14)).mul(0.9);
        const p1 = vec2(cos(t.mul(6).add(seed.mul(9))), sin(t.mul(6).add(seed.mul(9)))).mul(0.32);
        const m1 = exp(length(c.mul(2).sub(p1)).mul(-26)).mul(1.8);
        out.assign(whiteCore.mul(heart.add(m1)).add(col.mul(corona.add(exp(r.mul(-4)).mul(0.4)))));
      });
      If(shape.greaterThanEqual(5.5).and(shape.lessThan(6.5)), () => {
        // additive cloud puff
        const n = fnoise(vec3(c.x.mul(2.5), c.y.mul(2.5), t.mul(0.4).add(seed.mul(13))), 3, 2.0, 0.5);
        const dens = ss(1.0, 0.1, r.add(n.mul(0.6)));
        out.assign(col.mul(dens).mul(float(0.6).add(n.mul(0.6))));
      });
      If(shape.greaterThanEqual(6.5), () => {
        // thin ring (vertical shock / halo)
        const band = exp(abs(r.sub(0.85)).mul(-30)).mul(1.5).add(exp(abs(r.sub(0.85)).mul(-8)).mul(0.3));
        out.assign(col.mul(band));
      });
      // nothing reaches the border of the quad: round for glows, along the sides for flames, late for the drawn rings
      const round = shape.equal(SPR.LENS).or(shape.greaterThan(6.5)).select(hem(full), rim(full));
      const corner = shape.equal(SPR.FLAME).select(pane(c), round);
      return vec4(capHDR(out.mul(sB.w).mul(corner), 2.2).mul(addGain), 1);
    })();
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 40;
  }

  /** soft per-frame cap (FxRenderer sets it from the additive budget) */
  cap = Infinity;

  private cover = new Cover(0.5);
  begin(time: number) { this.n = 0; this.cover.begin(); this.uTime.value = time; }

  /** size: full width (m). aspect: height/width. param: rotation (rad) or ray count for STAR. */
  add(x: number, y: number, z: number, size: number, r: number, g: number, b: number, intensity: number,
    shape: number, param = 0, aspect = 1, seed = 0) {
    if (this.n >= this.capacity || this.n >= this.cap || intensity <= 0.01 || size <= 0) return;
    const share = seen(x, y, z, size * 0.5);
    if (!share || !this.cover.take(share, seed)) return;
    const i = this.n * 4;
    this.A[i] = x; this.A[i + 1] = y; this.A[i + 2] = z; this.A[i + 3] = size;
    this.B[i] = r; this.B[i + 1] = g; this.B[i + 2] = b; this.B[i + 3] = intensity;
    this.Cc[i] = shape; this.Cc[i + 1] = param; this.Cc[i + 2] = aspect; this.Cc[i + 3] = seed;
    this.n++;
  }

  end() {
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0;
    if (this.n === 0) return;
    if (this.n) for (const a of this.attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; }
  }

  get count() { return this.n; }

  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
