// Ground that burns, freezes, poisons, crackles or pulls. However many patches lie on top of each other, the ground looks as if
// there were one: each spot is drawn by exactly one of them, as strongly as the strongest there, with a pattern that belongs to
// the world and an edge that runs round all of them together. The land shows through; what stands on it stays brighter than it.
import { hypot } from './hypot';
import * as THREE from 'three/webgpu';
import {
  Break, Fn, If, Loop, abs, attribute, cameraPosition, cos, float, floor, fract, int, length, log, max, mix, normalize, positionLocal, pow, sin, textureLoad, ivec2, vertexIndex, instanceIndex,
  uniform, uniformArray, varying, vec2, vec3, vec4, atan, renderGroup, texture } from 'three/tsl';
import { fnoise, noise } from './noise';
import { LOOK } from './palette';
import { seen } from './view';
import { SOOT } from './soot';
import { getNoiseTexture } from '../environment/noiseTex';
import { ss, capHDR, addGain } from './tslutil';
import { land, landFlat, levelNode, levelWith, flatAt } from './land';
import { floorAt } from '../../sim/map';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const tex = texture as N;

export const GROUND = { BURN: 0, ICE: 1, STATIC: 2, GRAVITY: 3, VENOM: 4, ARCANE: 5, GOLD: 6 } as const;
const KINDS = 7;
/** patches drawn at once, and overlaps told to the shader */
const GRID = 7; // corners along a side: a patch lies on the land like a cloth
export const MAX_PATCHES = 128, MAX_NEAR = 640, NEAR_EACH = 24;

export interface Patch {
  kind: number; x: number; y: number; z: number; r: number;
  /** how strong, 0..1 */
  env: number;
  /** it does harm: its edge is drawn. A mark left by a blast has none */
  hurts: boolean;
  /** wholly under others, so not drawn */
  under: boolean;
  /** place in the draw order: of two that share a spot the lower one draws it */
  slot: number;
  near: Patch[];
  /** 0 alone .. 1 when four or more of its kind lie on one place */
  pile?: number;
  /** the land under it: heights above y on a grid, taken for this radius */
  land?: Float32Array; landR?: number;
}

/** where a patch is probed: the rim first, that is where most stick out */
const RING: [number, number][] = [];
for (const [n, r] of [[18, 0.99], [12, 0.72], [6, 0.36], [1, 0]]) for (let i = 0; i < n; i++) RING.push([Math.cos((i * 6.2832) / n) * r, Math.sin((i * 6.2832) / n) * r]);

/** added to the kind of a patch that hangs in the air: no bank ends it */
const ALOFT = 16;
/** on the land, not on something above it */
const lies = (p: Patch): boolean => !!land.map && Math.abs(p.y - floorAt(land.map, p.x, p.z, p.y)) < 1.2;
/** what lies on a patch may stand here: not on a bank, not far above or below its middle */
export const foothold = (p: { x: number; y: number; z: number }, x: number, z: number): boolean => !land.map || flatAt(x, z) * levelWith(floorAt(land.map, x, z, p.y) - p.y, hypot(x - p.x, z - p.z)) > 0.5;

const holds = (p: Patch, x: number, z: number): boolean => (x - p.x) ** 2 + (z - p.z) ** 2 <= p.r * p.r;

