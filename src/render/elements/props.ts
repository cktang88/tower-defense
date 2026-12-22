// What an equipped foe wears against an element (TRAIT_BY_ID in src/sim/surface.ts), one solid prop per trait, each
// with its own silhouette from above: a wet cloak, a shovel and spiked boots, a mast of ceramic discs, a ball and
// chain, a beaked mask under a broad hat, a ship's anchor, a banded coffer, a tower shield.
// Props ride the skeleton: the near ones follow their joint every frame, the rest sit where their kind's walk holds it.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { TRAIT_BULWARK } from '../../sim/surface';
import { MAX_ENEMIES } from '../../sim/types';
import { crowd } from '../horde/crowd';
import { InstPool } from '../horde/pool';
import { ModelBuilder, box, cloth, cone, cyl, ellip, horn, lathe, shard, torus, xf, type V3 } from '../horde/geo';
import type { BodySource } from './ghosts';

type N = any;
const { Fn, attribute, positionGeometry, normalGeometry, normalLocal, vec3, vec4, float, cross, pow, saturate, normalize, dot, normalView, positionView } = TSL as N;

const IRON = { c: 0x5c626c, r: 0.45, m: 0.5 }, DARK = { c: 0x2b2a30, r: 0.7 }, WOOD = { c: 0x6e4a2a, r: 0.9 }, BRASS = { c: 0xd9a23a, r: 0.35, m: 0.4 }, STRAP = { c: 0x3a2618, r: 0.95 };

