// The two gates of a map whose ways are shut in turn (MapData.gates): a pair of pillars across each way, two heavy leaves between them.
// No lintel, so the tallest foe walks through and nothing hides the road. World.gate says which one is shut; the leaves swing over.
import * as THREE from 'three/webgpu';
import { attribute, uniform, vec3 } from 'three/tsl';
import { heightAt, type MapData, pathPoint, pathSeg } from '../../sim/map';
import { mulberry32 } from '../../sim/rng';
import type { BiomeStyle } from './biomes';
import { GeoBuilder, hex, scaleRGB, trs } from './geo';
import { propMaterial } from './propMat';
import type { N } from './tsl';

/** metres past the fork, half the distance between the pillars, height of the leaves */
export const GATE_AT = 18, HALF = 3.75, TALL = 3.9;
/** where the gate of route k stands: its middle, the direction of the road there, and the height */
export function gateSpot(map: MapData, k: number): { x: number; y: number; z: number; tx: number; tz: number } | null {
  const f = map.forks.find((q) => q.routes.includes(k)); if (!f) return null;
  const p = map.paths[k], q = { x: 0, z: 0, tx: 0, tz: 0 }, s = f.s + GATE_AT; pathPoint(p, s, q);
  return { ...q, y: p.y[pathSeg(p, s)] };
}

/** a click here means the gates */
export const nearGate = (map: MapData, x: number, z: number): boolean => !!map.forks[0]?.routes.some((k) => { const g = gateSpot(map, k)!; return Math.hypot(g.x - x, g.z - z) < HALF + 1.4; });

export interface GateParts { objects: THREE.Object3D[]; /** which way is shut: 0, 1, or -1 for neither; `now`: without the swing */ set(shut: number, now?: boolean): void; /** `asks`: it can be swung now */ update(dt: number, asks?: boolean): void; dispose(): void }

