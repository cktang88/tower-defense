// Where a militia post musters: the Foundry's banner on a squared oak post wedged into a cairn, with spare spears, a shield
// and a chest at its foot. One merged geometry, drawn with the shared structure material. Ground at y = 0.
import * as THREE from 'three/webgpu';
import { GeoBuilder, T, box, chamferBox, cone, cyl, rng, sphere, torus } from './geo';

const BLUE = 0x4a6c9c, CREAM = 0xe2cc9a, OAK = 0x94704a, ASH = 0xa88456, IRON = 0x62666e, STEEL = 0xaab0b8, ROPE = 0xa8946a, STONE = 0x77736c, EARTH = 0x5a5148;
let geo: THREE.BufferGeometry | null = null;

/** heavy cloth hung from its top edge: swallow-tailed, falling in folds, front and back, with a cream hem and chevron */
function cloth(b: GeoBuilder, w: number, h: number): void {
  const nx = 10, ny = 9, notch = h * 0.24;
  const at = (i: number, j: number): THREE.Vector3 => {
    const u = i / nx - 0.5, v = j / ny, len = h - notch * (1 - Math.abs(u) * 2);
    return new THREE.Vector3(u * w * (1 - 0.05 * v), -v * len, 0.075 * v * Math.sin(u * 11 + v * 1.4) + 0.05 * Math.sin(v * 5 + u * 3) * v);
  };
  const tone = (i: number, j: number): number => {
    const u = Math.abs((i + 0.5) / nx - 0.5), y = -at(i, j).y - h / ny / 2, chev = y - h * 0.3 - (0.5 - u) * w * -0.7;
    return j === ny - 1 || (chev > 0.3 && chev < 0.62) ? CREAM : BLUE;
  };
  // e: 1 with a black glow is how the shared material leaves the stone and wood grain off
  for (const side of [1, -1]) for (const c of [BLUE, CREAM]) {
    const pos: number[] = [], nor: number[] = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if (tone(i, j) !== c) continue;
      const q = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)], order = side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
      const n = q[1].clone().sub(q[0]).cross(q[2].clone().sub(q[0])).normalize().multiplyScalar(side);
      for (const k of order) { pos.push(q[k].x, q[k].y, q[k].z + side * 0.008); nor.push(n.x, n.y, n.z); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    b.add(g, null, { c, r: 0.79, s: 0.09, j: 0.05, e: 1, ec: 0 });
  }
}

/** heater shield in the xy plane, face to +z, bowed */
function shield(): THREE.BufferGeometry {
  const s = new THREE.Shape(), w = 0.44, h = 0.58;
  s.moveTo(-w, h); s.lineTo(w, h); s.lineTo(w, 0.12); s.quadraticCurveTo(w * 0.92, -h * 0.55, 0, -h); s.quadraticCurveTo(-w * 0.92, -h * 0.55, -w, 0.12); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.012, bevelSegments: 1, curveSegments: 5 });
  return g;
}

