// Shared instanced overlays drawn around enemies: ward bubbles (shield),
// dirt mounds (buried burrowers), crisp billboard health bars and ground contact blobs.
import * as THREE from 'three/webgpu';
import {
  attribute, positionGeometry, normalGeometry, normalLocal, Fn, vec2, vec3, vec4, float, sin, mix, smoothstep, clamp, max, length, uv,
  pow, dot, normalize, saturate, atan, normalView, positionView, mx_noise_float, floor, cameraViewMatrix, cameraProjectionMatrix, cameraPosition, round, step, abs, fract, positionWorld, If,
} from 'three/tsl';
import { ModelBuilder, box, ellip, lathe, shard, xf } from './geo';
import { hordeTime, rotY } from './material';
import { PAD } from '../fx/tslutil';
import { landUnder } from '../fx/land';
import { LEAN, LEAN_ROW } from './lean';

type N = any;
const P = Math.PI;

function instXform(scaleXZ: N, scaleY: N): N {
  const iPos = attribute('iPos', 'vec4') as N;
  return Fn(() => {
    const p = (positionGeometry as N).mul(vec3(scaleXZ, scaleY, scaleXZ));
    normalLocal.assign(rotY(normalGeometry, iPos.w));
    return rotY(p, iPos.w).add(iPos.xyz);
  })();
}

// ---------------------------------------------------------------- shield bubble
export function shieldGeometry(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 3);
  return g;
}
export function shieldMaterial(): THREE.MeshBasicNodeMaterial {
  const iSz = attribute('iSz', 'vec4') as N;
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true });
  m.positionNode = instXform(iSz.x, iSz.y);
  const V = normalize((positionView as N).negate());
  const fres = pow(float(1).sub(abs(dot(normalView, V))), 2.5);
  const T = hordeTime as N;
  const hex = mx_noise_float((positionGeometry as N).mul(5).add(vec3(0, T.mul(0.8), 0)));
  const bands = smoothstep(0.85, 1.0, fract((positionGeometry as N).y.mul(6).sub(T.mul(0.7))));
  // rim-only ward (no milky interior that would wash out the unit inside, esp. on snow)
  const a = fres.mul(float(0.7).add(smoothstep(0.35, 0.6, hex).mul(0.3))).add(bands.mul(fres).mul(0.25)).mul(iSz.w);
  m.colorNode = vec4(vec3(0.55, 0.38, 1.0).mul(a.mul(1.6)), 1);
  return m;
}

// ---------------------------------------------------------------- burrow mound
export function moundGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  b.add(lathe([[1.0, 0], [0.85, 0.12], [0.55, 0.3], [0.25, 0.4], [0, 0.42]], 12), { c: 0x4a3a2a, r: 0.95 }, { grad: 0.4, jit: 0.15 });
  b.add(lathe([[1.25, 0.0], [1.0, 0.07], [0.8, 0.0]], 14), { c: 0x3a2c1e, r: 1 }, { jit: 0.2 });
  let s = 11;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 14; i++) {
    const a = r() * P * 2, d = 0.3 + r() * 0.95, sz = 0.07 + r() * 0.12;
    b.add(xf(box(sz * 1.3, sz, sz, sz * 0.25), [Math.sin(a) * d, 0.42 * (1 - d * d * 0.7) + sz * 0.2, Math.cos(a) * d], [r() * 3, r() * 3, r() * 3]), { c: r() > 0.5 ? 0x6b5d4c : 0x544838, r: 0.9 });
  }
  for (let i = 0; i < 3; i++) b.add(xf(shard(0.05, 0.3, 4), [Math.sin(i * 2.1) * 0.3, 0.3, Math.cos(i * 2.1) * 0.3 + 0.2], [0.5, i * 2.1, 0]), { c: 0x3e3024, r: 0.45, m: 0.2 }); // carapace spikes poking out
  return b.build();
}
export function moundMaterial(): THREE.MeshStandardNodeMaterial {
  const iPos = attribute('iPos', 'vec4') as N;
  const iSz = attribute('iSz', 'vec4') as N;
  const T = hordeTime as N;
  const m = new THREE.MeshStandardNodeMaterial();
  m.positionNode = Fn(() => {
    const p0 = positionGeometry as N;
    const heave = sin(T.mul(9).add(iSz.z).add(p0.x.mul(3)).add(p0.z.mul(2))).mul(0.06).mul(smoothstep(0.0, 0.4, p0.y));
    const p = vec3(p0.x, p0.y.mul(float(1).add(heave)), p0.z).mul(vec3(iSz.x, iSz.x.mul(1.5), iSz.x));
    normalLocal.assign(rotY(normalGeometry, iPos.w));
    return rotY(p, iPos.w).add(iPos.xyz);
  })();
  m.colorNode = vec4(attribute('color', 'vec3'), 1);
  m.roughnessNode = attribute('mat', 'vec3').x;
  return m;
}