export function buildGates(map: MapData, S: BiomeStyle, seed: number): GateParts {
  const f = map.forks[0];
  if (!map.gates || !f) return { objects: [], set() {}, update() {}, dispose() {} };
  const rnd = mulberry32(seed + 71), stone = hex(S.id === 'inferno' ? 0xc08f6e : S.id === 'frost' ? 0x8a8e98 : 0x968e7c), wood = hex(S.id === 'inferno' ? 0x5a3a28 : 0x5c4330), iron = hex(0x33302f);
  const pb = new GeoBuilder();
  for (const x of [-HALF - 0.75, HALF + 0.75]) {
    for (let y = -1.6, i = 0; y < 4.6; i++) { const h = 0.62 + rnd() * 0.1; pb.color = scaleRGB(stone, 0.78 + rnd() * 0.3); pb.setMatrix(trs(x, y + h / 2, 0, 0, (rnd() - 0.5) * 0.05, 0)); pb.box((i % 2 ? 0.78 : 0.72) + (y < 0.4 ? 0.12 : 0), h / 2 - 0.015, i % 2 ? 0.72 : 0.78, 0.06, 0.02, rnd); y += h; }
    pb.color = scaleRGB(stone, 1.05); pb.setMatrix(trs(x, 4.85, 0)); pb.box(1, 0.16, 1, 0.06, 0.01, rnd);
    pb.setMatrix(trs(x, 5.0, 0)); pb.lathe([[0.72, 0], [0.5, 0.35], [0.16, 0.75], [0, 0.8]], 4, undefined, true);
    for (const y of [0.9, 3.2]) { pb.color = iron; pb.setMatrix(trs(x - Math.sign(x) * 0.8, y, 0)); pb.box(0.16, 0.12, 0.2, 0.03, 0.01, rnd); } // the hinges
  }
  // a leaf hangs at x = 0 and reaches to +x; planks, two bands, a brace, spikes on top
  const lb = new GeoBuilder(), W = HALF - 0.06;
  for (let i = 0; i < 7; i++) { const w = W / 7; lb.color = scaleRGB(wood, 0.72 + rnd() * 0.5); lb.setMatrix(trs(w * (i + 0.5), 0.22 + TALL / 2 + (rnd() - 0.5) * 0.06, 0)); lb.box(w / 2 - 0.012, TALL / 2, 0.1, 0.02, 0.015, rnd); lb.color = iron; lb.setMatrix(trs(w * (i + 0.5), 0.2 + TALL, 0)); lb.lathe([[0.09, 0], [0.07, 0.12], [0, 0.55]], 4, undefined, true); }
  for (const y of [0.9, 3.2]) { lb.color = iron; lb.setMatrix(trs(W / 2, y, 0)); lb.box(W / 2, 0.13, 0.15, 0.02, 0.01, rnd); }
  lb.color = scaleRGB(wood, 0.6); lb.setMatrix(trs(W / 2, 2.05, 0, 0, 0, Math.atan2(2, W))); lb.box(Math.hypot(W, 2) / 2 - 0.1, 0.12, 0.14, 0.02, 0.01, rnd);
  const call = uniform(0), leafMat = propMaterial(S, { grain: 1, coverage: S.snow > 0 ? 0.3 : 0.4 });
  leafMat.emissiveNode = vec3(1.0, 0.5, 0.12).mul(call); // the shut gate glows and fades while it can be swung
  const pg = pb.identity().build(), lg = lb.identity().build(), mat = propMaterial(S, { grain: 1, coverage: S.snow > 0 ? 0.3 : 0.4 });
  const objects: THREE.Object3D[] = [], leaves: { mesh: THREE.Mesh; way: number; side: number }[] = [];
  f.routes.forEach((k, way) => {
    const at = gateSpot(map, k)!, g = new THREE.Group(); g.position.set(at.x, at.y, at.z); g.rotation.y = Math.atan2(at.tx, at.tz); g.name = 'gate'; // +z is where they are going
    const pillars = new THREE.Mesh(pg, mat); pillars.name = 'gate-pillars'; pillars.castShadow = pillars.receiveShadow = true; g.add(pillars);
    for (const side of [-1, 1]) { const m = new THREE.Mesh(lg, leafMat); m.name = 'gate-leaf'; m.castShadow = m.receiveShadow = true; m.position.x = side * HALF; g.add(m); leaves.push({ mesh: m, way, side }); }
    objects.push(g);
  });
  // lanterns along both ways: those of the open one burn
  const lamps = f.routes.map((k) => {
    const p = map.paths[k], b = new GeoBuilder(), q = { x: 0, z: 0, tx: 0, tz: 0 };
    for (let s = f.s + GATE_AT, i = 0; s < f.join - 12; s += 11, i++) {
      pathPoint(p, s, q); const n = pathSeg(p, s), side = i % 2 ? 1 : -1, x = q.x - q.tz * side * 3.7, z = q.z + q.tx * side * 3.7, y = p.lvl[n] ? p.y[n] + 0.9 : heightAt(map, x, z);
      if (map.over && p.lvl[n] === 0 && map.forks.some((g) => g.routes.some((r) => map.paths[r].lvl.some((l, j) => l === 1 && Math.hypot(map.paths[r].pts[j * 2] - x, map.paths[r].pts[j * 2 + 1] - z) < 4.6)))) continue; // not under a rampart
      b.emissive = [0, 0, 0]; b.color = scaleRGB(wood, 0.7); if (!p.lvl[n]) { b.setMatrix(trs(x, y + 1.1, z)); b.box(0.09, 1.3, 0.09, 0.02, 0, rnd); }
      const t = p.lvl[n] ? y + 0.35 : y + 2.6; b.color = iron; b.setMatrix(trs(x, t + 0.42, z)); b.lathe([[0.4, 0], [0, 0.35]], 4, undefined, true);
      b.color = [0.25, 0.17, 0.08]; b.emissive = [2.1, 0.85, 0.16]; b.setMatrix(trs(x, t, z)); b.box(0.27, 0.36, 0.27, 0.06, 0, rnd);
    }
    const g = b.identity().build(), m = propMaterial(S, { grain: 0.5, coverage: 0.2 }), glow = uniform(1), mesh = new THREE.Mesh(g, m);
    m.emissiveNode = (attribute('aEmissive', 'vec3') as unknown as N).mul(glow); mesh.name = 'gate-lamps'; objects.push(mesh);
    return { g, m, glow };
  });
  let shut = -1, t = 0; const open = f.routes.map(() => 1);
  // open: folded back along the way they go, a little past square
  const pose = () => { for (const l of leaves) { const o = open[l.way], e = o * o * (3 - 2 * o) * 1.72; l.mesh.rotation.y = l.side < 0 ? -e : Math.PI + e; } lamps.forEach((l, w) => { l.glow.value = open[w] ** 2; }); };
  pose();
  return {
    objects,
    set(k, now) { shut = k; if (now) { open.forEach((_, w) => { open[w] = w === k ? 0 : 1; }); pose(); } },
    update(dt, asks) { t += dt; const to = asks ? 0.1 + 0.1 * Math.sin(t * 2.6) : 0; call.value += (to - call.value) * Math.min(1, dt * 6); let moved = false; open.forEach((o, w) => { const to = w === shut ? 0 : 1; if (o !== to) { open[w] = to > o ? Math.min(to, o + dt / 1.1) : Math.max(to, o - dt / 1.1); moved = true; } }); if (moved) pose(); },
    dispose() { for (const l of lamps) { l.g.dispose(); l.m.dispose(); } pg.dispose(); lg.dispose(); mat.dispose(); leafMat.dispose(); },
  };
}