// every prop is modelled for a body 1 m tall, +z forward. back / head / foot props hang from their anchor at the origin
function wetHide(b: ModelBuilder) {
  const hide = { c: 0x2c7690, r: 0.12 }, fur = { c: 0x6f9fb5, r: 0.5 };
  b.add(xf(cloth(0.52, 0.54, -0.08, 6, 4, 0.35, 3, 0.03), [0, 0.07, -0.05], [0.24, Math.PI, 0]), hide, { grad: 0.35, jit: 0.1 });
  b.add(xf(torus(0.115, 0.055, 6, 12), [0, 0.03, 0.06], [Math.PI / 2 + 0.35, 0, 0], [1.55, 1, 0.85]), fur, { jit: 0.12 });
  for (let i = 0; i < 6; i++) b.add(xf(ellip(0.028, 0.055, 0.028, 5, 4), [-0.22 + i * 0.088, -0.38 - (i % 2) * 0.06, -0.22]), { c: 0x9fe4ff, r: 0.05, e: 0.5 });
}
function shovel(b: ModelBuilder) {
  b.withFrame([0, 0.0, -0.1], [0.1, 0, 0.62], () => {
    b.add(xf(cyl(0.028, 0.028, 0.95, 6), [0, -0.5, 0]), WOOD);
    b.add(xf(box(0.24, 0.3, 0.05, 0.02), [0, 0.56, 0]), { c: 0xb9c2cc, r: 0.3, m: 0.5 });
    b.add(xf(cone(0.12, 0.12, 4), [0, 0.7, 0], [0, Math.PI / 4, 0], [1.35, 1, 0.3]), { c: 0xb9c2cc, r: 0.3, m: 0.5 });
    b.add(xf(box(0.2, 0.04, 0.05), [0, -0.5, 0]), WOOD);
  });
  b.add(xf(ellip(0.15, 0.17, 0.12, 7, 5), [0.12, -0.2, -0.12]), { c: 0xb0703a, r: 1 }, { jit: 0.15 }); // the grit bag, torn and leaking orange salt
  for (let i = 0; i < 5; i++) b.add(xf(shard(0.03, 0.06, 4), [0.1 + (i % 3) * 0.04, -0.4 - i * 0.05, -0.14]), { c: 0xff9a4a, r: 0.8, e: 0.25 });
}
function boot(b: ModelBuilder) {
  b.add(xf(box(0.14, 0.1, 0.25, 0.03), [0, 0.0, 0.05]), IRON); b.add(xf(cyl(0.08, 0.09, 0.12, 7), [0, 0.03, -0.02]), IRON);
  for (const [x, z] of [[-0.05, 0.14], [0.05, 0.14], [0, 0.03], [-0.05, -0.05], [0.05, -0.05]]) b.add(xf(cone(0.022, 0.1, 4), [x, -0.03, z], [Math.PI, 0, 0]), { c: 0xdfe6ee, r: 0.25, m: 0.5 });
  b.add(xf(cone(0.03, 0.12, 4), [0, 0.02, 0.17], [Math.PI / 2, 0, 0]), { c: 0xdfe6ee, r: 0.25, m: 0.5 });
}
function insulator(b: ModelBuilder) {
  const clay = { c: 0xf2e6cc, r: 0.18 };
  b.add(xf(cyl(0.03, 0.025, 1.0, 6), [0, -0.3, -0.08]), DARK);
  b.add(xf(box(0.3, 0.05, 0.06), [0, 0, -0.04]), STRAP);
  for (let i = 0; i < 4; i++) b.add(xf(lathe([[0.03, 0.09], [0.075, 0.075], [0.145 - i * 0.012, 0.0], [0.138 - i * 0.012, -0.02], [0.05, 0.01]], 10), [0, 0.2 + i * 0.12, -0.08]), clay, { grad: 0.25, jit: 0.03 });
  b.add(xf(ellip(0.055, 0.055, 0.055, 7, 5), [0, 0.72, -0.08]), { c: 0xd87a38, r: 0.3, m: 0.4 });
  for (let i = 0; i < 4; i++) b.add(xf(torus(0.07, 0.018, 4, 9), [0, -0.24 + i * 0.05, -0.08], [Math.PI / 2, 0, 0]), { c: 0xd87a38, r: 0.3, m: 0.4 });
}
/** stands on the ground: the ball drags half a body length behind */
function ballAndChain(b: ModelBuilder) {
  b.add(xf(ellip(0.19, 0.19, 0.19, 9, 7), [0.05, 0.17, -0.72]), { c: 0x3b3e46, r: 0.4, m: 0.5 }, { grad: 0.3 });
  for (let i = 0; i < 7; i++) { const a = i * 0.9, e = i % 2 ? 0.5 : -0.1; b.add(xf(cone(0.035, 0.09, 4), [0.05 + Math.sin(a) * Math.cos(e) * 0.17, 0.17 + Math.sin(e) * 0.17, -0.72 + Math.cos(a) * Math.cos(e) * 0.17], [Math.PI / 2 - e, a, 0]), IRON); }
  for (let i = 0; i < 7; i++) { const u = i / 6, y = 0.3 + (0.52 - 0.3) * u - Math.sin(u * Math.PI) * 0.1; b.add(xf(torus(0.05, 0.017, 4, 7), [0.05 * (1 - u), y, -0.55 + u * 0.42], [0.4, i % 2 ? Math.PI / 2 : 0.3, 0], [1, 1.35, 1]), { c: 0x9aa2ae, r: 0.35, m: 0.5 }); }
  b.add(xf(torus(0.17, 0.045, 5, 11), [0, 0.52, 0], [Math.PI / 2, 0, 0], [1.1, 0.95, 1.2]), IRON);
}
function plagueMask(b: ModelBuilder) {
  const bone = { c: 0xeadfc2, r: 0.6 };
  b.add(xf(lathe([[0.25, 0], [0.26, 0.015], [0.14, 0.045], [0.13, 0.2], [0.09, 0.23], [0, 0.235]], 11), [0, 0.02, -0.02], [-0.08, 0, 0]), { c: 0x1d1a20, r: 0.85 }, { jit: 0.12 });
  b.add(xf(cyl(0.142, 0.138, 0.05, 11), [0, 0.065, -0.02], [-0.08, 0, 0]), { c: 0x93b52a, r: 0.8 });
  b.add(horn([[0, -0.08, 0.12], [0, -0.1, 0.27], [0, -0.17, 0.4], [0, -0.27, 0.46]], 0.1, 0.015, 7, 7), bone, { jit: 0.05 });
  for (const s of [-1, 1]) b.add(xf(cyl(0.05, 0.05, 0.03, 8), [s * 0.085, -0.06, 0.14], [Math.PI / 2, 0, s * -0.3]), { c: 0x7fe03a, r: 0.1, e: 0.7 });
}
function anchor(b: ModelBuilder) {
  const iron = { c: 0x4a4560, r: 0.4, m: 0.45 };
  b.withFrame([0, 0.02, -0.12], [0.06, 0, 0.42], () => {
    b.add(xf(cyl(0.045, 0.04, 0.85, 6), [0, -0.42, 0]), iron); b.add(xf(torus(0.08, 0.024, 5, 10), [0, 0.51, 0]), iron);
    b.add(xf(cyl(0.03, 0.03, 0.42, 6), [-0.21, 0.32, 0], [0, 0, -Math.PI / 2]), iron);
    for (const s of [-1, 1]) {
      b.add(horn([[0, -0.42, 0], [s * 0.16, -0.4, 0], [s * 0.3, -0.28, 0], [s * 0.34, -0.14, 0]], 0.05, 0.03, 6, 6), iron);
      b.add(xf(shard(0.09, 0.2, 4, 0.4), [s * 0.31, -0.2, 0], [0, 0, s * -0.3], [1, 1, 0.5]), iron);
    }
    b.add(xf(shard(0.085, 0.24, 5, 0.5), [0, -0.12, -0.05]), { c: 0xb45aff, r: 0.2, e: 1.1 });
  });
}
function coffer(b: ModelBuilder) {
  b.withFrame([0, -0.1, -0.2], [0.12, 0, 0], () => {
    b.add(box(0.52, 0.3, 0.3, 0.02), { c: 0x7a2430, r: 0.7 }, { grad: 0.3 });
    b.add(xf(cyl(0.15, 0.15, 0.52, 10), [-0.26, 0.15, 0], [0, 0, -Math.PI / 2]), { c: 0x8c2c38, r: 0.6 });
    for (const x of [-0.2, 0.2]) { b.add(xf(box(0.055, 0.32, 0.325, 0.01), [x, 0, 0]), BRASS); b.add(xf(cyl(0.166, 0.166, 0.055, 10), [x - 0.027, 0.15, 0], [0, 0, -Math.PI / 2]), BRASS); }
    b.add(xf(cyl(0.12, 0.12, 0.04, 10), [0, 0.04, -0.15], [-Math.PI / 2, 0, 0]), { c: 0xffc93c, r: 0.25, e: 0.15 });
    b.add(xf(box(0.16, 0.012, 0.035), [0, 0.305, 0]), { c: 0x120608, r: 1 });
    for (const x of [-0.06, 0.02, 0.08]) b.add(xf(cyl(0.055, 0.055, 0.02, 7), [x, 0.34, 0], [Math.PI / 2, x * 9, 0]), { c: 0xffc93c, r: 0.25, e: 0.15 });
  });
}
/** held upright; origin at its middle, face towards +z */
function towerShield(b: ModelBuilder) {
  const R0 = 0.44, half = 0.64, H = 0.86;
  const arc = (r0: number, r1: number, y0: number, y1: number, a: number, seg: number) => lathe([[r0, y0], [r1, y0], [r1, y1], [r0, y1], [r0, y0]], seg, -a, a * 2);
  b.withFrame([0, 0, -R0 + 0.06], [0, 0, 0], () => {
    b.add(arc(R0 - 0.035, R0, -H / 2, H / 2, half, 7), { c: 0xa3262a, r: 0.5 }, { jit: 0.05, grad: 0.2 });
    b.add(arc(R0 - 0.045, R0 - 0.034, -H / 2, H / 2, half - 0.02, 7), WOOD, { jit: 0.15 });
    for (const y of [-H / 2, H / 2 - 0.07]) b.add(arc(R0 - 0.05, R0 + 0.025, y, y + 0.07, half + 0.03, 8), BRASS);
    for (const s of [-1, 1]) b.add(xf(box(0.06, H, 0.08, 0.015), [Math.sin(half * s) * R0, 0, Math.cos(half) * R0], [0, half * s, 0]), BRASS);
    // a gold bolt up the middle, wings at the boss: the painted device of the legion
    b.add(arc(R0, R0 + 0.014, -H / 2 + 0.09, H / 2 - 0.09, 0.075, 2), { c: 0xf2c04a, r: 0.4 });
    b.add(arc(R0, R0 + 0.014, -0.035, 0.035, half - 0.12, 6), { c: 0xf2c04a, r: 0.4 });
  });
  b.add(xf(ellip(0.13, 0.13, 0.08, 10, 6), [0, 0, 0.09]), { c: 0xe6dcc2, r: 0.25, m: 0.4 });
  b.add(xf(cone(0.045, 0.09, 6), [0, 0, 0.14], [Math.PI / 2, 0, 0]), BRASS);
}