// ---------------------------------------------------------------- health bars (billboards)
/** iPos = x, top y, z, fill 0..1 ; iSz = world width, kind (0 normal, 1 elite, 2 boss, 3 friend) and cover (barKind in bars.ts), chip fill, ward */
export function hpBarMaterial(): THREE.MeshBasicNodeMaterial {
  const iPos = attribute('iPos', 'vec4') as N;
  const iSz = attribute('iSz', 'vec4') as N;
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false });
  const mv = cameraViewMatrix.mul(vec4(iPos.xyz, 1)) as N;
  const depth = mv.z.negate();
  const w = max(iSz.x, depth.mul(0.03));
  const h = max(w.mul(0.12), depth.mul(0.0055)).mul(step(0.001, iSz.w).mul(0.8).add(1)); // two layers need room
  const off = (positionGeometry as N).xy.mul(vec2(w, h));
  m.vertexNode = cameraProjectionMatrix.mul(vec4(mv.xy.add(off), mv.z, 1));
  const u = uv() as N;
  // border in pixels-ish: fraction of height
  const bx = h.mul(0.16).div(w), by = float(0.16);
  const inner = step(bx, u.x).mul(step(u.x, float(1).sub(bx))).mul(step(by, u.y)).mul(step(u.y, float(1).sub(by)));
  const ix = clamp(u.x.sub(bx).div(float(1).sub(bx.mul(2))), 0, 1);
  const fill = step(ix, iPos.w);
  const chip = step(ix, iSz.z).mul(float(1).sub(fill));
  // read back a hair high: the same number at all four corners may still arrive a hair low
  const kind = floor(iSz.y.add(0.01)) as N, cover = clamp(float(1).sub(iSz.y.sub(kind).div(0.98)), 0, 1);
  const red = mix(vec3(0.75, 0.08, 0.06), vec3(0.95, 0.22, 0.08), smoothstep(0.3, 1.0, u.y));
  const friend = step(2.5, kind);
  const frame = mix(vec3(0.05, 0.04, 0.04), mix(vec3(0.85, 0.62, 0.18), vec3(1.0, 0.3, 0.15), step(1.5, kind)), step(0.5, kind).sub(friend));
  const bg = vec3(0.12, 0.03, 0.03);
  const life = mix(mix(bg, vec3(0.95, 0.85, 0.7), chip), mix(red, vec3(0.2, 0.68, 0.16), friend), fill);
  // a ward lies over the health as a layer of its own: the upper half, pale blue, with a dark line between the two
  const has = step(0.001, iSz.w), over = step(0.5, u.y).mul(has), seam = step(0.44, u.y).mul(step(u.y, 0.5)).mul(has);
  const warded = mix(vec3(0.05, 0.09, 0.14), mix(vec3(0.3, 0.66, 1.0), vec3(0.8, 0.95, 1.0), smoothstep(0.5, 1.0, u.y)), step(ix, iSz.w));
  const c = mix(frame, mix(mix(life, warded, over), vec3(0.03, 0.03, 0.05), seam), inner);
  m.colorNode = vec4(c as N, cover.mul(0.95));
  return m;
}

