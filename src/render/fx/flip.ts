// Simulated fire and smoke, played back: tools/fxbake runs a gas simulation offline and records it from the game's camera into
// flipbooks. One sprite carries what used to be thirty overlapping ones. Two pictures of one layout hold, per pixel: how much
// light the smoke would catch from the right, above and the front (a.rgb) and from the left, below and behind (b.rgb), how much
// it covers (a.a) and how hot it is (b.a). So the act's own sun lights the smoke, and the heat is coloured here, per element.
// A third, small picture says how everything moves until the next frame, which makes 36 frames look like 120.
import { hypot } from './hypot';
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { jobs, PRI } from '../../perf/scheduler';
import { fetchBytes } from '../../load/net';
import { crowdSun } from '../horde/crowdlight';
import { addGain, capHDR, pane } from './tslutil';
import { flipPics, flipOn, HEAT, MOVE } from './flame';
import { landHeight, land } from './land';
import { seen } from './view';
import { murk } from './murk';
import { noiseTex } from '../environment/tsl';
import { FLIPS, type FlipName } from './flips';

type N = any;
const { Fn, abs, exp, attribute, cameraPosition, clamp, cross, dot, float, floor, fract, length, max, min, mix, mod, normalize, pow, uniformArray, renderGroup, step, sin, cos, uniform, uv, varying, vec2, vec3, vec4 } = TSL as N;
const NAMES = Object.keys(FLIPS) as FlipName[], STRIDE = 4, CAPACITY = 192;
const ART = `${(import.meta as any).env?.BASE_URL ?? '/'}assets/textures/fx/`;

export class FlipPool {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private arrays: Float32Array[]; private attrs: THREE.InstancedBufferAttribute[];
  private cursor = 0; private high = 0; private now = 0; private dirty = false;
  private uTime = uniform(0).setGroup(renderGroup);
  /** the pictures are in; until then the caller draws its effect the old way */
  ready = false;
  /** one cloud of a kind per place; tools that draw many on one spot switch it off */
  tidy = true;

  /** `tears`: false on Low, which plays the pictures as they were recorded */
  constructor(private tears = true) {
    const plane = new THREE.PlaneGeometry(1, 1, 1, 2), geo = this.geo;
    geo.setIndex(plane.index); geo.setAttribute('position', plane.attributes.position); geo.setAttribute('uv', plane.attributes.uv); geo.instanceCount = 0;
    // fP: place, birth. fS: size, life, turn, lift off the ground. fC: colour of the smoke, how thick. fG: colour of the glow, how strong. fF: corner of the family in the picture, cell, mirrored. fT: columns, frames, power, line of the ground
    this.arrays = ['fP', 'fS', 'fC', 'fG', 'fF', 'fT'].map(() => new Float32Array(CAPACITY * STRIDE));
    this.attrs = ['fP', 'fS', 'fC', 'fG', 'fF', 'fT'].map((n, i) => { const a = new THREE.InstancedBufferAttribute(this.arrays[i], 4); geo.setAttribute(n, a); return a; });
    for (let i = 0; i < CAPACITY; i++) { this.arrays[0][i * 4 + 3] = -1e6; this.arrays[1][i * 4 + 1] = 1; }
    this.mesh = new THREE.Mesh(geo, this.material());
    this.mesh.name = 'fx-flipbooks'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 24; this.mesh.visible = false;
  }