/** a thurible on a chain, swinging from a staff; the bowl hangs clear of the body so it reads from above */
function censer(b: ModelBuilder) {
  const silver = { c: 0xb9b4c8, r: 0.3, m: 0.5 };
  b.add(xf(cyl(0.022, 0.022, 0.62, 6), [0, 0.5, -0.05], [1.15, 0, 0]), WOOD); // the arm of the staff, out in front
  for (let i = 0; i < 5; i++) b.add(xf(torus(0.028, 0.01, 4, 6), [0, 0.68 - i * 0.062, 0.52], [0, i % 2 ? Math.PI / 2 : 0, 0], [1, 1.3, 1]), silver);
  b.add(xf(lathe([[0, 0], [0.09, 0.02], [0.15, 0.1], [0.14, 0.17], [0.11, 0.18]], 9), [0, 0.16, 0.52]), silver, { grad: 0.3 });
  b.add(xf(lathe([[0.13, 0], [0.1, 0.08], [0.05, 0.13], [0.02, 0.2], [0, 0.2]], 9), [0, 0.35, 0.52]), silver);
  b.add(xf(cyl(0.115, 0.115, 0.03, 9), [0, 0.325, 0.52]), { c: 0xb48cff, r: 0.3, e: 1.2 }); // the coals, seen through the gap
}

