// Spawn gates: a ruined gothic arch straddling each road's spawn, with a swirling TSL vortex.
import { Lamp } from '../lamps';
import * as THREE from 'three/webgpu';
import { float, vec2, vec4, uv, mix, atan, length, sin, pow } from 'three/tsl';
import type { MapData } from '../../sim/map';
import { mulberry32 } from '../../sim/rng';
import type { Layout } from './layout';
import type { BiomeStyle } from './biomes';
import { GeoBuilder, hex, mixRGB, scaleRGB } from './geo';
import { nz, col, envTime, ss, type N } from './tsl';

export interface PortalParts {
  objects: THREE.Object3D[];
  positions: THREE.Vector3[];
  lights: Lamp[];
  stoneGeo: THREE.BufferGeometry;
  dispose(): void;
}

export function buildPortals(L: Layout, map: MapData, S: BiomeStyle): PortalParts {
  const rnd = mulberry32(map.seed * 17 + 5);
  const gb = new GeoBuilder();
  const stone = hex(S.id === 'inferno' ? 0x9b735a : S.id === 'frost' ? 0x6a707c : 0x5e5a52);
  const stoneHi = hex(S.id === 'inferno' ? 0xc58e6a : S.id === 'frost' ? 0x8e94a0 : 0x7e786c);
  const rune = scaleRGB(hex(S.portalA), 3.5);
  const positions: THREE.Vector3[] = [];
  const lights: Lamp[] = [];
  // vortex discs, merged
  const vpos: number[] = [], vuv: number[] = [], vidx: number[] = [];
  const R = 3.4, CY = 4.1, HALF = 4.9;

  for (const p of map.paths.slice(0, map.rifts)) {
    // tangent at the start, gate sits a few metres inside the board
    const n = p.pts.length / 2;
    const k = Math.min(n - 1, 6);
    const dx0 = p.pts[k * 2] - p.pts[0], dz0 = p.pts[k * 2 + 1] - p.pts[1];
    const dl = Math.hypot(dx0, dz0) || 1;
    const dx = dx0 / dl, dz = dz0 / dl;
    const gx = p.spawn.x + dx * 3, gz = p.spawn.z + dz * 3;
    const gy = L.hAt(gx, gz);
    positions.push(new THREE.Vector3(gx, gy + CY, gz));
    const ux = dz, uz = -dx; // across the road
    const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(ux, 0, uz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, 0, dz));
    const M = new THREE.Matrix4();
    const place = (s: number, y: number, t = 0, rz = 0, ry = 0) => {
      M.copy(basis).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, ry, rz, 'YXZ')));
      M.setPosition(gx + ux * s + dx * t, gy + y, gz + uz * s + dz * t);
      gb.setMatrix(M);
    };
    const brokenSide = rnd() < 0.5 ? -1 : 1;
    // pillars: stacked blocks with plinths
    for (const sd of [-1, 1]) {
      const s = sd * HALF;
      gb.color = scaleRGB(stone, 0.85);
      place(s, 0.0, 0);
      gb.box(1.05, 0.6, 1.05, 0.1, 0.03, rnd);
      const top = 6.0;
      for (let y = 0.6, i = 0; y < top; y += 0.75, i++) {
        gb.color = scaleRGB(mixRGB(stone, stoneHi, rnd() * 0.6), 0.85 + rnd() * 0.3);
        place(s + (i % 2 ? 0.05 : -0.05), y + 0.37, 0, (rnd() - 0.5) * 0.02);
        gb.box(0.72, 0.35, 0.78, 0.07, 0.03, rnd);
      }
      // rune strips on the inner faces
      gb.emissive = rune;
      gb.color = hex(S.portalA);
      for (let y = 1.2; y < 5.6; y += 0.95) {
        place(s - sd * 0.73, y, 0, (rnd() - 0.5) * 0.8);
        gb.box(0.03, 0.2, 0.05, 0, 0, rnd);
      }
      gb.emissive = [0, 0, 0];
      // capital
      gb.color = stoneHi;
      place(s, 6.2, 0);
      gb.box(0.9, 0.22, 0.95, 0.07, 0.02, rnd);
      // spiked buttress on the outside
      gb.color = scaleRGB(stone, 0.75);
      place(s + sd * 1.25, 1.6, 0, sd * -0.12);
      gb.box(0.4, 1.7, 0.55, 0.08, 0.04, rnd, 0.6);
    }
    // pointed arch of voussoirs (some missing on the broken side)
    const nV = 13;
    for (let i = 0; i < nV; i++) {
      const f = (i + 0.5) / nV; // 0..1 from left to right
      const side = f < 0.5 ? -1 : 1;
      if (side === brokenSide && Math.abs(f - 0.5) < 0.22 && Math.abs(f - 0.5) > 0.05 && rnd() < 0.7) continue;
      // two arcs centred at +-(HALF*0.35) meeting at the crown
      const local = side < 0 ? f / 0.5 : (1 - f) / 0.5; // 0 at spring -> 1 at crown
      const ang = local * (Math.PI / 2) * 0.78;
      const rr = HALF * 1.35;
      const cxs = side * (HALF - rr);
      const sx = cxs + side * rr * Math.cos(ang);
      const sy = 6.3 + rr * Math.sin(ang) * 0.85;
      gb.color = scaleRGB(mixRGB(stone, stoneHi, 0.4 + rnd() * 0.4), 0.85 + rnd() * 0.25);
      place(sx, sy, 0, Math.atan2(-side * Math.cos(ang), Math.sin(ang) * 0.85));
      // wedge-shaped voussoirs that close the ring (inner face fits the spacing, outer face flares)
      gb.box(0.53, 0.62, 0.7, 0.05, 0.015, rnd, 1.2);
    }
    // keystone with a glowing sigil
    gb.color = stoneHi;
    place(0, 6.3 + HALF * 1.35 * Math.sin(Math.PI / 2 * 0.78) * 0.85 + 0.4, 0);
    gb.box(0.5, 0.7, 0.85, 0.08, 0.02, rnd, 0.7);
    gb.emissive = rune;
    place(0, 6.3 + HALF * 1.35 * Math.sin(Math.PI / 2 * 0.78) * 0.85 + 0.4, 0.88);
    gb.box(0.16, 0.16, 0.03, 0, 0, rnd);
    gb.emissive = [0, 0, 0];
    // fallen rubble
    for (let i = 0; i < 9; i++) {
      gb.color = scaleRGB(stone, 0.7 + rnd() * 0.3);
      place(brokenSide * (1 + rnd() * 5), 0.15, (rnd() - 0.5) * 5, rnd(), rnd() * 6);
      gb.box(0.3 + rnd() * 0.2, 0.2, 0.35, 0.06, 0.05, rnd);
    }

    // vortex disc: in the arch plane
    const base = vpos.length / 3;
    const SEG = 40;
    const centre = new THREE.Vector3(gx, gy + CY, gz);
    vpos.push(centre.x, centre.y, centre.z); vuv.push(0.5, 0.5);
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      const cs = Math.cos(a), sn = Math.sin(a);
      // stretch upwards into the pointed arch
      const ry = sn > 0 ? R * (1 + sn * 0.25) : R;
      vpos.push(centre.x + ux * cs * R, centre.y + sn * ry, centre.z + uz * cs * R);
      vuv.push(0.5 + cs * 0.5, 0.5 + sn * 0.5);
    }
    for (let i = 0; i < SEG; i++) vidx.push(base, base + 1 + i, base + 2 + i);

    const l = new Lamp(S.portalA, 9, 11, 2);
    l.position.copy(centre).addScaledVector(new THREE.Vector3(dx, 0, dz), 2.5);
    lights.push(l);
  }

  const stoneGeo = gb.identity().build();
  const vg = new THREE.BufferGeometry();
  vg.setAttribute('position', new THREE.Float32BufferAttribute(vpos, 3));
  vg.setAttribute('uv', new THREE.Float32BufferAttribute(vuv, 2));
  vg.setIndex(vidx);
  vg.computeVertexNormals();
  vg.computeBoundingSphere();
  const vm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  vm.fog = false;
  const q: N = uv().sub(0.5).mul(2);
  const r: N = length(q);
  const a: N = atan(q.y, q.x);
  const swirl: N = a.div(Math.PI * 2).add(envTime.mul(0.12)).add(float(0.55).div(r.add(0.25)));
  const n1: N = nz(vec2(swirl.mul(3), r.mul(1.2).sub(envTime.mul(0.35))), 1).x;
  const n2: N = nz(vec2(swirl.mul(5).add(0.3), r.mul(2.3).sub(envTime.mul(0.6))), 1, 0).w;
  const arms: N = ss(0.35, 0.85, n1.mul(0.7).add(n2.mul(0.5)));
  const rim: N = ss(0.6, 0.97, r).mul(ss(0.97, 0.88, r));
  const core: N = ss(0.55, 0.0, r);
  const glow: N = arms.mul(ss(0.1, 0.75, r)).mul(0.8).add(rim.mul(0.55)).mul(sin(envTime.mul(2.3)).mul(0.15).add(1));
  // dark, deep core: brightness falls off steeply towards the centre so it reads as a hole, not a lamp
  const depth: N = ss(0.15, 0.8, r);
  const c: N = mix(col(S.portalB), col(S.portalA).mul(0.85), pow(glow.clamp(0, 1), float(1.4))).mul(depth.mul(0.9).add(0.1)).mul(float(1).sub(core.mul(0.6)));
  vm.colorNode = vec4(c, ss(0.97, 0.86, r).mul(mix(float(0.85), float(0.6), ss(0.9, 0.5, r))));
  const vortex = new THREE.Mesh(vg, vm);
  vortex.name = 'portal-vortex';
  vortex.renderOrder = 8;

  return {
    objects: [vortex],
    positions,
    lights,
    stoneGeo,
    dispose() { vg.dispose(); vm.dispose(); stoneGeo.dispose(); for (const l of lights) l.dispose(); },
  };
}