  private material(): THREE.NodeMaterial {
    const fits = uniformArray(NAMES.flatMap((n) => FLIPS[n].fit.map((f) => new THREE.Vector4(f[0], f[1], f[2], 0))), 'vec4');
    const mat = new THREE.NodeMaterial();
    mat.transparent = true; mat.depthWrite = false; mat.side = THREE.DoubleSide; mat.forceSinglePass = true;
    mat.blending = THREE.CustomBlending; mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.OneMinusSrcAlphaFactor;
    mat.blendSrcAlpha = THREE.OneFactor; mat.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    const P = attribute('fP', 'vec4'), S = attribute('fS', 'vec4'), C = attribute('fC', 'vec4'), G = attribute('fG', 'vec4'), F = attribute('fF', 'vec4'), T = attribute('fT', 'vec4');
    const age = this.uTime.sub(P.w), k = clamp(age.div(S.y), 0, 1), alive = step(0, age).mul(step(age, S.y));
    const toCam = normalize(cameraPosition.sub(P.xyz)), right = normalize(cross(vec3(0, 1, 0), toCam)), up = cross(toCam, right);
    // three rows of corners; the middle one lies on the line of the ground (the fraction of T.w: its height in the picture); the lowest and the
    // highest, and the sides, lie where the picture is filled at this age: empty corners would cost as much as full ones
    // (no select() here: three would work out shared values inside one of its branches, and leave them empty in the other)
    const row = uv().y, soil = fract(T.w), fit = fits.element(floor(T.w).mul(8).add(min(floor(mix(mix(k, k.oneMinus(), step(T.y, 0)).pow(float(1).div(max(T.z, 0.01))), fract(age.div(max(T.z.negate(), 0.01))), step(T.z, 0)).mul(8)), 7)).toInt());
    const v = step(0.75, row).mul(fit.z).add(step(0.25, row).mul(step(row, 0.75)).mul(soil)).add(step(row, 0.25).mul(min(fit.y, soil))), cx = uv().x.sub(0.5).mul(2).mul(fit.x), cy = v.sub(soil);
    const ca = cos(S.z), sa = sin(S.z), qx = cx.mul(ca).sub(cy.mul(sa)), qy = cx.mul(sa).add(cy.mul(ca));
    const flat = P.xyz.add(right.mul(qx.mul(S.x))).add(up.mul(qy.mul(S.x)));
    // The picture keeps its place on screen but leans into the scene: what is below the middle lies on the ground, what is above
    // stands upright. So a foe on the near side stands in front of the fire instead of vanishing in it, and no hill cuts through.
    const ray = flat.sub(cameraPosition), out = vec3(toCam.x, 0, toCam.z), way = max(dot(out, out), 0.02), lift = S.w;
    const stand = dot(P.xyz.sub(cameraPosition), out).div(min(dot(ray, out), way.mul(-0.5)));
    const ground = P.y.add(lift).sub(cameraPosition.y).div(min(ray.y, -0.5));
    const lean: N = clamp(mix(ground, stand, step(0.25, row)), 0.75, 1.06), put: N = cameraPosition.add(ray.mul(lean));
    // a slope that rises towards the camera: come nearer until the piece is clear of it
    const over = clamp(landHeight(put.x, put.z).add(lift.mul(0.5)).sub(put.y), 0, S.x.mul(0.25)), near = lean.sub(over.mul(1.2).div(max(length(ray), 1)));
    mat.positionNode = mix(vec3(0, -9999, 0), cameraPosition.add(ray.mul(near)), alive);

    const quad = varying(vec3(uv(), 1).mul(near));
    const flatV = (n: N): N => varying(n);
    // T.z: how the pictures are spaced in time; negative: a fire that burns on, one round takes that many seconds
    // T.y: how many; negative: played backwards, so that what flew apart is drawn together
    const count = abs(T.y), run = mix(k, k.oneMinus(), step(T.y, 0));
    const on = step(T.z, 0), round = fract(age.div(max(T.z.negate(), 0.01))).mul(count), once = clamp(pow(run, float(1).div(max(T.z, 0.01))).mul(count).sub(0.5), 0, count.sub(1));
    const at = mix(once, round, on), f0 = min(floor(at), count.sub(1)), f1 = mix(min(f0.add(1), count.sub(1)), mod(f0.add(1), count), on);
    const burn = mix(1, clamp(min(age, S.y.sub(age)).mul(4), 0, 1), on);
    const cell = (f: N): N => { const r = floor(f.add(0.5).div(T.x)); return vec2(f.sub(r.mul(T.x)), r); };
    const cells = flatV(vec4(cell(f0), cell(f1))), frame = flatV(vec4(F.xy, F.z, at.sub(f0)));
    // times `near` and divided by it again per pixel: leaning the piece must not bend the picture on it
    const c = flatV(vec3(cx.mul(F.w).add(0.5), float(1).sub(v), 1).mul(near));
    // the sun as the picture sees it; a mirrored picture swaps left and right
    const sun: N = crowdSun.dir, d0 = vec3(dot(sun, right), dot(sun, up), dot(sun, toCam)), d = vec3(d0.x.mul(ca).add(d0.y.mul(sa)).mul(F.w), d0.y.mul(ca).sub(d0.x.mul(sa)), d0.z);
    const pos = flatV(pow(max(d, 0), vec3(2))), neg = flatV(pow(max(d.negate(), 0), vec3(2)));
    const smoke = flatV(vec4(C.xyz, C.w.mul(burn).mul(mix(murk.left(k), 1, on)))), glow = flatV(vec4(G.xyz, G.w.mul(burn).mul(mix(exp(age.max(0).mul(-7)).mul(1.6).add(1), 1, on)))); // a blast begins white-hot
    // The simulation is coarse: played by itself it is a heap of round lumps with a hard outline. Two reads of turbulence that climb with the
    // gas tear them: they shift where the picture is read, fray the rim, and tell where the skin has cooled to smoke already.
    // fN: where to read it, and how far the blast has burned out (-1: a fire that burns on, which stays as it was recorded)
    const fN = varying(vec4(vec2(cx.mul(F.w), v.sub(age.mul(0.16))).mul(S.x.mul(0.085).clamp(0.6, 1.7)).add(fract(P.xz.mul(0.37))).mul(near), near, mix(k, -1, on)));
    const [A, B, M] = flipPics;
    mat.fragmentNode = Fn(() => {
      const bursts: N = step(-0.5, fN.w).toVar();
      const at_: N = fN.xy.div(fN.z), still = !this.tears, wild: N = still ? float(0) : TSL.texture(noiseTex(), at_).x.sub(0.5).mul(bursts).toVar(), torn: N = still ? float(0) : wild.mul(0.6).add(TSL.texture(noiseTex(), at_.yx.mul(2.7)).x.sub(0.5).mul(bursts.mul(0.7))).toVar();
      const q = (still ? c.xy.div(c.z) : c.xy.div(c.z).add(vec2(torn, wild).mul(0.08))).toVar(), cs = frame.z, half = float(MOVE_TEXEL).div(cs), in_ = clamp(q, half, half.oneMinus()), t = frame.w.toVar();
      const spot = (r: N, w: N): N => frame.xy.add(r.add(clamp(w, 0.004, 0.996)).mul(cs));
      const m0 = M.sample(spot(cells.xy, in_)).xy.sub(128 / 255).mul(2), m1 = M.sample(spot(cells.zw, in_)).xy.sub(128 / 255).mul(2);
      const u0 = spot(cells.xy, q.sub(m0.mul(t).mul(MOVE))).toVar(), u1 = spot(cells.zw, q.add(m1.mul(t.oneMinus()).mul(MOVE))).toVar();
      const a0 = A.sample(u0).toVar(), a1 = A.sample(u1).toVar(), b0 = B.sample(u0).toVar(), b1 = B.sample(u1).toVar();
      const w0 = a0.w.mul(t.oneMinus()), w1 = a1.w.mul(t), cover = w0.add(w1).toVar(), s = float(1).div(max(cover, 0.001));
      const lp = a0.xyz.mul(w0).add(a1.xyz.mul(w1)).mul(s).toVar(), ln = b0.xyz.mul(w0).add(b1.xyz.mul(w1)).mul(s).toVar();
      const wide: N = still ? float(1) : A.sample(mix(u0, u1, TSL.step(0.5, t))).bias(4).w.toVar(); // how deep inside the cloud this is: the same picture, coarse
      if (!still) cover.assign(cover.mul(mix(1, TSL.smoothstep(0.12, 0.8, wide.add(torn.mul(1.1))), bursts))); // soft and frayed instead of cut out
      // the outside cools first: what is thin or lies in the lee of the turbulence is dark skin, more of it the older the blast
      const skin: N = still ? float(1) : mix(1, TSL.smoothstep(0, 0.45, wide.sub(0.5).add(torn.mul(1.7)).sub(fN.w.sub(0.06).mul(1.3))).mul(0.88).add(0.12), bursts);
      const h0 = mix(b0.w, b1.w, t), heat = h0.mul(h0).mul(HEAT).mul(glow.w).mul(skin).toVar(), edge = pane(quad.xy.div(quad.z).sub(0.5));
      const lit = crowdSun.sun.mul(dot(lp, pos).add(dot(ln, neg))), air = mix(crowdSun.earth, crowdSun.sky, clamp(lp.y.mul(1.15), 0, 1)).mul(dot(lp.add(ln), vec3(0.166)).mul(0.75).add(0.25));
      const body = smoke.xyz.mul(lit.mul(1.25).add(air)).mul(1 / Math.PI);
      // from a deep glow in the folds over the element's own colour to a pale heart
      const h2 = heat.mul(heat), heart = pow(glow.xyz, vec3(0.56)), fire = mix(glow.xyz.mul(glow.xyz.add(0.12)), glow.xyz, clamp(heat.mul(2), 0, 1)).mul(heat).mul(1.5).add(heart.mul(h2.mul(1.9)));
      const crust: N = skin.oneMinus().mul(clamp(h0.mul(2.5), 0, 1)).mul(clamp(glow.w, 0, 1)).mul(clamp(smoke.w.mul(1.7), 0, 1)).toVar(); // smoke that lies on fire hides it, and is dark
      const o = min(cover.mul(max(max(smoke.w, clamp(heat.mul(2.2), 0, 0.95)), crust.mul(0.92))), 1).mul(edge); // where it burns it is solid, however thin its smoke
      return vec4(body.mul(o).mul(crust.mul(-0.88).add(1)).add(capHDR(fire.mul(edge), 4).mul(max(addGain, 0.8))), o);
    })();
    return mat;
  }