// ---------------------------------------------------------------- contact blob shadows
export function blobMaterial(): THREE.MeshBasicNodeMaterial {
  /**
   * iPos = x, y, z, slope of the land (packLean) ; iSz = plane size, shadow alpha, ring kind, shadow radius fraction.
   * Ring kinds: 0 none, 1 gold champion, 2 red warlord, 3 violet shaman ward (thin, faint), 4 molten orange,
   * 5 frozen-soul cyan, 6 vampiric crimson, 7 hasted pale-green (rotating dashes = speed streaks).
   */
  const iPos = attribute('iPos', 'vec4') as N;
  const iSz = attribute('iSz', 'vec4') as N;
  const T = hordeTime as N;
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  // the rings run at the full radius: a little more room around them, so they never touch the border of the quad
  const wide = iSz.x.mul(PAD);
  // it leans with the land (lean.ts), and is drawn a hand's breadth nearer than it is, so small bumps do not cut it
  const px = (positionGeometry as N).x.mul(wide), pz = (positionGeometry as N).y.mul(wide), row = round(iPos.w.div(LEAN_ROW)) as N;
  const at = vec3(px, px.mul(row).add(pz.mul(iPos.w.sub(row.mul(LEAN_ROW)))).div(LEAN).add(0.05), pz).add(iPos.xyz) as N;
  m.positionNode = at.add(normalize((cameraPosition as N).sub(at)).mul(0.12));
  m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2;
  const q = (uv() as N).mul(2).sub(1).mul(PAD);
  const d = length(q);
  const br = iSz.w;
  const shadow = float(1).sub(smoothstep(br.mul(0.2), br, d)).mul(iSz.y);
  const kind = iSz.z;
  const is = (k: number): N => float(1).sub(step(0.5, abs(kind.sub(k))));
  const ward = is(3), haste = is(7);
  const pulse = mix(sin(T.mul(3.0).add(iPos.x)).mul(0.25).add(0.75), float(1), ward);
  const rd = d.sub(0.86).div(mix(float(0.045), float(0.012), ward)); // ward aura ring is a thin line
  // hasted: 8 dashes sweeping round the ring
  const ang = atan(q.y, q.x);
  const dash = mix(float(1), smoothstep(0.35, 0.6, fract(ang.mul(8 / (Math.PI * 2)).sub(T.mul(2.2)))), haste);
  const ringA = step(0.5, kind).mul(float(1).sub(ward.mul(0.85))).mul(float(1).div(rd.mul(rd).mul(rd.mul(rd)).add(1))).mul(float(1).sub(smoothstep(0.93, 1.0, d))).mul(pulse).mul(dash);
  let ringC: N = vec3(2.2, 1.5, 0.35).mul(is(1));
  ringC = ringC.add(vec3(2.6, 0.25, 0.12).mul(is(2))).add(vec3(0.32, 0.2, 0.5).mul(ward));
  ringC = ringC.add(vec3(2.8, 0.9, 0.1).mul(is(4))).add(vec3(0.35, 1.6, 2.4).mul(is(5)));
  ringC = ringC.add(vec3(2.0, 0.05, 0.12).mul(is(6))).add(vec3(1.2, 2.2, 0.8).mul(haste));
  const hd = d.sub(0.86).div(0.11);
  const halo = step(0.5, kind).mul(float(1).sub(ward)).mul(float(1).div(hd.mul(hd).add(1))).mul(float(1).sub(smoothstep(0.9, 1.0, d))).mul(0.5); // dark backing: ring reads on snow too
  m.colorNode = Fn(() => {
    const on = float(1).toVar(); If(kind.greaterThan(0.5), () => { on.assign(landUnder(positionWorld)); }); // a ring lies on the ground: none of it on the wall of a gorge
    const r = ringA.mul(on).toVar(), a = max(max(shadow, halo.mul(on)), r).toVar();
    return vec4(mix(vec3(0.02, 0.015, 0.02), ringC, saturate(r.div(a.add(1e-4)))) as N, a);
  })();
  return m;
}

/**
 * Footfall dust: a flat, soft, noisy ring of dust that expands and fades (heavy units' steps).
 * iPos = x, y, z ; iSz = final diameter, strength, age 0..1, seed.
 */
export function dustMaterial(): THREE.MeshBasicNodeMaterial {
  const iPos = attribute('iPos', 'vec4') as N;
  const iSz = attribute('iSz', 'vec4') as N;
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const age = iSz.z;
  const grow = float(0.35).add(float(1).sub(float(1).sub(age).mul(float(1).sub(age))).mul(0.65));
  m.positionNode = vec3((positionGeometry as N).x.mul(iSz.x).mul(grow), float(0.08).add(age.mul(0.25)), (positionGeometry as N).y.mul(iSz.x).mul(grow)).add(iPos.xyz);
  const q = (uv() as N).mul(2).sub(1);
  const d = length(q);
  const ang = atan(q.y, q.x);
  // lumpy ring: puffs bunch up around the foot rather than a perfect circle
  const lump = sin(ang.mul(5).add(iSz.w.mul(40))).mul(0.5).add(0.5).mul(sin(ang.mul(3).sub(iSz.w.mul(17))).mul(0.5).add(0.5));
  const ring = float(1).sub(smoothstep(0.5, 0.94, d)).mul(smoothstep(0.1, 0.5, d)).mul(lump.mul(0.6).add(0.4));
  const a = ring.mul(iSz.y).mul(float(1).sub(age)).mul(float(1).sub(age)).mul(0.55);
  m.colorNode = vec4(vec3(0.42, 0.36, 0.28) as N, a);
  return m;
}