type Anchor = 'back' | 'head' | 'feet' | 'ground' | 'front' | 'swing';
interface PropDef { build: (b: ModelBuilder) => void; at: Anchor; size: number }
/** eTrait -> its props (a new trait: append an entry) */
export const TRAIT_PROPS: PropDef[][] = [
  [],
  [{ build: wetHide, at: 'back', size: 1.05 }],
  [{ build: shovel, at: 'back', size: 0.85 }, { build: boot, at: 'feet', size: 1.0 }],
  [{ build: insulator, at: 'back', size: 0.95 }],
  [{ build: ballAndChain, at: 'ground', size: 1.0 }],
  [{ build: plagueMask, at: 'head', size: 0.95 }],
  [{ build: anchor, at: 'back', size: 0.8 }],
  [{ build: coffer, at: 'back', size: 0.9 }],
  [{ build: towerShield, at: 'front', size: 0.9 }],
  [{ build: censer, at: 'swing', size: 1.15 }],
];

/** iPos = x, y, z, scale; iQ = rotation */
function propMaterial(): THREE.MeshStandardNodeMaterial {
  const iPos: N = attribute('iPos', 'vec4'), iQ: N = attribute('iQ', 'vec4');
  const m = new THREE.MeshStandardNodeMaterial();
  const rot = (p: N): N => p.add(cross(iQ.xyz, cross(iQ.xyz, p).add(p.mul(iQ.w))).mul(2));
  m.positionNode = Fn(() => { normalLocal.assign(rot(normalGeometry)); return rot(positionGeometry.mul(iPos.w)).add(iPos.xyz); })();
  const col = attribute('color', 'vec3'), mt = attribute('mat', 'vec3');
  m.colorNode = vec4(col, 1); m.roughnessNode = mt.x; m.metalnessNode = mt.y.mul(0.5);
  const fres = pow(float(1).sub(saturate(dot(normalView, normalize(positionView.negate())))), 3);
  m.emissiveNode = col.mul(mt.z.mul(1.6).add(0.1)).add(vec3(0.5, 0.48, 0.44).mul(fres).mul(0.35)); // a neutral edge keeps dark iron off dark ground
  return m;
}

/** where a kind's body holds things, in its bind pose (model units), and the joint each follows */
interface Rig { J: Record<Exclude<Anchor, 'ground' | 'swing'> | 'foot2', { joint: number; p: V3 }>; k: number; H: number; tex: { data: Uint16Array; w: number }; rest: Map<string, { p: THREE.Vector3; q: THREE.Quaternion }> }
const half = THREE.DataUtils.fromHalfFloat;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _y = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), _t = new THREE.Vector3();

