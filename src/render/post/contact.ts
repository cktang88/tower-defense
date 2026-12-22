// Contact shading: the dark where things stand on the ground, worked out from the depth picture alone, at half size.
//   1. how much of the half-sphere over each point is taken by what is near it (McGuire's Scalable Ambient Obscurance: a spiral of
//      reads, each weighed by how near and how far over the surface it is). A point further off than the radius counts for
//      nothing, so thin things have no dark halo. The spiral turns in a fixed pattern of 4x4 dots
//   2. the mean of just those 4x4 dots, which takes the pattern out again, leaving out dots that lie on another surface
//   3. contactAt(): read for the finished picture from the four dots around, again only those on the same surface
// The distance travels with the result (rg), so steps 2 and 3 read one picture. Nothing depends on time: it does not shimmer.
// About 13 reads per screen dot; three's GTAO with its denoiser took some 55, most of them normals rebuilt for every read.
// (The depth-aware reading and keeping depth beside the result follow norio/three-gtvbao, MIT.)
import * as THREE from 'three/webgpu';
import { Fn, abs, clamp, cos, cross, dot, float, floor, fract, max, min, normalize, rtt, screenCoordinate, select, sin, uniform, uv, vec2, vec3, vec4, perspectiveDepthToViewZ } from 'three/tsl';

type N = any;
const TAPS = 10, TURNS = 3, RADIUS = 1.6;

export interface Contact {
  /** the shading at a place in the picture, whose distance is `dist`: 1 = open */
  at(st: N, dist: N): N;
  update(camera: THREE.PerspectiveCamera, width: number, height: number): void;
  run(on: boolean): void;
}

export function contact(readDepth: (at: N) => N, scale: number): Contact {
  const near = uniform(0.5), far = uniform(900), tan = uniform(new THREE.Vector2(1, 1)), size = uniform(new THREE.Vector2(640, 360));
  const distance = (at: N): N => (perspectiveDepthToViewZ(readDepth(at), near, far) as N).negate();
  const place = (at: N, d: N): N => vec3(at.mul(2).sub(1).mul(tan).mul(d), d);
  const target = { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, resolutionScale: scale } as N;
  const raw: N = rtt(Fn(() => {
    const st: N = uv().toVar(), dot1: N = vec2(1).div(size).toVar(), d: N = distance(st).toVar(), P: N = place(st, d).toVar();
    // the surface's direction from the nearer neighbour on each side, so edges stay sharp
    const step = (o: N): N => { const a: N = st.add(o), b: N = st.sub(o), A: N = place(a, distance(a)).sub(P).toVar(), B: N = P.sub(place(b, distance(b))).toVar(); return select(abs(A.z).lessThan(abs(B.z)), A, B); };
    const n0: N = normalize(cross(step(vec2(dot1.x, 0)), step(vec2(0, dot1.y)))), n: N = select(dot(n0, P).greaterThan(0), n0.negate(), n0).toVar();
    const c: N = floor(screenCoordinate.xy), turn: N = fract(c.x.mod(4).mul(0.25).add(c.y.mod(4).mul(0.0625)).add(c.y.mod(2).mul(0.125))).mul(6.2832);
    const reach: N = min(vec2(RADIUS).div(tan.mul(d).mul(2)), 0.08).toVar(), sum: N = float(0).toVar(), R2 = RADIUS * RADIUS;
    for (let i = 0; i < TAPS; i++) {
      const k = (i + 0.5) / TAPS, a: N = turn.add(k * TURNS * 6.2832), q: N = clamp(st.add(vec2(cos(a), sin(a)).mul(reach).mul(k)), 0, 1).toVar();
      const v: N = place(q, distance(q)).sub(P).toVar(), vv: N = dot(v, v).toVar(), f: N = max(float(R2).sub(vv), 0);
      sum.addAssign(f.mul(f).mul(f).mul(max(dot(v, n).sub(d.mul(0.0012).add(0.1)), 0)).div(vv.add(0.02)));
    }
    return vec4(max(float(1).sub(sum.mul(4 / (R2 * R2 * R2 * TAPS))), 0), min(d, 6e4), 0, 1);
  })(), null, null, target);
  const near4 = (d: N, e: N): N => max(float(1).sub(abs(d.sub(e)).div(d.mul(0.012).add(0.25))), 0); // 1: the same surface
  const even: N = rtt(Fn(() => {
    const st: N = uv().toVar(), dot1: N = vec2(1).div(size), mid: N = raw.sample(st).rg.toVar(), sum: N = vec2(mid.x, 1).mul(0.05).toVar();
    for (let y = -2; y < 2; y++) for (let x = -2; x < 2; x++) { const s: N = raw.sample(st.add(dot1.mul(vec2(x, y)))).rg.toVar(); sum.addAssign(vec2(s.x, 1).mul(near4(mid.y, s.y))); }
    return vec4(sum.x.div(sum.y), mid.y, 0, 1);
  })(), null, null, target);
  // a browser that refuses it says so by this name, and health.ts then switches just this off; three would call it RTT when it is built
  for (const r of [raw, even]) Object.defineProperty(r._quadMesh.material, 'name', { get: () => 'ContactShading', set() {} });
  return {
    at(st, dist) {
      const p: N = st.mul(size).sub(0.5), b: N = floor(p).toVar(), f: N = p.sub(b).toVar(), sum: N = vec2(0).toVar();
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const s: N = even.sample(b.add(vec2(x + 0.5, y + 0.5)).div(size)).level(0).rg.toVar();
        sum.addAssign(vec2(s.x, 1).mul((x ? f.x : f.x.oneMinus()).mul(y ? f.y : f.y.oneMinus()).mul(near4(dist, s.y)).add(1e-4)));
      }
      return sum.x.div(sum.y);
    },
    update(camera, width, height) {
      const t = Math.tan((camera.fov * Math.PI) / 360); near.value = camera.near; far.value = camera.far; tan.value.set(t * camera.aspect, t);
      size.value.set(Math.max(1, Math.floor(width * scale)), Math.max(1, Math.floor(height * scale)));
    },
    run(on) { raw.autoUpdate = even.autoUpdate = on; },
  };
}