  /** fetched and unpacked behind the game, and never during a fight; `small`: a quarter of the memory */
  load(small: boolean, upload?: (t: THREE.Texture) => void): void {
    if (typeof createImageBitmap !== 'function') return;
    jobs.add('effects: fire and smoke', (async () => {
      const got = await Promise.all(['a', 'b', 'm'].map(async (n, i) => {
        const blob = new Blob([await fetchBytes(`${ART}flip-${n}.avif`)], { type: 'image/avif' });
        const o: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
        if (small && i < 2) { o.resizeWidth = o.resizeHeight = 1024; o.resizeQuality = 'medium'; }
        return createImageBitmap(blob, o);
      }));
      const tex = got.map((b) => { const t = new THREE.Texture(b as unknown as HTMLImageElement); t.flipY = false; return t; });
      for (const t of tex) await jobs.add('effects: to the card', () => { this.dress(t); upload?.(t); }, { priority: PRI.normal, when: 'calm', lane: 'gpu' }).done;
      this.use(tex);
    }), { priority: PRI.normal, lane: 'art' });
  }
  private dress(t: THREE.Texture): void {
    t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.name = 'fx-flipbook'; t.needsUpdate = true;
  }
  /** the three pictures, ready to draw (tools hand them in directly) */
  use(tex: THREE.Texture[]): void { tex.forEach((t, i) => { if (!t.version) this.dress(t); flipPics[i].value = t; }); this.ready = true; flipOn.value = 1; }