export function buildRig(src: BodySource): Rig {
  const g = src.geom, P = g.attributes.position, I = g.attributes.skinIndex, W = g.attributes.skinWeight, names = src.joints;
  const id = (n: string) => Math.max(0, names.indexOf(n));
  const extent = (js: number[], f: (x: number, y: number, z: number) => void) => {
    for (let i = 0; i < P.count; i++) {
      let b = 0; for (let c = 1; c < 4; c++) if (W.getComponent(i, c) > W.getComponent(i, b)) b = c;
      if (js.includes(I.getComponent(i, b))) f(P.getX(i), P.getY(i), P.getZ(i));
    }
  };
  const box3 = (...ns: string[]) => { const b = new THREE.Box3(); extent(ns.map(id), (x, y, z) => b.expandByPoint(_t.set(x, y, z))); return b; };
  const torso = box3('spine_02', 'spine_03', 'clavicle_l', 'clavicle_r'), head = box3('Head'), fl = box3('foot_l', 'ball_l'), fr = box3('foot_r', 'ball_r');
  const mid = (a: number, b: number, t: number) => a + (b - a) * t;
  const foot = (b: THREE.Box3): V3 => b.isEmpty() ? [0, 0, 0] : [mid(b.min.x, b.max.x, 0.5), mid(b.min.y, b.max.y, 0.35), mid(b.min.z, b.max.z, 0.35)];
  const img = src.tex.image as { data: Uint16Array; width: number };
  const top = head.isEmpty() ? torso : head;
  return {
    J: {
      back: { joint: id('spine_03'), p: [0, mid(torso.min.y, torso.max.y, 0.72), mid(torso.min.z, torso.max.z, 0.12)] },
      front: { joint: id('spine_02'), p: [0, mid(torso.min.y, torso.max.y, 0.4), torso.max.z] },
      head: { joint: id('Head'), p: [mid(top.min.x, top.max.x, 0.5), mid(top.min.y, top.max.y, 0.8), mid(top.min.z, top.max.z, 0.42)] },
      feet: { joint: id('foot_l'), p: foot(fl) }, foot2: { joint: id('foot_r'), p: foot(fr) },
    },
    k: 1 / src.modelHeight, H: src.modelHeight, tex: { data: img.data, w: img.width }, rest: new Map(),
  };
}
/** the joint's skinning matrix at an animation row: moves `p` (bind pose) and gives the turn since the bind pose */
export function poseAnchor(r: Rig, a: { joint: number; p: V3 }, row: number, outP: THREE.Vector3, outQ: THREE.Quaternion) {
  const o = (Math.floor(row) * r.tex.w + a.joint * 3) * 4, d = r.tex.data;
  if (o + 11 >= d.length) { outP.set(...a.p); outQ.identity(); return; }
  const v = (i: number) => half(d[o + i]);
  _m.set(v(0), v(1), v(2), v(3), v(4), v(5), v(6), v(7), v(8), v(9), v(10), v(11), 0, 0, 0, 1);
  outP.set(...a.p).applyMatrix4(_m);
  _m.decompose(_t, outQ, _s);
}

/** props that follow their joint every frame; the rest use their kind's resting place */
const RIDE = 160;
/** in a pack, this share of the carriers keeps the full prop and the others wear it at PACK_SIZE, so the crowd still shows.
 *  Shoulder to shoulder (more than PACK_ROOM foes on 4 x 4 m) only a stable sample draws one at all,
 *  except shields and censers: the player has to pick those bearers out */
const PACK_ROOM = 11;
const PACK_FULL = 0.34, PACK_SIZE: Record<Anchor, number> = { back: 0.55, head: 0.7, feet: 1, ground: 0.6, front: 1, swing: 1 };

export class TraitProps {
  readonly pools: { def: PropDef; pool: InstPool }[][];
  source: ((type: number) => BodySource | null) | null = null;
  poseRow: ((slot: number) => number) | null = null;
  private rigs: (Rig | null)[] = [];
  private ridden = 0;
  /** eased 0..2 per slot: 0 full size, 1 pack size, 2 not drawn */
  private slim = new Float32Array(MAX_ENEMIES);