export function postGeometry(): THREE.BufferGeometry {
  if (geo) return geo;
  const b = new GeoBuilder(41), R = rng(41), wood = { c: OAK, r: 0.79, j: 0.1 }, H = 5.3;
  // the cairn that holds the post, on trodden earth
  b.add(cyl(0.85, 1.2, 0.24, 11), T(0, 0.02, 0), { c: EARTH, r: 0.95, j: 0.12 });
  for (let i = 0; i < 13; i++) { const a = i * 2.4, r = i < 8 ? 0.55 : 0.3, s = 0.2 + R() * 0.12; b.add(sphere(s, 0), T(Math.cos(a) * r, i < 8 ? 0.17 : 0.4, Math.sin(a) * r, R() * 3, R() * 3, 0, 1.15, 0.75, 1), { c: STONE, r: 0.9, j: 0.16 }); }
  // squared oak, bound with iron, a little out of true
  b.push(T(0, 0, 0, 0.015, 0.1, -0.025));
  b.add(chamferBox(0.2, H, 0.2, 0.045), T(0, H / 2, 0), wood);
  for (const y of [0.95, H - 0.95]) b.add(box(0.225, 0.09, 0.225), T(0, y, 0), { c: IRON, r: 0.5, m: 0.7 });
  b.add(cone(0.075, 0.5, 4), T(0, H + 0.27, 0, 0, Math.PI / 4), { c: STEEL, r: 0.4, m: 0.75 });
  b.add(cyl(0.085, 0.11, 0.14, 6), T(0, H + 0.03, 0), { c: IRON, r: 0.5, m: 0.7 });
  // yard, lashed on, held by two stays
  const Y = H - 0.45, W = 1.55;
  b.add(cyl(0.05, 0.06, W + 0.4, 7), T(0, Y, 0.16, 0, 0, Math.PI / 2), wood);
  for (const r of [0.6, -0.6]) b.add(torus(0.15, 0.024, 4, 9), T(0, Y, 0.06, r, 0.75, 0), { c: ROPE, r: 0.79 });
  for (const s of [1, -1]) b.add(cyl(0.013, 0.013, Math.hypot(W / 2, 0.42), 4), T(s * W * 0.25, Y + 0.22, 0.1, 0, 0, s * Math.atan2(W / 2, 0.42)), { c: ROPE, r: 0.79 });
  b.push(T(0, Y - 0.06, 0.19)); b.swayFrom = b.top().elements[13]; cloth(b, W, 2.7); b.pop();
  for (let i = 0; i < 5; i++) b.add(torus(0.075, 0.014, 4, 7), T((i / 4 - 0.5) * (W - 0.12), Y - 0.01, 0.17, 0, Math.PI / 2, 0), { c: ROPE, r: 0.79 });
  b.pop();
  // spare spears against the post, a shield, a strapped chest
  for (const [x, lean, turn] of [[0.36, 0.17, 0.2], [0.5, 0.2, 0.5], [-0.3, -0.13, 0.1]]) {
    b.push(T(x, 0, -0.42, 0.13, turn, lean));
    b.add(cyl(0.026, 0.03, 3.1, 5), T(0, 1.55, 0), { c: ASH, r: 0.79 });
    b.add(cone(0.08, 0.46, 4), T(0, 3.33, 0, 0, 0, 0, 1, 1, 0.35), { c: STEEL, r: 0.38, m: 0.75 });
    b.add(cyl(0.036, 0.03, 0.14, 5), T(0, 3.06, 0), { c: IRON, r: 0.5, m: 0.7 });
    b.pop();
  }
  b.push(T(-0.55, 0.62, 0.5, -0.32, -0.35, 0.09));
  b.add(shield(), T(0, 0, -0.03, 0, 0, 0, 1.05, 1.05, 0.8), { c: IRON, r: 0.5, m: 0.65 });
  b.add(shield(), T(0, 0, 0.01, 0, 0, 0, 0.94, 0.94, 0.9), { c: BLUE, r: 0.75, j: 0.1 });
  for (const s of [1, -1]) b.add(box(0.42, 0.13, 0.02), T(s * 0.165, 0.04, 0.062, 0, 0, -s * 0.72), { c: CREAM, r: 0.79, j: 0.08 });
  b.pop();
  b.push(T(0.72, 0, 0.55, 0, -0.5, 0));
  b.add(chamferBox(0.78, 0.4, 0.48, 0.03), T(0, 0.22, 0), wood); b.add(cyl(0.245, 0.245, 0.78, 10), T(0, 0.42, 0, 0, 0, Math.PI / 2, 0.6, 1, 1), { c: 0x7a5c3e, r: 0.79 });
  for (const s of [-0.26, 0.26]) { b.add(box(0.07, 0.42, 0.5), T(s, 0.22, 0), { c: IRON, r: 0.5, m: 0.7 }); b.add(cyl(0.255, 0.255, 0.07, 10), T(s, 0.42, 0, 0, 0, Math.PI / 2, 0.6, 1, 1), { c: IRON, r: 0.5, m: 0.7 }); }
  b.pop();
  geo = b.build();
  if (dye) paint(geo);
  return geo;
}

let dye: THREE.Color | null = null, blue: { at: number[]; shade: number[] } | null = null;
/** the banner in a colour won with Goals (null: the Foundry's blue); shield and men stay blue, so friends stay friends */
export function dyePost(c: THREE.Color | null): void { dye = c?.clone() ?? null; if (geo) paint(geo); }
function paint(g: THREE.BufferGeometry): void {
  const col = g.getAttribute('color') as THREE.BufferAttribute, mat = g.getAttribute('mat'), base = new THREE.Color(BLUE), to = dye ?? base;
  if (!blue) { // the cloth is all that has 1 in the glow channel; cream has more red than blue
    blue = { at: [], shade: [] };
    for (let i = 0; i < col.count; i++) if (mat.getZ(i) > 0.99 && col.getZ(i) > col.getX(i)) { blue.at.push(i); blue.shade.push(col.getX(i) / base.r); }
  }
  blue.at.forEach((v, i) => col.setXYZ(v, to.r * blue!.shade[i], to.g * blue!.shade[i], to.b * blue!.shade[i]));
  col.needsUpdate = true;
}
