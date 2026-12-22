// Thick bubbles: they swell, stretch, tremble and burst with a crown of slime, and the drops fly. Real little balls, so they stand in the
// ground, in front of and behind the monsters, and have an edge without any flat piece round them. One draw call; the whole life of a
// bubble is worked out from the clock in the vertex shader, and each one comes back a little to the side, in another size.
// Used by poisoned ground (fields.ts, elements/groundfx.ts) and by poisoned monsters (horde/statusfx.ts).
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { crowdSun } from '../horde/crowdlight';
import { InstPool } from '../horde/pool';
import { ss, capHDR } from './tslutil';

type N = any;
const { Fn, attribute, cameraPosition, clamp, cos, dot, float, floor, fract, mix, normalize, positionGeometry, pow, reflect, select, sin, step, varying, varyingProperty, vec3, vec4 } = TSL as N;

/** GROUND: boils where it is. RISE: floats up and pops in the air. SKIN: swells out of a body, away from it */
export const BOIL = { GROUND: 0, RISE: 1, SKIN: 2 } as const;
/** share of its life at which a bubble bursts */
export const POP = 0.7;

/** a ball, a crown of five points and five drops: part 0, 1, 2. small: no crown and three drops, for bubbles on a body */
export function boilGeometry(small = false): THREE.BufferGeometry {
  const pos: number[] = [], part: number[] = [], idx: number[] = [], ball = small ? new THREE.SphereGeometry(1, 8, 5) : new THREE.SphereGeometry(1, 11, 7);
  for (let i = 0; i < ball.attributes.position.count; i++) { pos.push(ball.attributes.position.getX(i), ball.attributes.position.getY(i), ball.attributes.position.getZ(i)); part.push(0, 0, 0, 0); }
  idx.push(...(ball.index!.array as unknown as number[]));
  let n = pos.length / 3; const P = 10; // the crown: a low wall whose upper row rises in five rounded points
  if (!small) for (let i = 0; i < P * 2; i++) for (const up of [0, 1]) { const a = (i / (P * 2)) * Math.PI * 2, tip = 0.3 + 0.7 * Math.cos((i / 4) * Math.PI) ** 4; pos.push(Math.cos(a), up, Math.sin(a)); part.push(1, 0, up, tip * (0.7 + 0.3 * Math.sin(i * 5.1))); }
  if (!small) for (let i = 0; i < P * 2; i++) { const a = n + i * 2, b = n + ((i + 1) % (P * 2)) * 2; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  n = pos.length / 3;
  const O = small ? new THREE.SphereGeometry(1, 4, 3) : new THREE.SphereGeometry(1, 5, 4), op = O.attributes.position, oi = O.index!.array;
  for (let k = 0; k < (small ? 3 : 5); k++) { for (let i = 0; i < op.count; i++) { pos.push(op.getX(i), op.getY(i), op.getZ(i)); part.push(2, k * 1.2566 + (k % 3) * 0.35, 0, ((k * 0.618 + 0.21) % 1)); } for (let i = 0; i < oi.length; i++) idx.push(n + k * op.count + oi[i]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('part', new THREE.Float32BufferAttribute(part, 4)); g.setIndex(idx);
  return g;
}

/** iA: place, radius. iB: seed, bursts a second, BOIL, how high a RISE goes. iC: the way out of the body (SKIN), how strong */
export function boilMaterial(time: N): THREE.NodeMaterial {
  const A: N = attribute('iA', 'vec4'), B: N = attribute('iB', 'vec4'), C: N = attribute('iC', 'vec4'), G: N = attribute('part', 'vec4'), t: N = time, L: N = positionGeometry;
  const m = new THREE.NodeMaterial();
  m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide; m.forceSinglePass = true;
  m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  const vN: N = varyingProperty('vec3', 'vBoilN'), at: N = varyingProperty('vec3', 'vBoilP'), info: N = varyingProperty('vec4', 'vBoilI');
  m.positionNode = Fn(() => {
    const run = t.mul(B.y).add(B.x.mul(7.31)).toVar(), ph = fract(run).toVar(), id = floor(run);
    const h = fract(sin(id.mul(12.9898).add(B.x.mul(78.233))).mul(43758.5)).toVar(), h2 = fract(h.mul(57.31)).toVar(), h3 = fract(h.mul(91.7)).toVar();
    const rising = step(0.5, B.z).mul(step(B.z, 1.5)).toVar(), skin = step(1.5, B.z).toVar(), s = A.w.mul(h.mul(0.7).add(0.65)).toVar();
    const grow = pow(ss(0, POP, ph), 0.75).toVar(), pop = ss(POP - 0.03, POP + 0.05, ph).toVar(), q = clamp(ph.sub(POP).div(1 - POP), 0, 1).toVar();
    const up = mix(vec3(0, 1, 0), C.xyz, skin).toVar(), base = A.xyz.add(vec3(h2.sub(0.5), 0, h3.sub(0.5)).mul(float(1).sub(skin)).mul(1.1)).toVar();
    // floats: slowly at first, swaying
    const float_ = vec3(sin(run.mul(9).add(B.x.mul(20))).mul(0.3), ph.mul(B.w), sin(run.mul(7).add(B.x.mul(31))).mul(0.3)).mul(rising);
    // ---- the ball: it grows out of the slime, gets taller, trembles, and is gone in a blink
    const shake = sin(t.mul(34).add(B.x.mul(50))).mul(0.05).mul(ss(0.5, POP, ph)), whole = step(ph, POP + 0.05);
    const wob = sin(L.y.mul(4).add(t.mul(5)).add(B.x.mul(40))).mul(0.06), r = s.mul(grow).mul(pop.mul(0.3).add(1)).mul(whole).toVar();
    const tall = mix(mix(float(0.72), float(1.28), grow.mul(grow)), float(1), rising).add(shake);
    const ball = L.mul(vec3(wob.add(1).sub(shake), tall, wob.add(1).sub(shake))).mul(r).add(up.mul(r).mul(mix(0.3, 0, rising)));
    // ---- the crown: what the skin leaves when it tears
    const crown0 = r_(s, q), high = G.z.mul(G.w).mul(s).mul(sin(clamp(q.mul(1.5), 0, 1).mul(Math.PI))).mul(0.85);
    const crown = vec3(L.x.mul(crown0.add(high.mul(0.3))), high, L.z.mul(crown0.add(high.mul(0.3)))).mul(step(0.001, q).mul(step(q, 0.66)).mul(float(1).sub(rising)).mul(float(1).sub(skin)));
    // ---- the drops, thrown up and out
    const sec = q.mul(1 - POP).div(B.y), a = G.y.add(h.mul(6.283)), v = s.mul(3).add(0.8).mul(G.w.mul(0.8).add(0.6));
    const side = vec3(cos(a), 0, sin(a)), fly = side.mul(v.mul(0.75)).add(up.mul(v.mul(1.7))).mul(sec).sub(vec3(0, sec.mul(sec).mul(6), 0)).toVar();
    const size = s.mul(0.17).add(0.035).mul(step(0.001, q)).mul(ss(1, 0.7, q)).mul(step(-0.1, fly.y.add(skin.mul(2))));
    const drop = fly.add(L.mul(size));
    const isBall = G.x.lessThan(0.5), isCrown = G.x.lessThan(1.5);
    const local = select(isBall, ball, select(isCrown, crown, drop)).toVar();
    const n = select(isBall, normalize(L.div(vec3(1, tall.max(0.3), 1))), select(isCrown, normalize(vec3(L.x, 0.35, L.z)), L)).toVar();
    const p = base.add(float_).add(local).toVar();
    vN.assign(n); at.assign(p); info.assign(vec4(G.x, pop, C.w.mul(select(isCrown.and(G.x.greaterThan(0.5)), G.z.mul(0.55).add(0.4).mul(ss(0.66, 0.35, q)), 1)), L.y));
    return p;
  })();
  m.fragmentNode = Fn(() => {
    const V: N = normalize(cameraPosition.sub(at)).toVar(), n0: N = normalize(vN), n: N = n0.mul(dot(n0, V).lessThan(0).select(-1, 1)).toVar();
    const sun: N = crowdSun.dir, nv = clamp(dot(n, V), 0, 1).toVar(), ball = step(info.x, 0.5);
    const day = clamp(dot(n, sun).mul(0.6).add(0.4), 0, 1), light = crowdSun.sun.mul(day).add(mix(crowdSun.earth, crowdSun.sky, n.y.mul(0.5).add(0.5))).div(Math.PI);
    // a clear skin: one looks through its middle, its rim catches the light, and light from the pool gathers in its foot
    const rim = pow(float(1).sub(nv), 2.6).toVar(), foot = ss(0.1, -0.75, info.w), crown = ball.oneMinus();
    const col = mix(vec3(0.05, 0.14, 0.004), vec3(0.62, 0.95, 0.05), rim.mul(0.9).add(crown.mul(0.6)).min(1)).mul(light).toVar();
    col.addAssign(vec3(0.5, 0.95, 0.04).mul(rim.mul(0.55).add(foot.mul(0.32)).mul(ball).add(crown.mul(0.14))));
    const shine = pow(clamp(dot(reflect(V.negate(), n), sun), 0, 1), 50).mul(2.2).add(pow(clamp(dot(reflect(V.negate(), n), normalize(vec3(0.5, 0.75, 0.6))), 0, 1), 110).mul(0.4)).mul(ball.mul(0.8).add(0.2));
    const a = mix(float(0.95), mix(float(0.24), float(0.95), rim.mul(1.3).add(foot.mul(0.35)).min(1)).mul(info.y.oneMinus()), ball).mul(info.z.min(1)).toVar();
    return vec4(capHDR(col.mul(a).add(vec3(0.92, 1, 0.8).mul(shine).mul(info.y.oneMinus())), 2), a.max(shine.mul(0.5).min(1)));
  })();
  void varying;
  return m;
  function r_(s: N, q: N): N { return s.mul(q.mul(1.25).add(0.8)); }
}

export class BoilPool {
  readonly pool: InstPool;
  constructor(time: N, name: string, private cap: number, small = false) {
    this.pool = new InstPool(boilGeometry(small), ['iA', 'iB', 'iC'], boilMaterial(time), 64);
    this.pool.mesh.name = name; this.pool.mesh.renderOrder = 13; this.pool.mesh.visible = false;
  }
  begin(): void { this.pool.count = 0; }
  add(kind: number, x: number, y: number, z: number, r: number, seed: number, rate: number, k = 1, dx = 0, dy = 1, dz = 0, high = 3): void {
    const p = this.pool, n = p.count; if (n >= this.cap || !p.ensure(n)) return; p.count++;
    const D = p.data, o = n * 12;
    D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = r; D[o + 4] = seed; D[o + 5] = rate; D[o + 6] = kind; D[o + 7] = high; D[o + 8] = dx; D[o + 9] = dy; D[o + 10] = dz; D[o + 11] = k;
  }
  end(): void { this.pool.commit(); }
  dispose(): void { this.pool.mesh.geometry.dispose(); (this.pool.mesh.material as THREE.Material).dispose(); }
}