  constructor(private scene: THREE.Object3D) {
    const mat = propMaterial();
    this.pools = TRAIT_PROPS.map((defs, t) => defs.map((def, j) => {
      const b = new ModelBuilder(); def.build(b);
      const pool = new InstPool(b.build(), ['iPos', 'iQ'], mat, 64);
      pool.mesh.name = `trait-${t}-${j}`; pool.mesh.castShadow = true; pool.mesh.visible = false;
      this.scene.add(pool.mesh);
      return { def, pool };
    }));
  }
  begin() { this.ridden = 0; for (const l of this.pools) for (const p of l) p.pool.count = 0; }
  commit() { for (const l of this.pools) for (const p of l) p.pool.commit(); }

  private put(pool: InstPool, x: number, y: number, z: number, s: number, q: THREE.Quaternion) {
    const n = pool.count;
    if (!pool.ensure(n)) return;
    pool.count++;
    const A = pool.data, o = n * 8;
    A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = s; A[o + 4] = q.x; A[o + 5] = q.y; A[o + 6] = q.z; A[o + 7] = q.w;
  }

  /** the props of one foe: feet at x, y, z, facing yaw, H metres tall */
  add(trait: number, slot: number, type: number, x: number, y: number, z: number, yaw: number, H: number, R: number, phase: number, dist: number) {
    const L = this.pools[trait];
    if (!L) return;
    let rig = this.rigs[type];
    if (!rig) { const src = this.source?.(type); if (src) rig = this.rigs[type] = buildRig(src); }
    const near = dist < 75 && this.ridden < RIDE ? (this.ridden++, true) : false;
    const h = (slot * 0.618034) % 1, room = trait >= TRAIT_BULWARK ? 1 : crowd.share(x, z, PACK_ROOM), goal = h > room ? 2 : h < PACK_FULL * room ? 0 : crowd.packed(x, z), slim = (this.slim[slot] += (goal - this.slim[slot]) * 0.08);
    if (slim > 1.95) return;
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    _y.setFromAxisAngle(UP, yaw);
    for (const { def, pool } of L) {
      const s = H * def.size * (slim < 1 ? 1 - slim * (1 - PACK_SIZE[def.at]) : PACK_SIZE[def.at] * (2 - slim));
      if (def.at === 'ground') { this.put(pool, x, y, z, s, _y); continue; }
      if (def.at === 'swing') { // sways across the body with the step
        _q.setFromAxisAngle(_t.set(0, 0, 1), Math.sin(phase * 0.5) * 0.28).premultiply(_y);
        this.put(pool, x + cs * R * 0.35, y, z - sn * R * 0.35, s, _q); continue;
      }
      const two = def.at === 'feet' ? 2 : 1;
      for (let f = 0; f < two; f++) {
        if (rig) {
          const key = f ? 'foot2' : def.at, a = rig.J[key];
          if (near || f || def.at === 'feet') poseAnchor(rig, a, this.poseRow?.(slot) ?? 0, _p, _q);
          else {
            let r = rig.rest.get(key);
            if (!r) { poseAnchor(rig, a, this.poseRow?.(slot) ?? 0, _p, _q); rig.rest.set(key, r = { p: _p.clone(), q: _q.clone() }); }
            _p.copy(r.p); _q.copy(r.q);
          }
          _p.multiplyScalar(rig.k * H);
        } else { _p.set(f ? -0.12 * H : def.at === 'feet' ? 0.12 * H : 0, H * (def.at === 'head' ? 0.88 : def.at === 'feet' ? 0.05 : 0.68), def.at === 'back' ? -R * 0.3 : def.at === 'front' ? R * 0.35 : 0); _q.identity(); }
        if (def.at === 'front') { // carried upright before the body, rocking with the step
          _p.set(0, H * 0.47 + Math.abs(Math.sin(phase)) * 0.03 * H, Math.max(_p.z + 0.08 * H, R * 0.42)); _q.setFromAxisAngle(_t.set(1, 0, 0), -0.1 + Math.sin(phase) * 0.03);
        }
        this.put(pool, x + _p.x * cs + _p.z * sn, y + _p.y, z - _p.x * sn + _p.z * cs, s, _q.premultiply(_y));
      }
    }
  }
}