/** Leaves out what lies wholly under others, and tells the rest whom they overlap. Pure; tests/patches.test.ts */
export function mergePatches(all: Patch[]): Patch[] {
  const kept: Patch[] = [];
  for (let kind = 0; kind < KINDS; kind++) {
    const mine = all.filter((p) => p.kind === kind).sort((a, b) => a.r - b.r);
    for (const p of mine) { p.under = false; p.near = []; p.pile = Math.min(1, mine.filter((q) => q !== p && q.hurts && (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < (0.6 * p.r) ** 2).length / 3); }
    for (const p of mine) {
      const over = mine.filter((q) => q !== p && !q.under && q.env >= p.env - 0.02 && (q.hurts || !p.hurts) && (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < (q.r + p.r) ** 2);
      p.under = over.length > 0 && RING.every(([a, b]) => over.some((q) => holds(q, p.x + a * p.r, p.z + b * p.r)));
    }
    for (let i = mine.length - 1; i >= 0; i--) if (!mine[i].under) kept.push(mine[i]); // the large ones first
  }
  if (kept.length > MAX_PATCHES) { kept.sort((a, b) => Number(b.hurts) - Number(a.hurts) || b.r * b.env - a.r * a.env); kept.length = MAX_PATCHES; }
  kept.forEach((p, i) => { p.slot = i; });
  const depth = (p: Patch, q: Patch): number => p.r + q.r - hypot(p.x - q.x, p.z - q.z);
  for (const p of kept) {
    p.near = kept.filter((q) => q !== p && q.kind === p.kind && depth(p, q) > 0);
    if (p.near.length > NEAR_EACH) p.near = p.near.sort((a, b) => depth(p, b) - depth(p, a)).slice(0, NEAR_EACH);
  }
  return kept;
}

/** this patch, and no other, draws the spot */
export function owns(p: Patch, x: number, z: number): boolean { return !p.under && holds(p, x, z) && !p.near.some((q) => q.slot < p.slot && holds(q, x, z)); }
/** metres to the edge of the merged ground, from inside */
export function depthIn(p: Patch, x: number, z: number): number {
  let d = p.r - hypot(x - p.x, z - p.z);
  for (const q of p.near) d = Math.max(d, q.r - hypot(x - q.x, z - q.z));
  return d;
}

export interface Site { x: number; y: number; z: number; h: number; d: number; env: number; pile: number }
const frac = (v: number): number => v - Math.floor(v);
/**
 * Places for flames or crystals: fixed spots of the world, one per `cell` metres, mostly along the edge. Ten patches on one
 * place therefore have the flames of one. Never more than `cap`; the same ones stay when there are too many.
 */
export function sites(kept: Patch[], kind: number, cell: number, edge: number, inner: number, cap: number, out: Site[] = []): Site[] {
  out.length = 0;
  for (const p of kept) if (p.kind === kind && p.hurts) {
    for (let i = Math.floor((p.x - p.r) / cell); i <= Math.floor((p.x + p.r) / cell); i++) for (let j = Math.floor((p.z - p.r) / cell); j <= Math.floor((p.z + p.r) / cell); j++) {
      const h = frac(Math.sin(i * 127.1 + j * 311.7) * 43758.5453), x = (i + 0.15 + 0.7 * frac(h * 57.31)) * cell, z = (j + 0.15 + 0.7 * frac(h * 91.17)) * cell;
      if (h > edge || !owns(p, x, z) || !foothold(p, x, z)) continue;
      const d = depthIn(p, x, z);
      if (d < 0.2 || (d > 1.3 && h > inner)) continue;
      out.push({ x, y: p.y, z, h: h / edge, d, env: p.env, pile: p.pile ?? 0 });
    }
  }
  if (out.length > cap) { out.sort((a, b) => a.h - b.h); out.length = cap; }
  return out;
}

/** leaves out the triangles that lie wholly outside the circle: a fifth of the square, drawn for nothing */
function trim(g: THREE.BufferGeometry): void {
  const p = g.attributes.position, idx: number[] = [], far = (a: number, b: number): number => { // nearest point of an edge to the middle
    const ax = p.getX(a), az = p.getZ(a), dx = p.getX(b) - ax, dz = p.getZ(b) - az, u = Math.max(0, Math.min(1, -(ax * dx + az * dz) / (dx * dx + dz * dz))); return hypot(ax + dx * u, az + dz * u);
  };
  const tri = (a: number, b: number, c: number): void => { const cx = (p.getX(a) + p.getX(b) + p.getX(c)) / 3, cz = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3; if (Math.min(far(a, b), far(b, c), far(c, a)) * 1.08 < 1 || hypot(cx, cz) < 0.5) idx.push(a, b, c); };
  for (let j = 0; j < GRID - 1; j++) for (let i = 0; i < GRID - 1; i++) {
    const a = j * GRID + i, b = a + 1, c = a + GRID, d = c + 1, m = (GRID - 2) / 2;
    if ((i - m) * (j - m) > 0) { tri(a, c, b); tri(b, c, d); } else { tri(a, c, d); tri(a, d, b); } // the diagonal lies across the way out
  }
  g.setIndex(idx);
}

let fires: Patch[] = [];
/** a tower's fire burns here, as drawn in the last frame */
export const alight = (x: number, z: number): boolean => { for (const p of fires) if (holds(p, x, z)) return true; return false; };

interface Stamp { patch: Patch; life: number; age: number; int: number }

const LINE: readonly (readonly number[])[] = [LOOK.fire.body, LOOK.frost.body, LOOK.lightning.accent, LOOK.gravity.edge, LOOK.poison.body, LOOK.arcane.body, LOOK.gold.body];

export class PatchRenderer {
  readonly mesh: THREE.Mesh;
  ground: ((x: number, z: number) => number) | null = null;
  kept: Patch[] = [];
  private list: Patch[] = [];
  private stamps: Stamp[] = [];
  private near = Array.from({ length: MAX_NEAR }, () => new THREE.Vector4());
  private A = new Float32Array(MAX_PATCHES * 4); private B = new Float32Array(MAX_PATCHES * 4); private lands = new THREE.DataTexture(new Float32Array(GRID * GRID * MAX_PATCHES), GRID * GRID, MAX_PATCHES, THREE.RedFormat, THREE.FloatType);
  private laid: (Float32Array | undefined)[] = [];
  private attrs: THREE.InstancedBufferAttribute[];
  private geo = new THREE.InstancedBufferGeometry();
  private uTime = uniform(0).setGroup(renderGroup);

  constructor() {
    const plane = new THREE.PlaneGeometry(2, 2, GRID - 1, GRID - 1); plane.rotateX(-Math.PI / 2); trim(plane);
    this.geo.setIndex(plane.index); this.geo.setAttribute('position', plane.attributes.position); this.geo.setAttribute('uv', plane.attributes.uv); this.geo.instanceCount = 0;
    const mk = (name: string, a: Float32Array, n: number) => { const b = new THREE.InstancedBufferAttribute(a, n); this.geo.setAttribute(name, b); return b; };
    this.attrs = [mk('pA', this.A, 4), mk('pB', this.B, 4)]; this.lands.needsUpdate = true;
    const A = attribute('pA', 'vec4') as N, B = attribute('pB', 'vec4') as N, near = uniformArray(this.near, 'vec4') as N, t = this.uTime as N;
    const mat = new THREE.NodeMaterial();
    mat.transparent = true; mat.depthWrite = false; mat.side = THREE.DoubleSide; mat.forceSinglePass = true;
    mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -4;
    // the stain hides, the glow adds: colour comes multiplied already
    mat.blending = THREE.CustomBlending; mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.OneMinusSrcAlphaFactor;
    const l = (positionLocal as N).xz.mul(A.w).mul(1.08), at = vec3(A.x.add(l.x), A.y.add((textureLoad as N)(this.lands, (ivec2 as N)(vertexIndex, instanceIndex)).x), A.z.add(l.y));
    mat.positionNode = at.add(normalize((cameraPosition as N).sub(at)).mul(0.4)); // small bumps do not cut it
    const w = varying(at.xz) as N, up = varying(at.y.sub(A.y)) as N, me = varying(A) as N, b = varying(B) as N;
    const line = uniformArray(LINE.map((c) => new THREE.Vector3(c[0], c[1], c[2])), 'vec3') as N;
    mat.fragmentNode = Fn(() => {
      const c = w.sub(me.xz), own = me.w.sub(length(c)).toVar(), out = vec4(0).toVar(), env = abs(b.y);
      // metres inside the merged ground; the same for the part that does harm; how strong here
      const d = own.toVar(), harm = b.y.greaterThan(0).select(own, float(-1)).toVar(), M = env.mul(ss(0, 0.3, own)).toVar(), mine = own.greaterThan(0).toVar();
      const hub = vec4(me.xz, me.w, 1).mul(max(own, 0).pow(2)).toVar() as N; // the middle of all that pull here
      const start = b.z.add(0.5).toInt(), count = b.w.add(0.5).toInt();
      If(mine, () => { Loop({ start: int(0), end: count, type: 'int', condition: '<' } as N, ({ i }: N) => {
        const q = near.element(start.add(i)).toVar(), e = abs(q.z).sub(length(w.sub(q.xy))).toVar(); // radius below zero: that one comes first
        If(e.greaterThan(0), () => {
          If(q.z.lessThan(0), () => { mine.assign(false); Break(); }); // another one draws this spot
          hub.addAssign(vec4(q.xy, abs(q.z), 1).mul(e.mul(e))); d.assign(max(d, e)); M.assign(max(M, abs(q.w).mul(ss(0, 0.3, e))));
          If(q.w.greaterThan(0), () => { harm.assign(max(harm, e)); });
        });
      }); });
      If(mine.and(M.greaterThan(0.01)), () => {
        const k = b.x.add(0.5).toInt().mod(ALOFT).toVar(), C = line.element(k).toVar(), g = vec3(0).toVar();
        const n = fnoise(vec3(w.mul(0.62), 3.1)).toVar(), low = noise(vec3(w.mul(0.23), 7.7)).toVar(), fine = fnoise(vec3(w.mul(2.1), 1.3)).toVar();
        // no drawn line: the stuff itself ends raggedly, never outside the circle that counts, at most half a metre inside it
        const round = fine.mul(0.17).add(n.mul(0.12)).add(0.25),
          // the rim is not a line: frost creeps out in fingers, bolts scorch tracks outward, slime runs out in lobes. The tips reach the circle that counts
          creep = pow(float(1).sub(abs(noise(vec3(w.mul(1.05), 5.3)))), 5) as N, tracks = pow(float(1).sub(abs(n)), 7) as N, lobes = ss(-0.35, 0.45, noise(vec3(w.mul(0.85), 9.1))) as N,
          eat = k.equal(1).select(float(1.15).sub(creep.mul(1.0)).add(fine.mul(0.12)), k.equal(2).select(float(1).sub(tracks.mul(0.85)).add(fine.mul(0.2)), k.equal(4).select(float(0.95).sub(lobes.mul(0.75)).add(fine.mul(0.05)), round))), de = d.sub(eat).toVar(), he = harm.sub(eat).toVar();
        const band = ss(0, 0.08, he).mul(ss(0.75, 0.1, he)).toVar(), wideBand = ss(0, 0.1, he).mul(ss(1.9, 0.2, he)).toVar();
        const relief = fine.sub(fnoise(vec3(w.add(vec2(-0.07, -0.05)).mul(2.1), 1.3))).toVar(); // lit from one side, so it is a surface
        const ridge = float(1).sub(abs(n)).toVar(), col = vec3(0).toVar(), a = float(0.6).toVar();
        If(k.equal(0), () => { // charred clods with grey ash on top; embers eat outward along the border and die down behind it
          col.assign(mix(vec3(0.008, 0.005, 0.004), vec3(0.075, 0.066, 0.06), ss(0.05, 0.6, fine.add(low.mul(0.5)))).mul(relief.mul(1.6).add(1).clamp(0.3, 1.8)));
          a.assign(mix(float(0.86), float(0.95), ss(0.3, -0.4, low)));
          const beat = sin(t.mul(1.9).add(low.mul(11)).add(n.mul(5))).mul(0.25).add(0.75);
          g.assign(mix(vec3(0.75, 0.07, 0.008), C.mul(1.1), ss(0, 0.45, fine.add(0.1))).mul(ss(-0.12, 0.3, fine.add(n.mul(0.5)))).mul(band).mul(beat));
          g.addAssign(C.mul(pow(ridge, 40)).mul(wideBand.mul(0.36).add(ss(0.1, 0.5, low).mul(0.12))).mul(beat));
        }).ElseIf(k.equal(1), () => { // clear dark ice, white with rime toward the border, frost ferns grown over it
          const cell = w.mul(0.52) as N, id = (floor as N)(cell), h = fract(sin(id.x.mul(127.1).add(id.y.mul(311.7))).mul(43758.5)), q0 = (fract(cell) as N).sub(0.5), an = h.mul(6.283);
          const ca = (cos as N)(an), sa = (sin as N)(an), q = (vec2 as N)(q0.x.mul(ca).sub(q0.y.mul(sa)), q0.x.mul(sa).add(q0.y.mul(ca))), y = q.y.add(0.42) as N, side = abs(q.x) as N;
          const reach = float(0.3).mul(float(1).sub(y.div(0.8))).max(0), inside = ss(0, 0.05, y).mul(ss(reach.add(0.012), reach.sub(0.02), side));
          const barb = abs(fract(y.sub(side.mul(0.8)).mul(11)).sub(0.5)), fern = max(ss(0.02, 0.006, side), ss(0.2, 0.05, barb).mul(0.75)).mul(inside);
          const rime = max(ss(0, 0.1, he).mul(ss(0.8, 0.12, he)).mul(ss(-0.5, 0.35, fine.add(band.mul(0.5)))), ss(0.25, 0.6, low.add(fine.mul(0.4))).mul(0.05));
          const white = max(rime, fern.mul(wideBand.mul(0.65).add(0.08))).clamp(0, 1); // dark in the middle: the foes on it are what one must see
          col.assign(mix(vec3(0.006, 0.02, 0.04), vec3(0.15, 0.225, 0.29), white).mul(relief.mul(0.7).add(1).clamp(0.5, 1.5)));
          a.assign(mix(float(0.66), float(0.8), white)); // the ground still shows through its middle
          g.assign(vec3(0.5, 0.75, 0.9).mul(ss(0.35, 0.6, relief)).mul(wideBand.mul(0.26).add(0.04)));
        }).ElseIf(k.equal(2), () => { // scorched where bolts ran, and the current still crawls along those tracks
          const f = floor(t.mul(12)), run = ss(0.05, 0.4, noise(vec3(w.mul(0.45), f.mul(0.71)))), track = pow(ridge, 34), twig = pow(float(1).sub(abs(fine)), 26).mul(ss(0.55, 0.9, ridge));
          col.assign(vec3(0.012, 0.012, 0.022).mul(relief.add(1)));
          a.assign(ss(0.35, 0.95, ridge).mul(0.12).add(0.6));
          g.assign(mix(C, vec3(1), 0.3).mul(track.add(twig.mul(0.7))).mul(run.mul(0.85).add(0.12)).mul(wideBand.mul(0.6).add(0.4)));
          g.addAssign(C.mul(pow(float(1).sub(abs(fine)), 18)).mul(band).mul(run.mul(0.6).add(0.25)));
        }).ElseIf(k.equal(3), () => { // the land is dragged round and inward, darkest in the middle
          const o = (w as N).sub((hub as N).xy.div((hub as N).w)) as N, r = length(o).div(hub.z.div(hub.w)), an = (atan as N)(o.y, o.x), lr = (log as N)(r.add(0.05)), turn = an.add(lr.mul(2.3)).add(t.mul(0.5));
          const streak = fnoise(vec3((cos as N)(turn).mul(2.1), (sin as N)(turn).mul(2.1).add(lr.mul(0.7)), 4.2)), arm = ss(0.05, 0.75, streak);
          col.assign(mix(vec3(0.003, 0.0005, 0.009), vec3(0.06, 0.03, 0.12), arm));
          a.assign(ss(1.05, 0.45, r).mul(0.45).add(0.5).add(arm.mul(0.05)));
          g.assign(C.mul(pow(arm, 3)).mul(ss(0.35, 0.95, r).mul(0.3).add(0.015)));
        }).ElseIf(k.equal(4), () => { // a deep, boiling pool: moving light on its bed, a wet shine, foam of small bubbles along the shore
          const deep = ss(0, 1.5, he) as N, r1 = float(1).sub(abs(noise(vec3(w.mul(0.95).add(n.mul(0.35)), t.mul(0.21))))) as N, r2 = float(1).sub(abs(noise(vec3(w.mul(1.45).sub(n.mul(0.3)), t.mul(-0.17).add(4))))) as N;
          const web = pow(r1.mul(r2), 7) as N, swell = fnoise(vec3(w.mul(0.8), t.mul(0.33))) as N, slope = swell.sub(fnoise(vec3((w as N).add(vec2(-0.16, -0.12)).mul(0.8), t.mul(0.33)))) as N;
          const foam = (tex(getNoiseTexture(), w.div(2.1)) as N).level(0).y.toVar(), froth = ss(0.62, 0.12, he.add(n.mul(0.22))).mul(ss(-0.02, 0.05, he)).mul(ss(0.12, 0.5, foam)) as N;
          // nearly black, slick; only the light in its cracks, the foam and the lip along the shore are acid yellow
          const lip = ss(-0.02, 0.06, he).mul(ss(0.34, 0.1, he)) as N, sky = pow(ss(0.03, 0.34, slope), 2) as N;
          col.assign(mix(vec3(0.022, 0.05, 0.005), vec3(0.003, 0.01, 0.002), deep.mul(swell.mul(0.35).add(0.8))));
          col.assign(mix(col, vec3(0.34, 0.46, 0.07).mul(foam.mul(0.8).add(0.3)), froth.mul(0.75)));
          a.assign(mix(float(0.66), float(0.74), deep).add(lip.mul(0.2)));
          g.assign(vec3(0.5, 0.95, 0.03).mul(web.mul(mix(float(1.3), float(0.25), ss(0.2, 0.9, he))).add(lip.mul(0.55))).add(vec3(0.4, 0.55, 0.42).mul(sky.mul(0.18))));
        }).ElseIf(k.equal(5), () => { // dust that settles in lines
          col.assign(vec3(0.014, 0.005, 0.028).mul(relief.add(1))); a.assign(0.5);
          g.assign(C.mul(pow(ridge, 30).mul(0.2).add(band.mul(ss(0.1, 0.5, fine)).mul(0.55))));
        }).Else(() => { // gold dust, thicker at the border, and glints
          const p = w.mul(2.2), id = (floor as N)(p), h = fract(sin(id.x.mul(127.1).add(id.y.mul(311.7))).mul(43758.5)), dust = ss(0, 0.5, fine.add(band.mul(0.5)));
          col.assign(mix(vec3(0.03, 0.018, 0.004), vec3(0.3, 0.17, 0.03), dust).mul(relief.add(1).clamp(0.5, 1.6))); a.assign(dust.mul(0.4).add(0.25));
          g.assign(C.mul(ss(0.2, 0, length(fract(p).sub(0.5)))).mul(pow(max(sin(t.mul(3).add(h.mul(40))), 0), 12)));
        });
        // a mark that does no harm thins out softly instead
        const holds = b.x.lessThan(ALOFT - 0.5).select(landFlat(w.x, w.y).mul(levelNode(up, length(c))), float(1)); // it ends where the ground turns into a bank
        const cover = holds.mul(harm.greaterThan(0).select(ss(0, k.equal(1).or(k.equal(2)).select(0.6, k.equal(4).select(0.22, 0.16)), de), ss(0.1, 1.2, de))).mul(M), al = a.mul(cover).mul(harm.lessThanEqual(0).and(k.equal(0)).select(SOOT.fresh / 0.67, 1)).min(0.98); // dense: sunlit snow must not shine through
        out.assign(vec4((col as N).mul(al).add(capHDR(g, 0.8).mul(max(addGain as N, 0.5)).mul(cover)), al));
      });
      return out;
    })();
    this.mesh = new THREE.Mesh(this.geo, mat); this.mesh.name = 'fx-patches'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 5.5; this.mesh.visible = false;
  }

  begin(time: number, dt: number): void {
    this.uTime.value = time; this.list.length = 0;
    for (let i = this.stamps.length - 1; i >= 0; i--) {
      const s = this.stamps[i]; s.age += dt;
      if (s.age >= s.life) { this.stamps.splice(i, 1); continue; }
      s.patch.env = s.int * Math.min(1, s.age / 0.1) * Math.min(1, (s.life - s.age) / (s.life * 0.4));
      if (seen(s.patch.x, s.patch.y, s.patch.z, s.patch.r)) this.list.push(s.patch);
    }
  }
  /** ground that does harm, for this frame */
  add(kind: number, x: number, y: number, z: number, r: number, env: number, was: Patch | null = null): Patch {
    const p: Patch = was ?? { kind, x, y, z, r, env, hurts: true, under: false, slot: 0, near: [] };
    p.kind = kind; if (p.x !== x || p.z !== z || p.y !== y) p.land = undefined; p.x = x; p.y = y; p.z = z; p.r = r; p.env = env; p.under = false; p.near = [];
    if (env > 0.02 && r > 0.05 && seen(x, y, z, r)) this.list.push(p); else p.under = true;
    return p;
  }
  /** a mark that a blast leaves for a while */
  stamp(kind: number, x: number, y: number, z: number, r: number, int: number, life: number): void {
    for (const s of this.stamps) { // the next blast on the same place refreshes it
      const p = s.patch; if (p.kind !== kind || hypot(p.x - x, p.z - z) > p.r * 0.35 || p.r < r * 0.8) continue;
      s.age = Math.min(s.age, 0.1); s.life = Math.max(s.life, life); s.int = Math.max(s.int, int); return;
    }
    if (this.stamps.length >= 48) this.stamps.shift();
    this.stamps.push({ patch: { kind, x, y, z, r, env: 0, hurts: false, under: false, slot: 0, near: [] }, life, age: 0, int });
  }
  /** follows the land up and down; over a chasm or beside a bridge it stays level */
  private lay(p: Patch): void {
    const h = new Float32Array(GRID * GRID), g = this.ground, e = (p.r * 1.08 * 2) / (GRID - 1);
    if (g) for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { const d = g(p.x - p.r * 1.08 + i * e, p.z - p.r * 1.08 + j * e) + 0.05 - p.y; h[j * GRID + i] = d < -5 ? 0 : Math.min(d, 5); }
    p.land = h; p.landR = p.r;
  }
  merge(): Patch[] { this.kept = mergePatches(this.list); fires = this.kept.filter((p) => p.kind === GROUND.BURN && p.hurts); return this.kept; }

  end(): void {
    let n = 0, m = 0;
    for (const p of this.kept) {
      const c = Math.min(p.near.length, MAX_NEAR - m);
      this.A.set([p.x, p.y, p.z, p.r], n * 4); this.B.set([p.kind + (lies(p) ? 0 : ALOFT), p.hurts ? p.env : -p.env, m, c], n * 4);
      if (!p.land || Math.abs(p.landR! - p.r) > p.r * 0.02) this.lay(p);
      if (this.laid[n] !== p.land) { this.laid[n] = p.land; (this.lands.image.data as Float32Array).set(p.land!, n * GRID * GRID); this.lands.needsUpdate = true; }
      for (let i = 0; i < c; i++) { const q = p.near[i]; this.near[m++].set(q.x, q.z, q.slot < p.slot ? -q.r : q.r, q.hurts ? q.env : -q.env); }
      n++;
    }
    this.geo.instanceCount = n; this.mesh.visible = n > 0;
    if (n) for (const a of this.attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }
  dispose(): void { this.geo.dispose(); this.lands.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