  begin(time: number): void {
    const dt = Math.max(0, time - this.now); this.now = time; this.uTime.value = time;
    const [P, S, C, , , T] = this.arrays;
    for (let o = 0, n = this.high * STRIDE; o < n; o += STRIDE) { // what the clouds cover (murk.ts); a fire that burns on is none
      const k = (time - P[o + 3]) / S[o + 1]; if (k >= 1 || k < 0 || T[o + 2] < 0) continue;
      const f = FLIPS[NAMES[Math.floor(T[o + 3])]], size = S[o] / f.view; murk.put(P[o], P[o + 1] + f.look * size * 0.6, P[o + 2], S[o] * (0.3 + 0.06 * k), Math.min(1, C[o + 3]) * 0.75, k);
    }
    murk.settle(Math.min(0.1, dt));
  }
  /** One cloud of a kind and colour per place: the slot of the one that stands there already (a new one takes its place), -2 while that is too young to go, -1 if there is none */
  private twin(name: FlipName, x: number, y: number, z: number, size: number, c: readonly number[]): number {
    const [P, S, C, , , T] = this.arrays, kind = NAMES.indexOf(name), young = name === 'blast' ? 0.2 : 0.4;
    for (let i = 0; i < this.high; i++) {
      const o = i * STRIDE; if (Math.floor(T[o + 3]) !== kind || this.free(i)) continue;
      const other = S[o] / FLIPS[name].view, near = 0.6 * Math.min(size, other); if ((P[o] - x) ** 2 + (P[o + 1] - y) ** 2 + (P[o + 2] - z) ** 2 > near * near || Math.abs(C[o] - c[0]) + Math.abs(C[o + 1] - c[1]) + Math.abs(C[o + 2] - c[2]) > 0.12) continue;
      return (this.now - P[o + 3]) / S[o + 1] < young && size < other * 1.25 ? -2 : i;
    }
    return -1;
  }

  /**
   * One flipbook. `size`: metres one unit of the simulation is worth (a blast's radius). `smoke` and `thick`: colour of the smoke and how much
   * it covers; `glow` and `hot`: colour of the fire and how bright. A fire that burns on (`fire`) is told by `life` for how many seconds. A negative `speed` plays it backwards.
   */
  add(name: FlipName, x: number, y: number, z: number, size: number, smoke: readonly number[], thick: number, glow: readonly number[], hot: number, speed = 1, delay = 0, turn = 0, life = 0): boolean {
    const f = FLIPS[name], w = f.view * size;
    const share = seen(x, y + f.look * size, z, w * 0.5); if (!share) return false;
    const old = f.loop || !this.tidy ? -1 : this.twin(name, x, y, z, size, smoke); if (old === -2) return true;
    if (!f.loop && thick > 0.05 && !murk.room(share * 0.33 * Math.min(1, thick), name === 'blast' ? 1.1 : 0.95)) return true; // the picture has its fill of clouds: light, clods and bodies tell the rest
    let i = old < 0 ? this.cursor : old;
    if (old >= 0) { /* that place */ } else if (i > 0 && this.free(0)) i = 0; else if (!this.free(i)) for (let n = 0; n < CAPACITY && !this.free(i); n++) i = (i + 1) % CAPACITY;
    if (old < 0) this.cursor = (i + 1) % CAPACITY; if (i >= this.high) this.high = i + 1;
    const o = i * 4, [P, S, C, G, F, T] = this.arrays;
    P[o] = x; P[o + 1] = y; P[o + 2] = z; P[o + 3] = this.now + delay;
    S[o] = w; S[o + 1] = f.loop ? life : f.life / Math.abs(speed); S[o + 2] = turn; S[o + 3] = land.map ? Math.min(1.2, 0.12 * size + 0.15) : 0.15;
    C[o] = smoke[0]; C[o + 1] = smoke[1]; C[o + 2] = smoke[2]; C[o + 3] = thick;
    G[o] = glow[0]; G[o + 1] = glow[1]; G[o + 2] = glow[2]; G[o + 3] = hot;
    F[o] = f.x; F[o + 1] = f.y; F[o + 2] = f.cell; F[o + 3] = Math.random() < 0.5 ? -1 : 1;
    T[o] = f.cols; T[o + 1] = speed < 0 ? -f.frames : f.frames; T[o + 2] = f.loop ? -f.life / speed : f.power; T[o + 3] = NAMES.indexOf(name) + f.ground;
    this.dirty = true;
    return true;
  }
  /** many blasts on one spot become fewer, larger ones: true when a piece of this kind, just begun nearby, has grown instead */
  swell(name: FlipName, x: number, z: number, near: number): boolean {
    const [P, S, , , , T] = this.arrays;
    for (let i = 0; i < this.high; i++) { const o = i * 4;
      if (Math.floor(T[o + 3]) !== NAMES.indexOf(name) || this.now - P[o + 3] > 0.25 || this.free(i) || hypot(P[o] - x, P[o + 2] - z) > S[o] * near) continue;
      if (S[o] < FLIPS[name].view * 6.5) { S[o] *= 1.12; this.dirty = true; } return true;
    }
    return false;
  }
  /** places in use */
  get count(): number { return this.high; }
  private free(i: number): boolean { return this.arrays[0][i * 4 + 3] + this.arrays[1][i * 4 + 1] < this.now; }

  end(): void {
    while (this.high > 0 && this.free(this.high - 1)) this.high--;
    this.geo.instanceCount = this.high; this.mesh.visible = this.high > 0;
    if (this.dirty) for (const a of this.attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, this.high) * STRIDE); a.needsUpdate = true; }
    this.dirty = false;
  }
  dispose(): void { this.geo.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}

/** half a pixel of the picture of movement */
const MOVE_TEXEL = 0.5 / 512;
