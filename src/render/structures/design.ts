// Recipe → tower design. Delivery picks the architecture, element the palette/materials/crystals,
// modifiers add readable adornments, the trigger adds a sigil plate, level adds tiers/buttresses/banners.
// The output is a handful of merged geometries (static base, yaw head, pitch, recoil) plus a few
// animated parts, so a tower costs ~4-8 draw calls. Designs are cached by recipe+level.
import { MAST } from '../../sim/wrecker';
import * as THREE from 'three/webgpu';
import { kit, kitAdd, kitVersion, type KitId } from './kit';
import type { Recipe, ModId, ElementId } from '../../sim/components';
import {
  GeoBuilder, T, chamferBox, box, cyl, cone, sphere, torus, octa, lathe, crystal, crystalCluster,
  stoneRing, stoneWall, shingleRoof, pyramidRoof, crenelRing, corbelRing, glyph, runeBand, banner, chain,
  cog, hashStr, rng, v3, type Paint,
} from './geo';
import { stoneGeo } from './stone';
import { evolutionOf, type Evolution } from '../../game/run';
import { MUZZLE, barrelLength } from '../../sim/muzzles';
import { PRISM_LENS_Y } from '../../sim/refraction';
import { STYLE, IRON, IRON_HI, WOOD, WOOD_DK, BRONZE, GOLD, MORTAR, GUN_STEEL, GUN_BRONZE, GUN_TABLE, type ElementStyle } from './style';

export type ParentId = 'root' | 'head' | 'pitch' | 'recoil';
export interface AnimSpec {
  /** load: gone after a shot, then slides forward by `amp` until the next one is ready */
  kind: 'spin' | 'bob' | 'stamp' | 'pulse' | 'load' | 'swing' | 'draw';
  axis?: THREE.Vector3;
  speed?: number; // rad/s (spin) or Hz (bob)
  fire?: number; // extra speed while firing
  amp?: number;
  /** load: how much higher (or lower) it starts; swing: angle about x once loaded (`amp`: after the shot); draw: height once loaded (`amp`: after the shot) */
  rise?: number;
  phase?: number;
  wind?: number; // spin: extra speed at full barrel wind-up (Spin-Up, Tower.spin)
}
export interface PartSpec { geo: THREE.BufferGeometry; parent: ParentId; pos: THREE.Vector3; rot?: THREE.Euler; anim: AnimSpec; shadow?: boolean; /** only drawn while the tower is selected or hovered */ selOnly?: boolean; /** only drawn while the tower is wrecked */ wreckOnly?: boolean }
export interface Emitter { pos: THREE.Vector3; kind: 'smoke' | 'ember' | 'spark' | 'bubble'; rate: number; color: number; parent?: ParentId }

export interface TowerDesign {
  key: string;
  base: THREE.BufferGeometry;
  head: THREE.BufferGeometry | null;
  headPos: THREE.Vector3;
  headScale: number;
  pitch: THREE.BufferGeometry | null;
  pitchPos: THREE.Vector3;
  recoil: THREE.BufferGeometry | null;
  recoilDist: number;
  /** the barrel comes forward slowly, over the wait for the next shot */
  creep?: boolean;
  pitchBias: number; // added to aimPitch
  pitchMin: number; pitchMax: number;
  aims: boolean; // head follows aimYaw
  muzzle: THREE.Vector3;
  muzzleParent: ParentId;
  crown: THREE.Vector3 | null; // the glowing element "crown" (gets a halo for zoomed-out readability); null = muzzle
  crownParent: ParentId;
  parts: PartSpec[];
  emitters: Emitter[];
  vents: THREE.Vector3[]; // root-space points where heat sparks/smoke come out
  /** Spin-Up: barrel jackets that blow steam while the gun vents (pitch-space, or root-space when nothing pitches) */
  steam: THREE.Vector3[];
  height: number;
  footprint: number;
  /** uniform root scale (towers grow with level) */
  scale: number;
  /** named evolution id, if the recipe is one */
  evolution: string | null;
}

interface Ctx {
  r: Recipe;
  level: number;
  el: ElementStyle;
  el2: ElementStyle | null;
  rnd: () => number;
  seed: number;
  base: GeoBuilder;
  head: GeoBuilder | null;
  pitch: GeoBuilder | null;
  recoil: GeoBuilder | null;
  d: TowerDesign;
  count: (m: ModId) => number;
  // anchors filled by the delivery builder
  bodyR: number; // radius of the main body near its top
  bodyTop: number; // root-space y of the body top (walkway / parapet)
  footR: number; // foundation radius
  footTop: number;
  headR: number; // head housing radius (head-local)
  headTop: number; // head-local y of head top
  headFront: number; // head-local z of the front
}

const cryP = (s: ElementStyle, k = 1): Paint => ({ c: s.crystal, r: 0.15, e: s.glowI * k, ec: s.glow, j: 0.15 });
const runeP = (s: ElementStyle, k = 1): Paint => ({ c: 0x1a1414, r: 0.6, e: 2.2 * k, ec: s.glow, j: 0 });
const trimP = (s: ElementStyle): Paint => ({ c: s.trim, r: s.trimRough, m: s.trimMetal, j: 0.05 });
const ironP: Paint = { c: IRON, r: 0.55, m: 0.85, j: 0.05 };
const ironHiP: Paint = { c: IRON_HI, r: 0.45, m: 0.9, j: 0.05 };
/** what the camera sees of a gun from above: pale steel or bronze on an oak table. Little metal, or it mirrors the dark sky and goes black */
const gunP: Paint = { c: GUN_STEEL, r: 0.5, m: 0.3, j: 0.04 };
const brassP: Paint = { c: GUN_BRONZE, r: 0.45, m: 0.35, j: 0.04 };
const gunTrimP = (s: ElementStyle): Paint => ({ ...trimP(s), m: Math.min(0.35, s.trimMetal) });
const tableP: Paint = { c: GUN_TABLE, r: 0.85, j: 0.12 };
const woodP: Paint = { c: WOOD, r: 0.85, j: 0.18 };
/** weathered timber: a tall mast that is seen from its shaded side */
const paleP: Paint = { c: 0xb08a5a, r: 0.85, j: 0.18 }, paleDkP: Paint = { c: 0x8a6640, r: 0.9, j: 0.15 };
const woodDkP: Paint = { c: WOOD_DK, r: 0.9, j: 0.15 };
const stoneP = (s: ElementStyle, alt = false): Paint => ({ c: alt ? s.stone2 : s.stone, r: s.stoneRough, j: 0.1 });

const cache = new Map<string, TowerDesign>();
export function recipeKey(r: Recipe) {
  return `${r.delivery}|${r.element}|${r.element2 ?? ''}|${[...r.mods].sort().join(',')}|${r.when}|${r.what}`;
}

/** Cache key of a tower model: recipe + level + chosen specialisations. */
/** True when the design for this key is already built (see TowerRenderer.prewarm). */
export function designCached(key: string) { return cache.has(key); }
export function designKey(r: Recipe, level: number, specs: readonly string[] = []) {
  return `${recipeKey(r)}#${Math.max(1, Math.min(10, Math.round(level)))}#${specs.join(',')}#k${kitVersion()}`;
}

export const designCount = () => cache.size;
/** forgets the models not used for longest until `most` are left; `keep`: the ones that stand now. About half a megabyte
 *  each, on the graphics card too, and a run goes through hundreds: every tower has one for every level and set of runes */
export function trimDesigns(keep: ReadonlySet<string>, most: number): void {
  for (const [key, d] of cache) {
    if (cache.size <= most) return;
    if (keep.has(key)) continue;
    cache.delete(key);
    for (const g of [d.base, d.head, d.pitch, d.recoil, ...d.parts.map((p) => p.geo)]) g?.dispose();
  }
}

export function designTower(r: Recipe, level = 1, specs: readonly string[] = []): TowerDesign {
  const g = designJob(r, level, specs);
  for (;;) { const s = g.next(); if (s.done) return s.value; }
}
/** the same, a few milliseconds at a time: a whole tower is 20-70 ms of work */
export function* designJob(r: Recipe, level = 1, specs: readonly string[] = []): Generator<undefined, TowerDesign, unknown> {
  const lv = Math.max(1, Math.min(10, Math.round(level)));
  const key = designKey(r, lv, specs);
  const hit = cache.get(key);
  if (hit) { cache.delete(key); cache.set(key, hit); return hit; } // the one used last stands last
  const seed = hashStr(recipeKey(r));
  const d: TowerDesign = {
    key, base: null as unknown as THREE.BufferGeometry, head: null, headPos: v3(0, 3, 0), headScale: 1,
    pitch: null, pitchPos: v3(0, 0.5, 0), recoil: null, recoilDist: 0.2, pitchBias: 0, pitchMin: -0.4, pitchMax: 0.8,
    aims: true, muzzle: v3(0, 0, 1), muzzleParent: 'recoil', crown: null, crownParent: 'root', parts: [], emitters: [], vents: [], steam: [], height: 5, footprint: 1.6,
    scale: 1 + 0.03 * (lv - 1), evolution: null,
  };
  const mk = (s: number, ao = true) => { const b = new GeoBuilder(s); if (!ao) { b.aoBase = -100; } return b; };
  const ctx: Ctx = {
    r, level: lv, el: STYLE[r.element], el2: r.element2 && r.element2 !== r.element ? STYLE[r.element2] : null,
    rnd: rng(seed), seed, base: mk(seed), head: mk(seed + 1, false), pitch: mk(seed + 2, false), recoil: mk(seed + 3, false), d,
    count: (m) => r.mods.reduce((n, x) => n + (x === m ? 1 : 0), 0),
    bodyR: 1.2, bodyTop: 2.5, footR: 1.55, footTop: 0.5, headR: 0.8, headTop: 1, headFront: 0.6,
  };
  BUILDERS[r.delivery](ctx);
  yield;
  archetypeWeapon(ctx);
  yield;
  levelDress(ctx);
  yield;
  elementDress(ctx, ctx.el, false);
  yield;
  if (ctx.el2) graft(ctx);
  modDress(ctx);
  yield;
  kitDress(ctx);
  yield;
  triggerPlate(ctx);
  yield;
  auraDress(ctx);
  for (const sp of specs) specDress(ctx, sp);
  tierMarkers(ctx, specs.length, !!evolutionOf(r));
  const evo = evolutionOf(r);
  if (evo) evolutionCrown(ctx, evo);
  wreckRubble(ctx);
  yield;
  if (ctx.count('giant')) d.headScale *= 1 + 0.25 * Math.min(2, ctx.count('giant'));
  // the delivery's weapon is its silhouette: heads read larger, and keep growing with level
  if (ctx.head && ctx.head.vertexCount) d.headScale *= 1.18 + 0.025 * (lv - 1);
  d.base = ctx.base.build();
  yield;
  d.head = ctx.head && ctx.head.vertexCount ? ctx.head.build() : null;
  yield;
  d.pitch = ctx.pitch && ctx.pitch.vertexCount ? ctx.pitch.build() : null;
  d.recoil = ctx.recoil && ctx.recoil.vertexCount ? ctx.recoil.build() : null;
  cache.set(key, d);
  return d;
}

// ============================================================ shared pieces

/** Extra body height per level tier: towers visibly grow taller as they level (L3, L5, L7, L9). */
// L7+ grow in regalia (coronet, crystals, runestones) rather than height, so high towers stay compact
function lift(c: Ctx) { return (c.level >= 3 ? 0.5 : 0) + (c.level >= 5 ? 0.6 : 0) + (c.level >= 7 ? 0.15 : 0) + (c.level >= 9 ? 0.15 : 0); }

/** Stepped plinth: octagonal (or square) masonry with a cap slab. Returns its top y. */
function foundation(c: Ctx, r: number, sides: 4 | 8 | 0 = 8): number {
  const b = c.base;
  const s = c.el;
  let y = 0;
  const steps = 1 + (c.level >= 5 ? 1 : 0) + (c.level >= 8 ? 1 : 0);
  // rough rubble skirt
  for (let i = 0; i < 14; i++) {
    const a = c.rnd() * Math.PI * 2, rr = r + 0.15 + c.rnd() * 0.35, sz = 0.12 + c.rnd() * 0.2;
    b.add(chamferBox(sz * 1.4, sz, sz * 1.2, 0.04), T(Math.sin(a) * rr, sz * 0.3, Math.cos(a) * rr, c.rnd(), c.rnd() * 3, c.rnd()), { c: c.rnd() < 0.5 ? s.stone2 : 0x4a443c, r: 0.95, j: 0.2 });
  }
  for (let i = steps - 1; i >= 0; i--) {
    const rr = r + i * 0.22;
    const h = i === steps - 1 ? 0.5 : 0.35;
    if (sides === 0) stoneRing(b, { r: rr, y0: y, h, courses: 1, blocks: 14, depth: 0.45, stone: s.stone2, stone2: s.stone, rough: s.stoneRough });
    else stoneRing(b, { r: rr, y0: y, h, courses: 1, blocks: sides === 4 ? 8 : 8, depth: 0.5, stone: s.stone2, stone2: s.stone, rough: s.stoneRough, sides });
    // cap slab
    const capR = rr + 0.04;
    b.add(cyl(capR - 0.06, capR, 0.1, sides || 16), T(0, y + h + 0.05, 0, 0, sides ? Math.PI / sides : 0), { c: s.stone, r: s.stoneRough, j: 0.04 });
    y += h + 0.1;
  }
  c.footR = r;
  c.footTop = y;
  return y;
}

/** Arrow-slit / lancet window on a cylinder at angle a, glowing faintly. */
function slit(b: GeoBuilder, r: number, y: number, a: number, h: number, w: number, glow: Paint | null, frame: number) {
  b.push(T(Math.sin(a) * r, y, Math.cos(a) * r, 0, a));
  b.add(box(w, h, 0.12), T(0, 0, 0), glow ?? { c: 0x0c0a0a, r: 1 });
  b.add(chamferBox(w + 0.12, 0.12, 0.16, 0.03), T(0, h / 2 + 0.04, 0.02), { c: frame, r: 0.9 });
  b.add(chamferBox(w + 0.14, 0.1, 0.16, 0.03), T(0, -h / 2 - 0.03, 0.02), { c: frame, r: 0.9 });
  b.add(cone(w * 0.6, 0.22, 4), T(0, h / 2 + 0.2, 0.0, 0, Math.PI / 4), { c: frame, r: 0.9 });
  b.pop();
}

function bands(b: GeoBuilder, r: number, y: number, p: Paint, rivets = 10) {
  b.add(torus(r, 0.05, 4, 24), T(0, y, 0, Math.PI / 2), p);
  for (let i = 0; i < rivets; i++) {
    const a = (i / rivets) * Math.PI * 2;
    b.add(box(0.06, 0.06, 0.06), T(Math.sin(a) * (r + 0.04), y, Math.cos(a) * (r + 0.04), 0, a), p);
  }
}

/** the seven hues a Prism Lens splits light into (its ring jewels; the refraction flash uses the same order) */
const SPECTRUM = [0xff3b30, 0xff9a1f, 0xffe23d, 0x3ee06a, 0x2fc8ff, 0x4a6bff, 0xc04bff];

/** Brilliant-cut double-pointed gem centred on the origin: table edge, crown, girdle and pavilion facets. */
function cutGem(b: GeoBuilder, r: number, up: number, down: number, n: number, s: ElementStyle) {
  const ring = (rr: number, y: number, off: number) => Array.from({ length: n }, (_, i) => { const a = ((i + off) / n) * Math.PI * 2; return [Math.sin(a) * rr, y, Math.cos(a) * rr]; });
  const top = [0, up, 0], bot = [0, -down, 0];
  const crown = ring(r * 0.68, up * 0.52, 0.5), girdle = ring(r, up * 0.05, 0), pav = ring(r * 0.62, -down * 0.45, 0.5);
  const lo = new THREE.Color(s.crystal).multiplyScalar(0.28).getHex(), mid = s.crystal, hi = new THREE.Color(s.crystal).lerp(new THREE.Color(0xffffff), 0.62).getHex();
  const tones: Paint[] = [
    { c: mid, r: 0.12, e: 0.55, ec: s.glow, j: 0 }, { c: hi, r: 0.08, e: 1.0, ec: hi, j: 0 },
    { c: lo, r: 0.1, e: 0.3, ec: s.glow, j: 0 }, { c: mid, r: 0.12, e: 0.9, ec: s.glow, j: 0 }, { c: lo, r: 0.1, e: 0.16, ec: s.glow, j: 0 },
  ];
  const tri = (p: number[], q: number[], t: number[], tone: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...p, ...q, ...t], 3));
    b.add(g, T(), tones[tone % tones.length]);
  };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tri(crown[i], crown[j], top, i * 2);            // star facets
    tri(girdle[j], crown[j], crown[i], i * 3 + 1);  // kites, two tones per side
    tri(girdle[i], girdle[j], crown[i], i * 2 + 3);
    tri(girdle[j], girdle[i], pav[i], i * 3 + 2);
    tri(girdle[j], pav[i], pav[j], i * 2 + 4);
    tri(pav[j], pav[i], bot, i * 3);
  }
  // bright seams along the girdle and the star edges
  const seam = (p: number[], q: number[], w: number) => {
    const d = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]), len = d.length();
    const m = new THREE.Matrix4().compose(new THREE.Vector3((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2),
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1));
    b.add(cyl(w, w, len, 4), m, { c: 0xffffff, r: 0.2, e: 1.1, ec: hi, j: 0 });
  };
  for (let i = 0; i < n; i++) { seam(girdle[i], girdle[(i + 1) % n], 0.018); seam(crown[i], top, 0.014); }
}

// ============================================================ deliveries

const BUILDERS: Record<Recipe['delivery'], (c: Ctx) => void> = {
  // Prism Lens (Refraction Circuits, src/sim/refraction.ts): a slender rune spire under a floating cut gem.
  // The gem's centre sits at PRISM_LENS_Y in the sim's units, where routed shots meet it.
  prism(c) {
    const b = c.base, s = c.el, d = c.d;
    const y0 = foundation(c, 1.3, 8);
    const lensY = PRISM_LENS_Y / d.scale; // the root is scaled by level; the sim's lens point is not
    // three tapering ashlar drums with gilded collars
    const room = lensY - 1.75 - y0; // the spire always stops short of the gem, whatever the level's scale
    const drums = [[0.62, 0.5, room * 0.36], [0.48, 0.38, room * 0.33], [0.36, 0.28, room * 0.31 - 0.36]];
    let y = y0;
    for (let i = 0; i < drums.length; i++) {
      const [rb, rt, h] = drums[i];
      stoneRing(b, { r: rb, rTop: rt, y0: y, h, courses: Math.max(2, Math.round(h * 3)), blocks: 8, stone: s.stone, stone2: s.stone2, rough: s.stoneRough, sides: 8 });
      for (let f = 0; f < 4; f++) {
        const a = f * Math.PI / 2 + Math.PI / 8;
        glyph(b, T(Math.sin(a) * ((rb + rt) / 2 + 0.02), y + h * 0.5, Math.cos(a) * ((rb + rt) / 2 + 0.02), 0, a), 0.22, c.seed + i * 5 + f, runeP(s, 1.1));
      }
      y += h;
      b.add(cyl(rt + 0.08, rt + 0.1, 0.12, 8), T(0, y + 0.06, 0, 0, Math.PI / 8), trimP(s));
      y += 0.12;
    }
    // four bronze tines reach up and cradle the gem from below
    const tineTop = lensY - 0.5;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const bx = Math.sin(a) * 0.22, bz = Math.cos(a) * 0.22, tx = Math.sin(a) * 0.62, tz = Math.cos(a) * 0.62;
      const len = Math.hypot(tx - bx, tineTop - y, tz - bz);
      const tilt = Math.atan2(Math.hypot(tx - bx, tz - bz), tineTop - y);
      b.add(cyl(0.05, 0.1, len, 6), T((bx + tx) / 2, (y + tineTop) / 2, (bz + tz) / 2, Math.cos(a) * tilt, 0, -Math.sin(a) * tilt), { c: BRONZE, r: 0.35, m: 1, h: 0.4 });
      b.add(cone(0.085, 0.34, 6), T(tx, tineTop + 0.16, tz), { c: GOLD, r: 0.25, m: 1 });
    }
    c.bodyR = 0.5; c.bodyTop = y;
    d.aims = false; c.head = null; c.pitch = null; c.recoil = null;
    d.muzzle.set(0, lensY, 0); d.muzzleParent = 'root';
    d.crown = v3(0, lensY, 0); d.crownParent = 'root';
    // the gem: a brilliant-cut double point. Every facet has its own tone and glow, so it reads as cut
    // glass under any light instead of one flat emissive blob; bright seams pick out the edges.
    const gem = new GeoBuilder(c.seed + 40); gem.aoBase = -100;
    const big = c.level >= 5 ? 1.12 : 1;
    cutGem(gem, 0.6 * big, 1.15 * big, 0.95 * big, 6, s);
    d.parts.push({ geo: gem.build(), parent: 'root', pos: v3(0, lensY, 0), anim: { kind: 'spin', axis: v3(0, 1, 0), speed: 0.6, fire: 5 } });
    // the aperture: a tilted gold ring that carries the spectrum the lens splits light into
    const ring = new GeoBuilder(c.seed + 41); ring.aoBase = -100;
    const gold: Paint = { c: GOLD, r: 0.25, m: 1, e: 0.18, ec: 0xffd27a };
    ring.add(torus(1.12, 0.05, 6, 44), T(0, 0, 0, Math.PI / 2), gold);
    ring.add(torus(1.0, 0.022, 4, 44), T(0, 0, 0, Math.PI / 2), runeP(s, 1.4));
    SPECTRUM.forEach((hue, i) => {
      const a = (i / SPECTRUM.length) * Math.PI * 2;
      ring.add(octa(0.13), T(Math.sin(a) * 1.12, 0, Math.cos(a) * 1.12, 0, a, 0, 0.8, 1.5, 0.8), { c: hue, r: 0.12, e: 1.5, ec: hue, j: 0.2 });
    });
    d.parts.push({ geo: ring.build(), parent: 'root', pos: v3(0, lensY, 0), rot: new THREE.Euler(0.5, 0, 0.22), anim: { kind: 'spin', axis: v3(0, 1, 0), speed: -0.9, fire: 3 } });
    d.emitters.push({ pos: v3(0, lensY, 0), kind: 'spark', rate: 1.5, color: s.glow });
    d.height = lensY + 1.25 * big;
  },
  bolt(c) {
    const b = c.base, s = c.el, d = c.d;
    const y0 = foundation(c, 1.55);
    const h = 1.9 + lift(c);
    const top = y0 + h;
    // CC0 kit body (KayKit hex watchtower base) when loaded; procedural masonry otherwise
    // CC0 kit body: a square Kenney keep (windowed storey, extra storey from L5) when loaded
    const storeys: KitId[] = ['k_sq_base', 'k_sq_mid_win', ...(c.level >= 5 ? ['k_sq_mid'] as KitId[] : []), 'k_sq_top'];
    if (!kitStack(c, storeys, y0 - 0.1, h + 0.6, 2.7, Math.PI / 4) && !kitBody(c, 'tower_base', y0, h + 0.55, 3.1, 0.12)) {
      stoneRing(b, { r: 1.32, rTop: 1.22, y0, h, courses: Math.round(h * 3.1), blocks: 13, stone: s.stone, stone2: s.stone2, rough: s.stoneRough });
      for (let i = 0; i < 4; i++) slit(b, 1.27, y0 + h * 0.55, i * Math.PI / 2 + Math.PI / 4, 0.5, 0.12, { c: 0x120c08, r: 1, e: 0.6, ec: s.glow }, s.stone2);
      corbelRing(b, { r: 1.3, y: top + 0.05, count: 16, size: 0.22, stone: s.stone2 });
      b.add(cyl(1.5, 1.32, 0.18, 16), T(0, top + 0.2, 0), { c: s.stone, r: s.stoneRough });
      crenelRing(b, { r: 1.52, y: top + 0.29, count: 10, mh: 0.36, thick: 0.26, stone: s.stone, stone2: s.stone2 });
    }
    // wooden deck
    for (let i = -3; i <= 3; i++) b.add(box(0.36, 0.06, 2.4 * Math.sqrt(Math.max(0.1, 1 - (i / 3.6) ** 2))), T(i * 0.38, top + 0.33, 0), woodP);
    c.bodyR = 1.32; c.bodyTop = top + 0.3;
    d.headPos.set(0, top + 0.36, 0);
    gunHead(c);
  },

  // Boulder Cradle: a squat stone mount, and on it a turntable with a sloping bed of beams. The great stone sits high in a timber
  // frame, held by an iron-shod chock; behind it a winch and a chain over the crossbeam haul up the next one.
  boulder(c) {
    const b = c.base, s = c.el, d = c.d;
    const y0 = foundation(c, 1.75, 4);
    const h = 0.55, top = y0 + h, W = 2.6;
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      stoneWall(b, T(Math.sin(a) * W / 2, y0, Math.cos(a) * W / 2, 0, a), { len: W, h, thick: 0.5, courses: 2, stone: s.stone, stone2: s.stone2, faces: 1 });
      b.add(chamferBox(0.42, h + 0.25, 0.42, 0.08), T(Math.sin(a + Math.PI / 4) * W * 0.7, y0 + h / 2, Math.cos(a + Math.PI / 4) * W * 0.7, 0, a), ironP);
    }
    b.add(chamferBox(W + 0.3, 0.14, W + 0.3, 0.05), T(0, top + 0.07, 0), stoneP(s, true));
    c.bodyR = 1.35; c.bodyTop = top + 0.12;
    d.headPos.set(0, top + 0.14, 0); d.headScale = 0.86;
    const H = c.head!, tilt = 0.2;
    H.add(cyl(1.5, 1.6, 0.16, 24), T(0, 0.08, 0), ironP);
    bands(H, 1.55, 0.14, trimP(s), 18);
    // the bed: two great beams sloping to the lip, sleepers across, iron rails the stone runs on
    H.push(T(0, 0.62, 0.1, tilt));
    for (const sx of [-1, 1]) {
      H.add(chamferBox(0.34, 0.4, 4.3, 0.06), T(sx * 0.82, 0, 0.15), woodP);
      H.add(box(0.12, 0.08, 4.25), T(sx * 0.7, 0.23, 0.15), ironHiP);
      for (const z of [-1.7, -0.6, 0.6, 1.8]) H.add(chamferBox(0.42, 0.48, 0.16, 0.03), T(sx * 0.82, 0, z), ironP);
      H.add(chamferBox(0.38, 0.5, 0.3, 0.06), T(sx * 0.82, 0.05, 2.28), trimP(s)); // shoes at the lip
    }
    for (let z = -1.7; z <= 2; z += 0.62) H.add(chamferBox(1.5, 0.16, 0.24, 0.04), T(0, -0.12, z), c.rnd() < 0.5 ? woodP : woodDkP);
    // the chock and its lever
    H.add(chamferBox(1.2, 0.44, 0.34, 0.06), T(0, 0.32, 1.32, -0.35), woodDkP);
    H.add(box(1.24, 0.1, 0.38), T(0, 0.52, 1.26, -0.35), ironHiP);
    H.pop();
    H.add(cyl(0.07, 0.07, 1.6, 8), T(1.24, 1.05, 1.35, 0.45, 0, -0.25), ironHiP);
    H.add(sphere(0.13, 8), T(1.43, 1.76, 1.7), trimP(s));
    // legs under the high end
    for (const sx of [-1, 1]) H.add(chamferBox(0.3, 0.95, 0.34, 0.05), T(sx * 0.82, 0.5, -1.55, -0.12), woodDkP);
    // the frame: two leaning trestles, a crossbeam with the pulley
    const Y = 3.75;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) H.add(chamferBox(0.28, 3.95, 0.28, 0.05), T(sx * 1.46, 1.9, -0.15 + sz * 0.62, sz * -0.3, 0, sx * 0.07), woodP);
      H.add(chamferBox(0.2, 0.24, 1.5, 0.04), T(sx * 1.5, 1.35, -0.15), woodDkP);
      H.add(chamferBox(0.36, 0.4, 0.44, 0.06), T(sx * 1.36, Y, -0.15), ironP);
      for (const sz of [-1, 1]) H.add(chamferBox(0.36, 0.16, 0.36, 0.03), T(sx * 1.52, 0.42, -0.15 + sz * 1.05, sz * -0.3), ironHiP);
    }
    H.add(chamferBox(3.3, 0.34, 0.36, 0.06), T(0, Y + 0.12, -0.15), woodP);
    for (const x of [-0.75, 0.75]) H.add(box(0.12, 0.4, 0.42), T(x, Y + 0.12, -0.15), ironP);
    H.add(cyl(0.3, 0.3, 0.14, 14), T(0, Y - 0.2, -0.15, 0, 0, Math.PI / 2), ironHiP);
    H.add(torus(0.3, 0.05, 5, 16), T(0, Y - 0.2, -0.15, 0, Math.PI / 2), trimP(s));
    for (const [a, z, y] of [[-0.45, -2.15, 1.35], [0.05, -0.55, 2.95]] as const) chain(H, v3(0, Y - 0.25 + a * 0.1, z < -1 ? -0.42 : 0.12), v3(0, y, z), 0.05, 0.13, ironHiP);
    // winch housing behind, a charm of the element on the crossbeam
    for (const sx of [-1, 1]) H.add(chamferBox(0.14, 1.1, 0.7, 0.04), T(sx * 0.72, 1.05, -2.15), woodDkP);
    H.add(crystal(0.2, 0.75), T(0, Y + 0.28, -0.15), cryP(s));
    for (const sx of [-1, 1]) H.add(crystal(0.1, 0.4), T(sx * 1.36, Y + 0.18, -0.15), cryP(s, 0.8));
    c.headR = 1.5; c.headTop = Y + 0.3; c.headFront = 1.6; c.pitch = null; c.recoil = null;
    const w = new GeoBuilder(c.seed + 96); w.aoBase = -100;
    w.add(cyl(0.34, 0.34, 1.2, 12), T(0, 0, 0, 0, 0, Math.PI / 2), woodP);
    for (let k = -4; k <= 4; k++) w.add(torus(0.37, 0.05, 5, 14), T(k * 0.1, 0, 0, 0, Math.PI / 2, 0), k % 2 ? ironP : ironHiP);
    for (const sx of [-1, 1]) { w.add(cog(0.55, 12, 0.1), T(sx * 0.9, 0, 0, 0, Math.PI / 2), trimP(s)); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; w.add(cyl(0.045, 0.045, 0.62, 6), T(sx * 1.0, Math.sin(a) * 0.3, Math.cos(a) * 0.3, a), woodP); } }
    d.parts.push({ geo: w.build(), parent: 'head', pos: v3(0, 1.35, -2.15), anim: { kind: 'spin', axis: v3(1, 0, 0), speed: 0, fire: 0, wind: 4 }, shadow: true });
    // the stone itself: gone when it rolls, then hauled up the bed from behind
    const g = new GeoBuilder(c.seed + 95); g.aoBase = -100;
    const big = 1.36 * Math.min(1.25, Math.sqrt(1 + 0.6 * c.count('giant')));
    g.add(stoneGeo(3), T(0, 0, 0, c.rnd() * 6, c.rnd() * 6, 0, big), { ...stoneP(s), r: 0.95, j: 0.03, vc: true, smooth: true });
    for (let k = 0; k < 9; k++) { const y = 1 - (2 * k + 1) / 9, r = Math.sqrt(1 - y * y), a = k * 2.4 + 0.5; glyph(g, new THREE.Matrix4().makeBasis(v3(-Math.sin(a), 0, Math.cos(a)), v3(-Math.cos(a) * y, r, -Math.sin(a) * y), v3(Math.cos(a) * r, y, Math.sin(a) * r)).setPosition(Math.cos(a) * r * big * 0.985, y * big * 0.985, Math.sin(a) * r * big * 0.985), 0.42, c.seed + k, runeP(s, 0.8)); }
    d.parts.push({ geo: g.build(), parent: 'head', pos: v3(0, 0.95 + big, -0.05), anim: { kind: 'load', amp: 2.4, rise: -1.1 }, shadow: true });
    d.muzzle.set(0, 1.2, 2.3); d.muzzleParent = 'head';
    d.crown = v3(0, Y + 0.6, -0.15); d.crownParent = 'head';
    d.height = c.bodyTop + 4.6; d.footprint = 1.8;
  },
  // Spring Plate: the counterweight that drives the plate on the road. A stone in an iron cage hangs high on a great beam; when the plate goes off it
  // comes down, the other end flies up and tears at the chain. A winch hauls the weight up again.
  spring(c) {
    const b = c.base, s = c.el, d = c.d;
    const y0 = foundation(c, 1.8, 4), h = 0.4, top = y0 + h, W = 2.7;
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      stoneWall(b, T(Math.sin(a) * W / 2, y0, Math.cos(a) * W / 2, 0, a), { len: W, h, thick: 0.45, courses: 1, stone: s.stone, stone2: s.stone2, faces: 1 });
      b.add(chamferBox(0.42, h + 0.2, 0.42, 0.08), T(Math.sin(a + Math.PI / 4) * W * 0.7, y0 + h / 2, Math.cos(a + Math.PI / 4) * W * 0.7, 0, a), ironP);
    }
    b.add(chamferBox(W + 0.2, 0.14, W + 0.2, 0.05), T(0, top + 0.07, 0), stoneP(s, true));
    c.bodyR = 1.35; c.bodyTop = top + 0.12;
    d.headPos.set(0, top + 0.14, 0); d.headScale = 0.9;
    const H = c.head!, Y = 3.5;
    H.add(cyl(1.5, 1.6, 0.14, 24), T(0, 0.07, 0), tableP);
    bands(H, 1.55, 0.12, trimP(s), 18);
    // two trestles of heavy timber, braced, with the axle in iron shoes on top
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        H.add(chamferBox(0.32, 3.7, 0.34, 0.05), T(sx * 0.98, Y / 2, sz * 0.62, sz * -0.32, 0, sx * 0.04), woodP);
        H.add(chamferBox(0.42, 0.2, 0.44, 0.04), T(sx * 1.02, 0.5, sz * 1.02, sz * -0.32), ironHiP);
        H.add(chamferBox(0.4, 0.18, 0.42, 0.04), T(sx * 0.99, 2.0, sz * 0.56, sz * -0.32), ironP);
      }
      H.add(chamferBox(0.22, 0.26, 1.6, 0.04), T(sx * 1.0, 1.3, 0), woodDkP);
      H.add(chamferBox(0.46, 0.56, 0.62, 0.08), T(sx * 0.94, Y, 0), ironP);
      H.add(cyl(0.24, 0.24, 0.2, 12), T(sx * 1.2, Y, 0, 0, 0, Math.PI / 2), trimP(s));
    }
    H.add(cyl(0.13, 0.13, 2.5, 10), T(0, Y, 0, 0, 0, Math.PI / 2), ironHiP);
    H.add(chamferBox(1.9, 0.26, 0.28, 0.05), T(0, 0.75, -1.02), woodDkP);
    // the block the chain runs under, at the edge towards the road
    for (const sx of [-1, 1]) H.add(chamferBox(0.18, 0.7, 0.6, 0.05), T(sx * 0.34, 0.35, 2.05), ironP);
    H.add(chamferBox(0.9, 0.24, 1.5, 0.05), T(0, 0.1, 1.6), woodDkP);
    H.add(cyl(0.26, 0.26, 0.4, 12), T(0, 0.52, 2.1, 0, 0, Math.PI / 2), ironHiP);
    c.headR = 1.4; c.headTop = Y + 0.5; c.headFront = 1.2; c.pitch = null; c.recoil = null;
    // the beam with its weight, cocked: weight up, nose down
    const g = new GeoBuilder(c.seed + 91); g.aoBase = -100;
    const big = 1 + 0.16 * Math.min(2, c.count('giant'));
    g.add(chamferBox(0.5, 0.56, 4.5, 0.08), T(0, 0, 0.35), woodP);
    for (const z of [-1.6, -0.5, 0.5, 1.5, 2.35]) g.add(chamferBox(0.6, 0.66, 0.2, 0.04), T(0, 0, z), z === 2.35 ? trimP(s) : ironP);
    g.add(chamferBox(0.36, 0.3, 0.5, 0.05), T(0, -0.05, 2.7), ironHiP);
    g.push(T(0, -0.12, -2.35, 0, 0, 0, big));
    g.add(chamferBox(1.36, 1.24, 1.16, 0.16), T(0, 0, 0), stoneP(s));
    for (const sx of [-1, 1]) { g.add(chamferBox(0.14, 1.36, 1.28, 0.03), T(sx * 0.42, 0, 0), ironP); glyph(g, T(sx * 0.7, 0, 0, 0, sx * Math.PI / 2), 0.36, c.seed + 5 + sx, runeP(s, 1.2)); }
    for (const y of [-1, 1]) g.add(chamferBox(1.5, 0.14, 1.28, 0.03), T(0, y * 0.5, 0), ironHiP);
    glyph(g, T(0, 0, -0.61, 0, Math.PI), 0.4, c.seed + 9, runeP(s, 1.3));
    g.pop();
    d.parts.push({ geo: g.build(), parent: 'head', pos: v3(0, Y, 0), anim: { kind: 'swing', rise: 0.5, amp: -0.52 }, shadow: true });
    const rope = new GeoBuilder(c.seed + 92); rope.aoBase = -100;
    for (const sx of [-1, 1]) rope.add(cyl(0.05, 0.05, 1, 6), T(sx * 0.09, 0.5, 0), { c: 0x8d8474, r: 0.8, m: 0.2 });
    d.parts.push({ geo: rope.build(), parent: 'head', pos: v3(0, 0.55, 2.3), anim: { kind: 'draw', rise: 1.5, amp: 4.05 } });
    const w = new GeoBuilder(c.seed + 93); w.aoBase = -100;
    w.add(cyl(0.3, 0.3, 1.4, 12), T(0, 0, 0, 0, 0, Math.PI / 2), woodP);
    for (let k = -4; k <= 4; k++) w.add(torus(0.33, 0.05, 5, 14), T(k * 0.12, 0, 0, 0, Math.PI / 2, 0), k % 2 ? ironP : ironHiP);
    for (const sx of [-1, 1]) w.add(cog(0.55, 12, 0.1), T(sx * 0.8, 0, 0, 0, Math.PI / 2), trimP(s));
    d.parts.push({ geo: w.build(), parent: 'head', pos: v3(0, 1.0, -0.1), anim: { kind: 'spin', axis: v3(1, 0, 0), speed: 0, fire: -8, wind: 3 }, shadow: true });
    for (const sx of [-1, 1]) H.add(crystal(0.12, 0.5), T(sx * 0.94, Y + 0.24, 0), cryP(s, 0.9));
    d.muzzle.set(0, 0.6, 2.2); d.muzzleParent = 'head';
    d.crown = v3(0, Y + 0.7, 0); d.crownParent = 'head';
    d.height = c.bodyTop + 4.6; d.footprint = 1.8;
  },
  // Wrecking Ball: a tall mast of four raking timbers on a turntable, with the winch at its foot and a stone counterweight behind.
  // The boom over the road, the chain and the ball are drawn by render/fx/wrecker.ts from the head of the mast (MAST).
  wrecker(c) {
    const b = c.base, s = c.el, d = c.d;
    const y0 = foundation(c, 1.75, 8), h = 0.7, top = y0 + h;
    stoneRing(b, { r: 1.72, rTop: 1.55, y0, h, courses: 2, blocks: 12, stone: s.stone, stone2: s.stone2, rough: s.stoneRough, sides: 8 });
    b.add(cyl(1.6, 1.66, 0.16, 16), T(0, top + 0.05, 0), stoneP(s, true));
    c.bodyR = 1.5; c.bodyTop = top + 0.12;
    d.headPos.set(0, top + 0.13, 0); d.headScale = 1;
    const H = c.head!, Y = MAST - top - 0.13;
    H.add(cyl(1.42, 1.5, 0.16, 24), T(0, 0.08, 0), tableP);
    bands(H, 1.46, 0.13, trimP(s), 16);
    // four legs that lean together towards the head
    const leg = Y + 0.1, foot = 1.0, tip = 0.3, lean = Math.atan2(foot - tip, leg);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const m = new THREE.Matrix4().makeTranslation(sx * (foot + tip) / 2, leg / 2, sz * (foot + tip) / 2).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-sz * lean, 0, sx * lean)));
      H.add(chamferBox(0.34, leg + 0.1, 0.34, 0.05), m, paleP);
      H.add(chamferBox(0.5, 0.36, 0.5, 0.05), T(sx * (foot - 0.02), 0.3, sz * (foot - 0.02)), ironHiP);
    }
    for (let k = 1; k <= 4; k++) { // the ledgers and braces between them
      const y = (Y * k) / 4.7, w = foot - (foot - tip) * (y / leg), up = Y / 4.7;
      for (let q = 0; q < 4; q++) {
        const a = q * Math.PI / 2, at = T(Math.sin(a) * w, y, Math.cos(a) * w, 0, a);
        H.add(chamferBox(w * 2 + 0.3, 0.2, 0.18, 0.03), at, paleDkP);
        if (k < 4) H.add(box(0.1, Math.hypot(up, w * 1.7), 0.08), T(Math.sin(a) * w * 0.96, y + up / 2, Math.cos(a) * w * 0.96, 0, a, (q % 2 ? 1 : -1) * Math.atan2(w * 1.7, up)), ironP);
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) H.add(chamferBox(0.44, 0.2, 0.44, 0.04), T(sx * w, y, sz * w), ironP);
    }
    // the head: iron cap, king post for the stays, and the short arm with the counterweight
    H.add(chamferBox(1.0, 0.5, 1.1, 0.1), T(0, Y, 0), ironHiP);
    H.add(chamferBox(0.36, 2.5, 0.36, 0.06), T(0, Y + 1.2, 0), paleP);
    H.add(cyl(0.3, 0.3, 0.24, 10), T(0, Y + 2.35, 0), trimP(s));
    H.add(crystal(0.2, 0.75), T(0, Y + 2.8, 0), cryP(s));
    for (const sx of [-1, 1]) H.add(chamferBox(0.2, 0.4, 3.1, 0.05), T(sx * 0.26, Y + 0.02, -1.75, 0.06), paleP);
    const big = 1 + 0.14 * Math.min(2, c.count('giant'));
    H.push(T(0, Y - 0.7, -2.85, 0, 0, 0, big));
    H.add(chamferBox(1.3, 1.2, 1.0, 0.14), T(0, 0, 0), stoneP(s));
    for (const sx of [-1, 1]) { H.add(chamferBox(0.14, 1.5, 1.12, 0.03), T(sx * 0.42, 0.1, 0), ironP); glyph(H, T(sx * 0.67, 0, 0, 0, sx * Math.PI / 2), 0.36, c.seed + 5 + sx, runeP(s, 1.2)); }
    glyph(H, T(0, 0, -0.53, 0, Math.PI), 0.42, c.seed + 9, runeP(s, 1.3));
    H.pop();
    for (const sx of [-1, 1]) { const l = Math.hypot(2.75, 2.2); H.add(cyl(0.05, 0.05, l, 5), T(sx * 0.2, Y + 1.22, -1.4, Math.atan2(2.75, 2.2)), ironP); }
    // the winch at the foot
    for (const sx of [-1, 1]) H.add(chamferBox(0.2, 1.1, 0.5, 0.05), T(sx * 0.62, 0.65, 1.25), paleDkP);
    c.headR = 1.4; c.headTop = Y + 2.4; c.headFront = 1.2; c.pitch = null; c.recoil = null;
    const w = new GeoBuilder(c.seed + 93); w.aoBase = -100;
    w.add(cyl(0.3, 0.3, 1.2, 12), T(0, 0, 0, 0, 0, Math.PI / 2), paleP);
    for (let k = -3; k <= 3; k++) w.add(torus(0.33, 0.055, 5, 14), T(k * 0.13, 0, 0, 0, Math.PI / 2, 0), k % 2 ? ironP : ironHiP);
    for (const sx of [-1, 1]) w.add(cog(0.55, 12, 0.1), T(sx * 0.8, 0, 0, 0, Math.PI / 2), trimP(s));
    d.parts.push({ geo: w.build(), parent: 'head', pos: v3(0, 1.1, 1.25), anim: { kind: 'spin', axis: v3(1, 0, 0), speed: 0.7, fire: 4 }, shadow: true });
    d.muzzle.set(0, Y, 1.0); d.muzzleParent = 'head';
    d.crown = v3(0, Y + 3.2, 0); d.crownParent = 'head';
    d.height = MAST + 3; d.footprint = 1.8;
  },
  // Harpoon Gun: a round keep under one long steel launcher with the barbed harpoon lying ready in it. Two recoil
  // cylinders, a chain winch behind, a sight on the shoulder: a single heavy barrel where the Gatling has six short ones.
  harpoon(c) {
    const b = c.base, s = c.el, d = c.d;
    const y0 = foundation(c, 1.6);
    const h = 1.7 + lift(c), top = y0 + h;
    if (!kitBody(c, 'tower_base', y0, h + 0.4, 3.3, 0.12)) {
      stoneRing(b, { r: 1.42, rTop: 1.3, y0, h, courses: Math.round(h * 2.6), blocks: 11, stone: s.stone, stone2: s.stone2, rough: s.stoneRough });
      crenelRing(b, { r: 1.55, y: top + 0.1, count: 8, mh: 0.3, thick: 0.28, stone: s.stone, stone2: s.stone2 });
    }
    bands(b, 1.36, y0 + h * 0.42, trimP(s), 14);
    // buttresses of riveted iron carry the kick into the ground
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      b.add(chamferBox(0.24, h + 0.2, 0.3, 0.05), T(Math.sin(a) * 1.4, y0 + h * 0.5, Math.cos(a) * 1.4, 0, a), ironP);
      b.add(chamferBox(0.34, 0.16, 0.5, 0.04), T(Math.sin(a) * 1.42, top + 0.05, Math.cos(a) * 1.42, 0, a), trimP(s));
    }
    b.add(cyl(1.35, 1.35, 0.1, 20), T(0, top + 0.33, 0), ironHiP);
    c.bodyR = 1.4; c.bodyTop = top + 0.3;
    d.headPos.set(0, top + 0.4, 0);
    const H = c.head!, P = c.pitch!, R = c.recoil!, L = barrelLength(MUZZLE.harpoon!, c.r.mods), Y = MUZZLE.harpoon!.tipY;
    // turntable and two tall trunnion plates
    H.add(cyl(1.02, 1.1, 0.18, 20), T(0, 0.09, 0), tableP);
    bands(H, 1.06, 0.17, gunTrimP(s), 16);
    for (const sx of [-1, 1]) {
      H.add(chamferBox(0.16, 0.95, 0.85, 0.06), T(sx * 0.56, 0.6, 0), ironHiP);
      H.add(chamferBox(0.12, 0.7, 0.3, 0.04), T(sx * 0.58, 0.45, -0.52, 0.5), ironP);
      H.add(cyl(0.2, 0.2, 0.14, 12), T(sx * 0.68, 0.8, 0, 0, 0, Math.PI / 2), gunTrimP(s));
    }
    c.headR = 0.85; c.headTop = 1.0; c.headFront = 0.6;
    d.pitchPos.set(0, 0.8, 0);
    P.add(cyl(0.11, 0.11, 1.2, 8), T(0, 0, 0, 0, 0, Math.PI / 2), ironP);
    // cradle the launcher slides in, with the two recoil cylinders
    P.add(chamferBox(0.62, 0.16, 1.7, 0.05), T(0, Y - 0.38, 0.15), ironP);
    for (const sx of [-1, 1]) {
      tube(P, 0.13, 0.13, -0.55, 0.75, Y - 0.12, gunP, 10, sx * 0.4);
      tube(P, 0.15, 0.15, 0.7, 0.8, Y - 0.12, gunTrimP(s), 10, sx * 0.4);
      tube(R, 0.06, 0.06, 0.6, 1.35, Y - 0.12, steelP, 8, sx * 0.4); // the rods run out with the barrel
    }
    // launcher: breech, heavy sleeve, an open jaw whose four fingers hold the harpoon
    const jaw = L - 1.45;
    R.add(chamferBox(0.62, 0.6, 0.8, 0.1), T(0, Y, -0.45), gunP);
    R.add(chamferBox(0.68, 0.14, 0.5, 0.04), T(0, Y + 0.27, -0.45), gunTrimP(s));
    tube(R, 0.31, 0.27, -0.1, jaw - 0.35, Y, { ...steelP, h: 0.5 }, 12);
    for (let z = 0.25; z < jaw - 0.5; z += 0.5) tube(R, 0.34, 0.34, z, z + 0.1, Y, gunTrimP(s), 12);
    tube(R, 0.3, 0.4, jaw - 0.4, jaw - 0.05, Y, gunP, 12);
    tube(R, 0.41, 0.41, jaw - 0.08, jaw + 0.02, Y, gunTrimP(s), 12);
    tube(R, 0.24, 0.24, jaw, jaw + 0.03, Y, cryP(s, 0.9), 12);
    for (const [fx, fy] of [[0, 0.33], [0, -0.33], [0.33, 0], [-0.33, 0]]) R.add(chamferBox(0.09, 0.09, 0.42, 0.02), T(fx, Y + fy, jaw + 0.16), gunP);
    // charge vessel on the breech, and the sight on the left shoulder
    P.add(crystal(0.17, 0.5), T(0, Y + 0.38, -0.55), cryP(s));
    R.add(chamferBox(0.1, 0.34, 0.14, 0.02), T(-0.3, Y + 0.4, 0.05), ironP);
    scope(R, s, -0.32, Y + 0.62, 0.05, 1.0, 0.13);
    // the harpoon: shaft, two rows of swept barbs, a four-edged head whose point is the muzzle of the contract
    const g = new GeoBuilder(c.seed + 95); g.aoBase = -100;
    harpoonShape(g, s, 0, L, L - 0.4);
    d.parts.push({ geo: g.build(), parent: 'recoil', pos: v3(0, Y, 0), anim: { kind: 'load', amp: 1.3 }, shadow: true });
    // winch: a drum of chain between two cogs, turning while the next harpoon is drawn back
    const w = new GeoBuilder(c.seed + 96); w.aoBase = -100;
    w.add(cyl(0.3, 0.3, 0.8, 12), T(0, 0, 0, 0, 0, Math.PI / 2), ironP);
    for (let k = -3; k <= 3; k++) w.add(torus(0.33, 0.05, 5, 14), T(k * 0.1, 0, 0, 0, Math.PI / 2, 0), k % 2 ? steelP : ironHiP);
    for (const sx of [-1, 1]) w.add(cog(0.5, 12, 0.1), T(sx * 0.46, 0, 0, 0, Math.PI / 2), gunTrimP(s));
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; w.add(cyl(0.035, 0.035, 0.34, 6), T(0.62, Math.sin(a) * 0.3, Math.cos(a) * 0.3, 0, 0, Math.PI / 2), { c: GOLD, r: 0.4, m: 0.45 }); }
    d.parts.push({ geo: w.build(), parent: 'pitch', pos: v3(0, Y - 0.12, -1.25), anim: { kind: 'spin', axis: v3(1, 0, 0), speed: 0, fire: 0, wind: 7 }, shadow: true });
    for (const sx of [-1, 1]) P.add(chamferBox(0.08, 0.3, 0.95, 0.03), T(sx * 0.36, Y - 0.16, -0.95), ironP);
    d.muzzle.set(0, Y, L);
    d.crown = v3(0, Y + 0.6, -0.55); d.crownParent = 'pitch';
    d.recoilDist = 0.6;
    d.vents.push(v3(1, c.bodyTop + 0.7, 0), v3(-1, c.bodyTop + 0.7, 0));
    d.headScale = 1.1;
    d.height = c.bodyTop + 2.2;
  },

  cannon(c) {
    const b = c.base, s = c.el, d = c.d;
    const y0 = foundation(c, 1.6, 4);
    const h = 1.35 + lift(c);
    const W = 2.35;
    const kitted = kitBody(c, 'tower_b', y0, h + 0.75, 3.0, 0.1);
    for (let i = 0; i < 4 && !kitted; i++) {
      const a = i * Math.PI / 2;
      b.push(T(Math.sin(a) * W / 2, y0, Math.cos(a) * W / 2, 0, a));
      stoneWall(b, T(0, 0, 0, -0.07), { len: W, h, thick: 0.5, courses: 4, stone: s.stone, stone2: s.stone2, faces: 1 });
      b.pop();
    }
    // corner quoins
    for (let i = 0; i < 4 && !kitted; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      for (let k = 0; k < 4; k++) {
        const big = k % 2 === 0;
        b.add(chamferBox(big ? 0.62 : 0.45, h / 4 * 0.92, big ? 0.45 : 0.62, 0.06), T(Math.sin(a) * W * 0.69, y0 + (k + 0.5) * h / 4, Math.cos(a) * W * 0.69, 0, a), { c: s.stone2, r: s.stoneRough, j: 0.12 });
      }
    }
    const top = y0 + h;
    b.add(chamferBox(W + 0.5, 0.2, W + 0.5, 0.06), T(0, top + 0.1, 0), stoneP(s));
    // plank floor + orb pile
    for (let i = -4; i <= 4; i++) b.add(box(0.27, 0.05, W + 0.2), T(i * 0.29, top + 0.22, 0), c.rnd() < 0.5 ? woodP : woodDkP);
    const pile = [[0, 0, 0], [0.34, 0, 0], [0.17, 0, 0.3], [0.17, 0.27, 0.1]];
    for (const [px, py, pz] of pile) b.add(sphere(0.19, 1), T(-1.05 + px, top + 0.44 + py, 0.75 + pz), { c: IRON, r: 0.5, m: 0.8, e: 0, smooth: true });
    b.add(sphere(0.2, 1), T(-0.9, top + 0.72, 0.85), { ...cryP(s, 0.6), smooth: true });
    // low parapet blocks on the corners
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      b.add(chamferBox(0.5, 0.45, 0.5, 0.06), T(Math.sin(a) * 1.55, top + 0.42, Math.cos(a) * 1.55, 0, a), stoneP(s, true));
    }
    c.bodyR = 1.35; c.bodyTop = top + 0.2;
    d.headPos.set(0, top + 0.25, 0);
    const H = c.head!;
    H.add(cyl(0.95, 1.0, 0.14, 20), T(0, 0.07, 0), tableP);
    H.add(torus(0.97, 0.05, 4, 24), T(0, 0.14, 0, Math.PI / 2), ironP);
    for (const sx of [-1, 1]) {
      // cradle cheek: timber with iron straps
      H.add(chamferBox(0.2, 0.75, 1.25, 0.05), T(sx * 0.62, 0.5, 0), woodP);
      H.add(chamferBox(0.22, 0.4, 0.5, 0.05), T(sx * 0.62, 0.95, 0), woodP);
      H.add(box(0.24, 0.08, 1.27), T(sx * 0.62, 0.25, 0), ironP);
      H.add(box(0.24, 0.8, 0.08), T(sx * 0.62, 0.55, 0.45), ironP);
      H.add(cyl(0.12, 0.12, 0.26, 10), T(sx * 0.62, 1.05, 0, 0, 0, Math.PI / 2), gunTrimP(s));
    }
    c.headR = 0.8; c.headTop = 1.2; c.headFront = 0.7;
    d.pitchPos.set(0, 1.05, 0);
    d.pitchBias = 0.55; d.pitchMin = 0.25; d.pitchMax = 1.2;
    const R = c.recoil!;
    // mortar barrel, lathe along +z
    R.add(lathe([[0, -0.55], [0.32, -0.55], [0.46, -0.42], [0.5, -0.15], [0.46, 0.25], [0.4, 0.6], [0.44, 0.7], [0.5, 0.82], [0.5, 0.9], [0.36, 0.92], [0.33, 0.5], [0.0, 0.45]], 16), T(0, 0, 0, Math.PI / 2), { ...brassP, h: 0.8 });
    for (const z of [-0.2, 0.25, 0.68]) R.add(torus(z > 0.5 ? 0.46 : 0.49, 0.045, 5, 18), T(0, 0, z), gunTrimP(s));
    R.add(cyl(0.08, 0.08, 1.1, 8), T(0, 0, 0, 0, 0, Math.PI / 2), ironP);
    const orb = new GeoBuilder(c.seed + 97); orb.aoBase = -100;
    orb.add(sphere(0.33, 2), T(0, 0, 0), { ...cryP(s, 1.2), smooth: true });
    d.parts.push({ geo: orb.build(), parent: 'recoil', pos: v3(0, 0, 0.66), anim: { kind: 'load', amp: 0.7 }, shadow: false });
    glyph(R, T(0, 0.48, 0.1, -Math.PI / 2 + 0.25), 0.3, c.seed, runeP(s));
    d.muzzle.set(0, 0, 0.95);
    d.recoilDist = 0.95; d.creep = true;
    d.vents.push(v3(0, c.bodyTop + 1.5, 0));
    d.height = c.bodyTop + 2.2;
  },

  beam(c) {
    const b = c.base, s = c.el, d = c.d;
    const y0 = foundation(c, 1.4);
    const h = 4.2 + lift(c);
    stoneRing(b, { r: 1.02, rTop: 0.78, y0, h, courses: Math.round(h * 3.1), blocks: 8, sides: 8, depth: 0.3, stone: s.stone, stone2: s.stone2, rough: s.stoneRough });
    // gothic buttresses
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 8;
      b.push(T(0, y0, 0, 0, a));
      const steps = 4;
      for (let k = 0; k < steps; k++) {
        const hh = h * 0.62 / steps;
        const out = 0.55 * (1 - k / steps) + 0.18;
        b.add(chamferBox(0.32, hh * 0.98, out, 0.05), T(0, hh * (k + 0.5), 0.9 - k * 0.07 + out / 2 - 0.1), stoneP(s, k % 2 === 1));
        b.add(chamferBox(0.36, 0.08, out + 0.08, 0.03), T(0, hh * (k + 1), 0.9 - k * 0.07 + out / 2 - 0.08, -0.35), stoneP(s));
      }
      b.add(cone(0.16, 0.6, 4), T(0, h * 0.62 + 0.3, 0.95 - 0.3, 0, Math.PI / 4), stoneP(s, true));
      b.pop();
    }
    for (let i = 0; i < 4; i++) {
      slit(b, 0.98 - 0.05, y0 + h * 0.32, i * Math.PI / 2, 0.6, 0.16, { c: s.crystal, r: 0.3, e: 1.4, ec: s.glow }, s.stone2);
      slit(b, 0.86 - 0.05, y0 + h * 0.72, i * Math.PI / 2 + Math.PI / 4, 0.5, 0.13, { c: s.crystal, r: 0.3, e: 1.4, ec: s.glow }, s.stone2);
    }
    const top = y0 + h;
    corbelRing(b, { r: 0.82, y: top + 0.05, count: 12, size: 0.2, stone: s.stone2 });
    b.add(cyl(1.08, 0.86, 0.22, 8), T(0, top + 0.18, 0, 0, Math.PI / 8), stoneP(s));
    // lantern: 4 pinnacles carrying a tall shingled spire roof
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      const px = Math.sin(a) * 0.9, pz = Math.cos(a) * 0.9;
      b.add(chamferBox(0.2, 1.7, 0.2, 0.04), T(px, top + 1.15, pz, 0, a), stoneP(s, true));
      b.add(chamferBox(0.28, 0.16, 0.28, 0.04), T(px, top + 0.36, pz, 0, a), stoneP(s));
      b.add(crystal(0.05, 0.25, 4), T(Math.sin(a) * 1.08, top + 1.8, Math.cos(a) * 1.08), cryP(s, 0.8));
    }
    b.add(cyl(1.22, 1.15, 0.16, 8), T(0, top + 2.05, 0, 0, Math.PI / 8), trimP(s));
    shingleRoof(b, T(0, top + 2.12, 0, 0, Math.PI / 8), { r: 1.15, h: 2.4, rows: 8, seg: 8, color: s.roof, color2: s.roof2, rough: 0.8, flashing: s.trim });
    b.add(cyl(0.05, 0.05, 0.8, 6), T(0, top + 4.7, 0), trimP(s));
    b.add(crystal(0.12, 0.55, 6), T(0, top + 4.6, 0), cryP(s, 1.2));
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      b.add(chamferBox(0.22, 0.5, 0.3, 0.04), T(Math.sin(a) * 0.95, top + 2.45, Math.cos(a) * 0.95, -0.4, a), { c: s.roof2, r: 0.7 });
      b.add(cone(0.18, 0.45, 4), T(Math.sin(a) * 1.0, top + 2.75, Math.cos(a) * 1.0, 0, a + Math.PI / 4), { c: s.roof, r: 0.7 });
    }
    c.bodyR = 0.86; c.bodyTop = top + 0.29;
    d.headPos.set(0, top + 0.3, 0);
    const H = c.head!;
    H.add(cyl(0.48, 0.55, 0.14, 16), T(0, 0.07, 0), trimP(s));
    for (const sx of [-1, 1]) {
      H.add(chamferBox(0.1, 1.0, 0.16, 0.03), T(sx * 0.52, 0.6, 0), trimP(s));
      H.add(sphere(0.08, 0), T(sx * 0.52, 1.13, 0), trimP(s));
    }
    c.headR = 0.55; c.headTop = 1.15; c.headFront = 0.3;
    d.pitchPos.set(0, 0.85, 0);
    d.pitchMin = -0.7; d.pitchMax = 0.5;
    const R = c.recoil!;
    R.add(torus(0.42, 0.06, 6, 24), T(0, 0, 0.05), trimP(s));
    R.add(torus(0.36, 0.025, 4, 24), T(0, 0, 0.12), ironP);
    R.add(sphere(0.36, 2), T(0, 0, 0.08, 0, 0, 0, 1, 1, 0.32), { c: s.crystal, r: 0.1, e: s.glowI * 0.9, ec: s.glow, smooth: true });
    R.add(cyl(0.04, 0.04, 0.95, 6), T(0, 0, 0, 0, 0, Math.PI / 2), trimP(s));
    // prism cluster behind the lens, pointing forward
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      R.add(crystal(0.07, 0.42, 6), T(Math.cos(a) * 0.17, Math.sin(a) * 0.17, -0.45, Math.PI / 2 + 0.25 * Math.sin(a), 0, -0.25 * Math.cos(a)), cryP(s, 0.9));
    }
    R.add(crystal(0.11, 0.55, 6), T(0, 0, -0.55, Math.PI / 2), cryP(s, 1.1));
    // focusing prongs
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
      R.add(cone(0.04, 0.5, 4), T(Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0.3, Math.PI / 2 - 0.3 * Math.sin(a), 0, 0.3 * Math.cos(a)), trimP(s));
    }
    d.muzzle.set(0, 0, 0.35);
    d.recoilDist = 0.05;
    // small prisms orbiting the lantern
    const orb = new GeoBuilder(c.seed + 7); orb.aoBase = -100;
    for (let i = 0; i < 3; i++) { const a = i * 2.094; orb.add(octa(0.12), T(Math.sin(a) * 1.45, Math.sin(a * 2) * 0.1, Math.cos(a) * 1.45, 0, 0, 0, 1, 1.8, 1), cryP(s, 1)); }
    d.parts.push({ geo: orb.build(), parent: 'root', pos: v3(0, top + 1.2, 0), anim: { kind: 'spin', axis: v3(0, 1, 0), speed: 0.8, fire: 2 } });
    d.vents.push(v3(0, top + 0.5, 0));
    d.height = top + 5;
  },

  arc(c) {
    const b = c.base, s = c.el, d = c.d;
    const y0 = foundation(c, 1.5, 0);
    const h = 1.15 + lift(c);
    const top = y0 + h;
    if (!kitBody(c, 'tower_base', y0, h + 0.5, 2.8, 0.1)) {
      stoneRing(b, { r: 1.25, rTop: 1.15, y0, h, courses: Math.max(4, Math.round(h * 3.4)), blocks: 14, stone: s.stone, stone2: s.stone2, rough: s.stoneRough });
    }
    b.add(cyl(1.3, 1.2, 0.16, 20), T(0, top + 0.08, 0), stoneP(s));
    const copper: Paint = { c: 0xc0703a, r: 0.3, m: 1, h: 0.5 };
    const ceramic: Paint = { c: 0xd9d0bd, r: 0.4, j: 0.04 };
    // central column with insulators and coil stack
    const colTop = top + 3.3;
    b.add(cyl(0.2, 0.28, colTop - top, 10), T(0, (top + colTop) / 2, 0), ironP);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      b.add(chamferBox(0.12, 2.0, 0.12, 0.03), T(Math.sin(a) * 0.62, top + 0.9, Math.cos(a) * 0.62, Math.cos(a) * -0.33, 0, Math.sin(a) * 0.33), ironP);
      b.add(chamferBox(0.36, 0.22, 0.36, 0.04), T(Math.sin(a) * 0.95, top + 0.25, Math.cos(a) * 0.95, 0, a), stoneP(s, true));
    }
    for (let i = 0; i < 7; i++) {
      const y = top + 0.45 + i * 0.38;
      const rr = 0.85 - i * 0.07;
      for (let k = 0; k < 3; k++) b.add(cyl(0.3 - k * 0.04, 0.3 - k * 0.04, 0.04, 12), T(0, y - 0.1 + k * 0.05, 0), ceramic);
      b.add(torus(rr, 0.07, 6, 26), T(0, y + 0.06, 0, Math.PI / 2), copper);
      b.add(torus(rr * 0.8, 0.03, 4, 22), T(0, y + 0.06, 0, Math.PI / 2), { c: s.crystal, r: 0.2, e: 1.0, ec: s.glow });
    }
    // coil wraps on the column
    for (let i = 0; i < 14; i++) b.add(torus(0.25, 0.03, 4, 12), T(0, top + 0.4 + i * 0.19, 0, Math.PI / 2 + 0.12, 0, 0.08 * (i % 2 ? 1 : -1)), { c: 0xb8733a, r: 0.35, m: 1 });
    c.bodyR = 1.2; c.bodyTop = top + 0.16;
    d.headPos.set(0, colTop, 0);
    const H = c.head!;
    H.add(torus(0.55, 0.2, 10, 24), T(0, 0.15, 0, Math.PI / 2), { c: 0xd08a4a, r: 0.22, m: 1, h: 0.6, smooth: true });
    H.add(sphere(0.3, 2), T(0, 0.3, 0), { ...cryP(s, 1.2), smooth: true });
    H.add(cyl(0.12, 0.2, 0.3, 8), T(0, -0.1, 0), ironP);
    // discharge prong (forward)
    H.add(chamferBox(0.12, 0.12, 0.9, 0.03), T(0, 0.15, 0.7), ironHiP);
    for (const sx of [-1, 1]) H.add(cone(0.05, 0.45, 6), T(sx * 0.12, 0.15, 1.25, Math.PI / 2, 0, -sx * 0.35), copper);
    H.add(sphere(0.1, 1), T(0, 0.15, 1.15), { ...cryP(s, 1.4), smooth: true });
    c.headR = 0.7; c.headTop = 0.55; c.headFront = 1.0;
    d.pitch = null; c.pitch = null; c.recoil = null;
    d.muzzle.set(0, 0.15, 1.3); d.muzzleParent = 'head';
    d.crown = v3(0, 0.3, 0); d.crownParent = 'head';
    // floating charge balls
    const fb = new GeoBuilder(c.seed + 5); fb.aoBase = -100;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      fb.add(sphere(0.17, 1), T(Math.sin(a) * 1.05, Math.sin(a * 3) * 0.15, Math.cos(a) * 1.05), { c: 0xc0703a, r: 0.25, m: 1, smooth: true });
      fb.add(torus(0.2, 0.025, 4, 14), T(Math.sin(a) * 1.05, Math.sin(a * 3) * 0.15, Math.cos(a) * 1.05, Math.PI / 2), { c: s.crystal, e: s.glowI, ec: s.glow, r: 0.2 });
    }
    d.parts.push({ geo: fb.build(), parent: 'root', pos: v3(0, colTop - 0.4, 0), anim: { kind: 'spin', axis: v3(0, 1, 0), speed: 1.2, fire: 6 } });
    d.emitters.push({ pos: v3(0, colTop + 0.3, 0), kind: 'spark', rate: 3, color: s.glow });
    d.vents.push(v3(0, top + 1.5, 0));
    d.height = colTop + 0.8;
  },

  nova(c) {
    const b = c.base, s = c.el, d = c.d;
    let y = foundation(c, 1.55, 4);
    // stepped dais
    for (let i = 0; i < 2; i++) {
      const w = 1.7 - i * 0.35;
      b.add(chamferBox(w * 1.414, 0.3, w * 1.414, 0.05), T(0, y + 0.15, 0, 0, Math.PI / 4), stoneP(s, i % 2 === 0));
      y += 0.3;
    }
    const L = lift(c) * 1.1;
    // obelisk: three monolith segments with bronze collars
    const segs = [[0.62, 0.55, 1.8 + L * 0.4], [0.53, 0.45, 1.7 + L * 0.3], [0.44, 0.36, 1.6 + L * 0.3]];
    let yy = y;
    for (let i = 0; i < segs.length; i++) {
      const [rb, rt, sh] = segs[i];
      // dressed ashlar courses, tapering
      const nc = Math.max(3, Math.round(sh / 0.42));
      b.add(cyl(rt * 1.414 - 0.06, rb * 1.414 - 0.06, sh, 4), T(0, yy + sh / 2, 0, 0, Math.PI / 4), { c: s.stone2, r: 0.95, j: 0.02 });
      for (let k = 0; k < nc; k++) {
        const t0 = (k + 0.5) / nc;
        const w = (rb + (rt - rb) * t0) * 2;
        const chh = sh / nc;
        b.add(chamferBox(w * (0.99 + c.rnd() * 0.02), chh * 0.92, w * (0.99 + c.rnd() * 0.02), 0.05), T(0, yy + chh * (k + 0.5), 0, 0, (c.rnd() - 0.5) * 0.02), { c: (k + i) % 2 ? s.stone : s.stone2, r: s.stoneRough * 0.9, j: 0.06 });
      }
      // inset panel + rune column on each face
      for (let f = 0; f < 4; f++) {
        const a = f * Math.PI / 2;
        const rm = (rb + rt) / 2;
        glyph(b, T(Math.sin(a) * (rm + 0.015), yy + sh * 0.5, Math.cos(a) * (rm + 0.015), 0, a), rm * 0.55, c.seed + i * 4 + f, runeP(s, 1.1));
      }
      yy += sh;
      if (i < segs.length - 1) {
        b.add(cyl(rt * 1.414 + 0.08, rt * 1.414 + 0.08, 0.14, 4), T(0, yy, 0, 0, Math.PI / 4), trimP(s));
        b.add(cyl(rt * 1.414 + 0.02, rt * 1.414 + 0.02, 0.06, 4), T(0, yy + 0.1, 0, 0, Math.PI / 4), { c: s.crystal, e: 1.5, ec: s.glow, r: 0.3 });
      }
    }
    // pyramidion crystal + gilded cap collar
    b.add(cyl(0.42, 0.36 * 1.414, 0.16, 4), T(0, yy + 0.08, 0, 0, Math.PI / 4), trimP(s));
    const hiL = c.level >= 7;
    b.add(crystal(hiL ? 0.55 : 0.42, hiL ? 1.7 : 1.25, 4, 0.55), T(0, yy + 0.16, 0, 0, Math.PI / 4), cryP(s, hiL ? 1.6 : 1.2));
    if (hiL) {
      // high tiers: the dais erupts in bright crystal — a faceted crystalline crown around the obelisk foot
      // and shard clusters climbing the lower monolith, so the tower reads luminous from above
      // (calmed: four grounded clusters on the dais corners, no climbing shards)
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        crystalCluster(b, T(Math.sin(a) * 0.95, y - 0.02, Math.cos(a) * 0.95, Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.3), 0.5, 3, { c: s.crystal, r: 0.12, e: s.glowI * 0.8, ec: s.glow, j: 0.12 }, c.seed + 300 + i);
      }
    }
    // corner guardian posts
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      const px = Math.sin(a) * 1.55, pz = Math.cos(a) * 1.55;
      b.add(chamferBox(0.3, 1.0, 0.3, 0.05), T(px, c.footTop + 0.5, pz, 0, a), stoneP(s, true));
      b.add(cyl(0.2, 0.15, 0.1, 4), T(px, c.footTop + 1.05, pz, 0, a), trimP(s));
      b.add(crystal(0.09, 0.4, 4), T(px, c.footTop + 1.1, pz, 0, a), cryP(s, 0.9));
    }
    c.bodyR = 0.6; c.bodyTop = y + 1.5;
    d.aims = false; c.head = null; c.pitch = null; c.recoil = null;
    d.muzzle.set(0, yy + 0.8, 0); d.muzzleParent = 'root';
    // floating rune rings
    for (let k = 0; k < 1; k++) {
      const rb2 = new GeoBuilder(c.seed + 20 + k); rb2.aoBase = -100;
      const rr = 1.05 - k * 0.22;
      rb2.add(torus(rr, 0.035, 4, 40), T(0, 0, 0, Math.PI / 2), trimP(s));
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        rb2.add(chamferBox(0.16, 0.22, 0.04, 0.02), T(Math.sin(a) * rr, 0, Math.cos(a) * rr, 0, a), stoneP(s, true));
        glyph(rb2, T(Math.sin(a) * (rr + 0.025), 0, Math.cos(a) * (rr + 0.025), 0, a), 0.15, c.seed + 50 + i + k * 8, runeP(s, 1.3));
      }
      d.parts.push({ geo: rb2.build(), parent: 'root', pos: v3(0, y + 1.2 + k * 1.6, 0), rot: new THREE.Euler(0.12 * (k ? -1 : 1), 0, 0.1), anim: { kind: 'spin', axis: v3(0, 1, 0), speed: k ? -0.7 : 0.5, fire: 4 } });
    }
    d.vents.push(v3(0, y + 2, 0));
    d.height = yy + 1.4;
  },

  mine(c) {
    const b = c.base, s = c.el, d = c.d;
    const y0 = foundation(c, 1.6, 4);
    const h = 0.9 + lift(c);
    const W = 2.3;
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      stoneWall(b, T(Math.sin(a) * W / 2, y0, Math.cos(a) * W / 2, 0, a), { len: W, h, thick: 0.45, courses: 3, stone: s.stone, stone2: s.stone2, faces: 1 });
    }
    const top = y0 + h;
    b.add(chamferBox(W + 0.35, 0.16, W + 0.35, 0.05), T(0, top + 0.08, 0), stoneP(s));
    for (let i = -4; i <= 4; i++) b.add(box(0.26, 0.05, W + 0.1), T(i * 0.27, top + 0.19, 0), c.rnd() < 0.5 ? woodP : woodDkP);
    // glyph-disc stacks
    for (const [px, pz, n] of [[-0.85, -0.8, 6], [0.85, -0.85, 4], [-0.9, 0.2, 3]] as const) {
      for (let k = 0; k < n; k++) {
        b.add(cyl(0.3, 0.3, 0.07, 14), T(px + (c.rnd() - 0.5) * 0.04, top + 0.25 + k * 0.08, pz, 0, c.rnd() * 3), { c: s.stone2, r: 0.7 });
        b.add(torus(0.3, 0.012, 3, 16), T(px, top + 0.25 + k * 0.08, pz, Math.PI / 2), { c: s.crystal, e: 1.6, ec: s.glow, r: 0.3 });
      }
      glyph(b, T(px, top + 0.26 + n * 0.08, pz, -Math.PI / 2), 0.36, c.seed + n, runeP(s, 1.2));
    }
    c.bodyR = 1.25; c.bodyTop = top + 0.2;
    d.headPos.set(0, top + 0.22, 0);
    // head: press frame
    const H = c.head!;
    H.add(chamferBox(1.5, 0.2, 0.9, 0.05), T(0, 0.1, 0.1), ironP);
    for (const sx of [-1, 1]) {
      H.add(chamferBox(0.26, 2.3, 0.3, 0.05), T(sx * 0.62, 1.25, 0.1), woodP);
      H.add(box(0.3, 0.08, 0.34), T(sx * 0.62, 0.5, 0.1), ironP);
      H.add(box(0.3, 0.08, 0.34), T(sx * 0.62, 1.8, 0.1), ironP);
      H.add(chamferBox(0.12, 0.9, 0.12, 0.03), T(sx * 0.42, 2.15, 0.1, 0, 0, sx * 0.9), woodDkP);
    }
    H.add(chamferBox(1.6, 0.32, 0.4, 0.05), T(0, 2.45, 0.1), woodP);
    H.add(box(1.64, 0.07, 0.44), T(0, 2.3, 0.1), ironP);
    H.add(cyl(0.18, 0.18, 0.2, 10), T(0, 2.45, 0.1, Math.PI / 2), trimP(s));
    for (const sz of [-1, 1]) H.add(chamferBox(1.9, 0.07, 0.62, 0.02), T(0, 2.82, 0.1 + sz * 0.24, sz * 0.62), { c: s.roof, r: 0.7, j: 0.1 });
    H.add(box(1.95, 0.08, 0.08), T(0, 2.97, 0.1), woodDkP);
    // anvil with the glyph being pressed
    H.add(chamferBox(0.6, 0.35, 0.5, 0.05), T(0, 0.38, 0.1), ironHiP);
    H.add(cyl(0.22, 0.22, 0.04, 14), T(0, 0.57, 0.1), { c: s.crystal, e: s.glowI * 0.8, ec: s.glow, r: 0.3 });
    // output chute toward the target
    H.add(chamferBox(0.42, 0.06, 1.0, 0.02), T(0, 0.35, 0.95, 0.35), woodDkP);
    for (const sx of [-1, 1]) H.add(box(0.04, 0.14, 1.0), T(sx * 0.21, 0.42, 0.95, 0.35), ironP);
    c.headR = 0.75; c.headTop = 3.0; c.headFront = 0.6;
    c.pitch = null;
    // stamping ram on the recoil channel (vertical stroke handled by stamp anim)
    const ram = new GeoBuilder(c.seed + 11); ram.aoBase = -100;
    ram.add(cyl(0.07, 0.07, 1.4, 8), T(0, 0.75, 0), ironHiP);
    for (let i = 0; i < 9; i++) ram.add(torus(0.08, 0.025, 3, 10), T(0, 0.2 + i * 0.13, 0, Math.PI / 2 + 0.25), trimP(s));
    ram.add(chamferBox(0.5, 0.3, 0.42, 0.05), T(0, 0, 0), ironP);
    ram.add(box(0.52, 0.06, 0.44), T(0, 0.12, 0), trimP(s));
    glyph(ram, T(0, -0.16, 0, Math.PI / 2), 0.3, c.seed + 3, runeP(s, 1.3));
    d.parts.push({ geo: ram.build(), parent: 'head', pos: v3(0, 1.35, 0.1), anim: { kind: 'stamp', amp: 0.55 }, shadow: true });
    // flywheel on the side
    const fw = new GeoBuilder(c.seed + 12); fw.aoBase = -100;
    fw.add(cog(0.42, 10, 0.1), T(0, 0, 0, 0, Math.PI / 2), ironHiP);
    fw.add(cyl(0.08, 0.08, 0.2, 8), T(0, 0, 0, 0, 0, Math.PI / 2), trimP(s));
    d.parts.push({ geo: fw.build(), parent: 'head', pos: v3(0.85, 1.6, 0.1), anim: { kind: 'spin', axis: v3(1, 0, 0), speed: 0.6, fire: 6 } });
    d.muzzle.set(0, 0.2, 1.45); d.muzzleParent = 'head';
    d.crown = v3(0, 0.6, 0.1); d.crownParent = 'head';
    d.vents.push(v3(0, c.bodyTop + 1, 0));
    d.height = c.bodyTop + 2.8;
  },

  summon(c) {
    const b = c.base, s = c.el, d = c.d;
    const y0 = foundation(c, 1.6, 0);
    const brick = 0x8a5a44, brick2 = 0x704634;
    const L = lift(c);
    // CC0 kit body: a crypt kennel with a gate-arch portal in front (Halloween Bits) when loaded
    const kitted = !!kit('h_crypt') && !!kit('h_arch_gate');
    const courses = 9;
    const R0 = 1.35, H0 = 2.5 + L;
    if (kitted) {
      kitAdd(b, 'h_crypt', 0, y0 - 0.05, -0.45, Math.PI, { w: 2.6, h: 2.3 + L * 0.8 });
      kitAdd(b, 'h_arch_gate', 0, y0 - 0.05, 0.95, 0, { w: 2.0, h: 2.0 + L * 0.3 });
    }
    for (let i = 0; i < courses && !kitted; i++) {
      const t0 = i / courses, t1 = (i + 1) / courses;
      const ra = R0 * Math.cos(t0 * Math.PI * 0.42), rb2 = R0 * Math.cos(t1 * Math.PI * 0.42);
      const ya = y0 + H0 * Math.sin(t0 * Math.PI * 0.5), yb = y0 + H0 * Math.sin(t1 * Math.PI * 0.5);
      stoneRing(b, {
        r: ra, rTop: rb2, y0: ya, h: yb - ya, courses: 1, blocks: Math.max(6, Math.round(ra * 9)), depth: 0.28,
        stone: brick, stone2: brick2, mortar: 0x2a1c16, rough: 0.9,
        skip: (_c, _i, ang) => i < 4 && Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang))) < 0.42,
      });
    }
    const domeTop = y0 + H0;
    if (!kitted) b.add(cyl(0.45, 0.55, 0.2, 10), T(0, domeTop + 0.05, 0), { c: s.stone, r: 0.9 });
    // furnace mouth: glowing interior + stone arch voussoirs + iron grate
    const mouthY = y0, mz = 1.0;
    if (kitted) b.add(sphere(0.62, 2), T(0, mouthY + 0.85 + L * 0.15, 0.95, 0, 0, 0, 1, 1.35, 0.12), { c: s.crystal, e: s.glowI * 0.9, ec: s.glow, r: 0.2, smooth: true });
    else b.add(sphere(0.95, 1), T(0, mouthY + 0.55, 0.05, 0, 0, 0, 1, 0.9, 1), { c: 0xff7a22, e: 3.2, ec: s.id === 'fire' ? 0xff6a1a : s.glow, r: 1, j: 0.3 });
    for (let k = 0; k <= 8 && !kitted; k++) {
      const a = (k / 8) * Math.PI;
      b.add(chamferBox(0.3, 0.2, 0.36, 0.04), T(Math.cos(a) * 0.62, mouthY + 0.55 + Math.sin(a) * 0.62, mz + 0.05, 0, 0, a - Math.PI / 2), stoneP(s, k % 2 === 0));
    }
    if (!kitted) {
      for (const sx of [-1, 1]) b.add(chamferBox(0.3, 0.6, 0.38, 0.04), T(sx * 0.62, mouthY + 0.28, mz + 0.05), stoneP(s));
      for (let k = -2; k <= 2; k++) b.add(box(0.04, 0.7, 0.04), T(k * 0.2, mouthY + 0.55, mz + 0.18), { c: IRON, r: 0.5, m: 0.8, h: 1 });
      b.add(box(1.0, 0.05, 0.05), T(0, mouthY + 0.75, mz + 0.18), { c: IRON, r: 0.5, m: 0.8, h: 1 });
    }
    // chimney at the back (kiln only)
    const chH = kitted ? 0 : 3.6 + L;
    if (!kitted) {
    b.push(T(0, y0, -1.05));
    const chC = 22, chTotal = H0 + chH;
    for (let k = 0; k < chC; k++) {
      const y = (k + 0.5) * chTotal / chC;
      const w = 0.72 - k * 0.006;
      for (let f = 0; f < 4; f++) {
        const a = f * Math.PI / 2;
        for (let bI = 0; bI < 2; bI++) {
          const off = ((bI + (k % 2) * 0.5) / 2 - 0.5 + 0.25) * w;
          const bw = w * 0.48;
          b.push(T(Math.sin(a) * (w / 2 - 0.06), y, Math.cos(a) * (w / 2 - 0.06), 0, a));
          b.add(chamferBox(bw, chTotal / chC * 0.86, 0.14, 0.025), T(Math.max(-w / 2 + bw / 2, Math.min(w / 2 - bw / 2, off)), 0, 0), { c: (k * 3 + f + bI) % 4 ? brick : brick2, r: 0.9, j: 0.14 });
          b.pop();
        }
      }
    }
    b.add(box(0.5, H0 + chH, 0.5), T(0, (H0 + chH) / 2, 0), { c: 0x1a1210, r: 1 });
    for (const yb of [1.6, 3.4, 5.0]) b.add(chamferBox(0.82, 0.08, 0.82, 0.02), T(0, yb + L * 0.5, 0), ironP);
    b.add(chamferBox(0.9, 0.18, 0.9, 0.05), T(0, H0 + chH, 0), stoneP(s));
    b.add(cyl(0.18, 0.2, 0.08, 8), T(0, H0 + chH + 0.12, 0), { c: 0xff7a22, e: 2.5, ec: s.glow, r: 1 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cone(0.06, 0.35, 4), T(sx * 0.36, H0 + chH + 0.25, sz * 0.36), ironP);
    b.pop();
    }
    // anvil + bellows + coal heap
    b.add(chamferBox(0.32, 0.4, 0.28, 0.04), T(1.2, c.footTop + 0.2, 0.6), ironP);
    b.add(chamferBox(0.55, 0.16, 0.25, 0.04), T(1.2, c.footTop + 0.48, 0.6, 0, 0.3), ironHiP);
    b.add(cone(0.1, 0.25, 4), T(1.2 + 0.32, c.footTop + 0.48, 0.6 + 0.1, 0, 0, -Math.PI / 2), ironHiP);
    b.add(chamferBox(0.55, 0.2, 0.35, 0.05), T(-1.15, c.footTop + 0.2, 0.55, 0, -0.4), { c: 0x4a2e1e, r: 0.8 });
    b.add(cone(0.08, 0.4, 6), T(-0.85, c.footTop + 0.2, 0.75, Math.PI / 2, -0.4), trimP(s));
    for (let i = 0; i < 10; i++) b.add(octa(0.1 + c.rnd() * 0.06), T(0.6 + c.rnd() * 0.5, c.footTop + 0.08, 1.1 + c.rnd() * 0.3, c.rnd(), c.rnd()), { c: 0x1a1414, r: 0.9, e: c.rnd() < 0.4 ? 1.5 : 0, ec: 0xff5a10 });
    c.bodyR = 1.2; c.bodyTop = y0 + H0 * 0.7;
    d.aims = false; c.head = null; c.pitch = null; c.recoil = null;
    d.muzzle.set(0, mouthY + (kitted ? 0.85 + L * 0.15 : 0.55), kitted ? 1.1 : 1.3); d.muzzleParent = 'root';
    d.crown = v3(0, mouthY + 0.6, 0.6);
    if (!kitted) {
      d.emitters.push({ pos: v3(0, y0 + H0 + chH + 0.3, -1.05), kind: 'smoke', rate: 2.5, color: 0x3a3330 });
      d.emitters.push({ pos: v3(0, y0 + H0 + chH + 0.3, -1.05), kind: 'ember', rate: 2, color: s.id === 'fire' ? 0xff8a2a : s.glow });
    }
    d.emitters.push({ pos: v3(0, mouthY + 0.5, 1.15), kind: 'ember', rate: 1.5, color: 0xff8a2a });
    d.vents.push(kitted ? v3(0, y0 + H0, -0.45) : v3(0, y0 + H0 + chH, -1.05), v3(0, mouthY + 0.6, 1.1));
    d.height = kitted ? y0 + 2.6 + L * 0.8 : y0 + H0 + chH + 0.5;
  },

  meteor(c) {
    const b = c.base, s = c.el, d = c.d;
    const y0 = foundation(c, 1.6);
    const h = 3.0 + lift(c) * 1.2;
    // CC0 kit body: a square Kenney keep with a doorway storey and a windowed storey under the dome
    const st: KitId[] = ['k_sq_base', 'k_sq_mid_door', ...(c.level >= 5 ? ['k_sq_mid_win'] as KitId[] : [])];
    if (!kitStack(c, st, y0 - 0.05, h + 0.05, 2.35, Math.PI / 4)) {
      stoneRing(b, { r: 1.38, rTop: 1.25, y0, h, courses: Math.round(h * 2.7), blocks: 14, stone: s.stone, stone2: s.stone2, rough: s.stoneRough });
      for (let i = 0; i < 3; i++) slit(b, 1.3, y0 + h * 0.6, i * 2.094 + 0.5, 0.55, 0.14, { c: 0x120c08, r: 1, e: 0.8, ec: s.glow }, s.stone2);
    }
    const top = y0 + h;
    corbelRing(b, { r: 1.3, y: top + 0.05, count: 18, size: 0.2, stone: s.stone2 });
    b.add(cyl(1.5, 1.3, 0.2, 20), T(0, top + 0.2, 0), stoneP(s));
    // star-chart ring on the walkway
    b.add(torus(1.4, 0.04, 4, 32), T(0, top + 0.31, 0, Math.PI / 2), trimP(s));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      b.add(box(0.05, 0.03, 0.18), T(Math.sin(a) * 1.4, top + 0.32, Math.cos(a) * 1.4, 0, a), { c: s.crystal, e: 1.4, ec: s.glow, r: 0.3 });
    }
    c.bodyR = 1.3; c.bodyTop = top + 0.3;
    d.headPos.set(0, top + 0.3, 0);
    const H = c.head!;
    // slit dome (gap facing +z) with ribs
    const gap = 0.42;
    H.add(lathe(Array.from({ length: 7 }, (_, i) => [1.15 * Math.cos((i / 6) * Math.PI / 2), 1.1 * Math.sin((i / 6) * Math.PI / 2)] as [number, number]), 18, gap / 2 , Math.PI * 2 - gap), T(0, 0.12, 0), { c: s.id === 'gravity' ? 0x4a3d5e : s.roof, r: 0.55, m: 0.3, j: 0.12 });
    H.add(cyl(1.2, 1.22, 0.14, 24), T(0, 0.07, 0), trimP(s));
    for (let i = 1; i < 8; i++) {
      const a = gap / 2 + (i / 8) * (Math.PI * 2 - gap);
      H.add(torus(1.17, 0.035, 4, 12, Math.PI / 2), T(0, 0.12, 0, 0, a - Math.PI / 2, Math.PI / 2), trimP(s));
    }
    for (const sx of [-1, 1]) H.add(torus(1.16, 0.05, 4, 12, Math.PI / 2), T(0, 0.12, 0, 0, sx * gap / 2 - Math.PI / 2 + (sx > 0 ? 0 : 0), Math.PI / 2), ironP);
    c.headR = 1.1; c.headTop = 1.2; c.headFront = 1.1;
    d.pitchPos.set(0, 0.55, 0.1);
    d.pitchBias = 0.75; d.pitchMin = 0.5; d.pitchMax = 1.25;
    const R = c.recoil!;
    R.add(lathe([[0.16, -0.7], [0.22, -0.5], [0.22, 0.6], [0.28, 0.7], [0.3, 1.6], [0.24, 1.62]], 12), T(0, 0, 0.2, Math.PI / 2), { c: s.trim, r: s.trimRough, m: s.trimMetal, h: 0.4 });
    for (const z of [-0.2, 0.55, 1.15, 1.75]) R.add(torus(z > 0.5 ? 0.31 : 0.24, 0.035, 4, 16), T(0, 0, z), ironP);
    R.add(sphere(0.26, 2), T(0, 0, 1.8, 0, 0, 0, 1, 1, 0.35), { ...cryP(s, 1.1), smooth: true });
    R.add(cyl(0.06, 0.06, 0.8, 6), T(0, 0, 0, 0, 0, Math.PI / 2), ironP);
    d.muzzle.set(0, 0, 1.9);
    d.recoilDist = 0.15;
    // armillary sphere above the dome (three rings, each its own spinner)
    const armY = top + 0.3 + 1.3;
    b.add(cyl(0.06, 0.12, 0.25, 6), T(0, armY - 0.95, -0.9), trimP(s));
    const rings: [number, THREE.Vector3, number][] = [[0.75, v3(0, 1, 0), 0.4], [0.62, v3(1, 0, 0), -0.6], [0.5, v3(0, 0, 1), 0.9]];
    for (let k = 0; k < 3; k++) {
      const [rr, ax, sp] = rings[k];
      const g = new GeoBuilder(c.seed + 30 + k); g.aoBase = -100;
      const rot = k === 0 ? T(0, 0, 0, Math.PI / 2) : k === 1 ? T(0, 0, 0, 0, Math.PI / 2) : T();
      g.add(torus(rr, 0.035, 5, 36), rot, { c: GOLD, r: 0.3, m: 1 });
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const p = new THREE.Vector3(Math.cos(a) * rr, Math.sin(a) * rr, 0).applyMatrix4(rot);
        g.add(box(0.04, 0.04, 0.04), T(p.x, p.y, p.z), { c: s.crystal, e: 2, ec: s.glow });
      }
      d.parts.push({ geo: g.build(), parent: 'root', pos: v3(0, armY + 0.6, -0.9), anim: { kind: 'spin', axis: ax, speed: sp, fire: sp * 4 } });
    }
    d.crown = v3(0, armY + 0.6, -0.9);
    const core = new GeoBuilder(c.seed + 40); core.aoBase = -100;
    core.add(sphere(0.22, 2), null, { ...cryP(s, 1.4), smooth: true });
    core.add(torus(0.88, 0.05, 4, 40), T(0, 0, 0, Math.PI / 2 + 0.4), trimP(s));
    d.parts.push({ geo: core.build(), parent: 'root', pos: v3(0, armY + 0.6, -0.9), anim: { kind: 'bob', amp: 0.05, speed: 0.4 } });
    b.add(chamferBox(0.12, 1.1, 0.12, 0.03), T(0, armY - 0.4, -0.9), trimP(s));
    d.vents.push(v3(0, top + 1.2, 0));
    d.height = armY + 1.5;
  },
};

// ============================================================ dressing

function levelDress(c: Ctx) {
  const b = c.base, s = c.el, L = c.level;
  const r = c.bodyR;
  if (L >= 2) {
    bands(b, c.bodyR + 0.03, c.footTop + 0.35, ironP, 12);
  }
  if (L >= 3) {
    // corner buttresses on the foundation
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4 + (c.r.delivery === 'cannon' || c.r.delivery === 'mine' || c.r.delivery === 'nova' ? Math.PI / 4 : 0);
      b.push(T(0, c.footTop, 0, 0, a));
      const hh = Math.min(1.6, (c.bodyTop - c.footTop) * 0.7);
      b.add(chamferBox(0.34, hh, 0.5, 0.05), T(0, hh / 2, r + 0.12), stoneP(s, true));
      b.add(chamferBox(0.36, 0.5, 0.42, 0.05), T(0, hh + 0.05, r - 0.02, -0.6), stoneP(s));
      b.add(chamferBox(0.42, 0.3, 0.7, 0.05), T(0, 0.15, r + 0.25), stoneP(s));
      if (L >= 5 && c.r.delivery !== 'prism') { // (a lens needs clear air around the gem)
        // tier pinnacles: taller and brighter-tipped every level from 5 (silhouette spikes around the body)
        const ph = 0.6 + (L - 5) * 0.28;
        b.add(chamferBox(0.22, ph, 0.22, 0.03), T(0, hh + 0.15 + ph / 2, r + 0.15), stoneP(s, true));
        b.add(cone(0.16, 0.45, 4), T(0, hh + 0.38 + ph, r + 0.15, 0, Math.PI / 4), { c: L >= 7 ? GOLD : s.roof, r: 0.4, m: L >= 7 ? 1 : 0 });
        b.add(crystal(0.08, 0.38 + (L - 5) * 0.04, 5), T(0, hh + 0.58 + ph, r + 0.15), cryP(s, 0.8));
      }
      b.pop();
    }
  }
  if (L >= 4) {
    const nb = L >= 8 ? 4 : 2;
    for (let i = 0; i < nb; i++) {
      const a = (i / nb) * Math.PI * 2 + Math.PI / 2;
      const y = Math.min(c.bodyTop - 0.1, c.footTop + 2.4);
      const bh = Math.min(1.5, y - c.footTop - 0.2);
      banner(b, T(Math.sin(a) * (r + 0.12), y, Math.cos(a) * (r + 0.12), 0, a), { w: 0.55, h: bh, cloth: s.cloth, trim: L >= 7 ? GOLD : s.trim, pole: IRON, emblem: { c: s.crystal, e: 1.6, ec: s.glow, r: 0.3 } });
    }
  }
  if (L >= 7) {
    const gold: Paint = { c: GOLD, r: 0.25, m: 1, e: 0.12, ec: 0xffd27a };
    bands(b, c.footR + 0.05, c.footTop - 0.02, gold, 16);
    // gilded crown at the body top: a gold coronet band with fleur points and element-crystal jewels,
    // plus gold filigree ribs running down the body (L7 one set, L9+ doubled)
    const rr = c.bodyR + 0.08, y = c.bodyTop - 0.12;
    b.add(torus(rr, 0.07, 4, 32), T(0, y, 0, Math.PI / 2), gold);
    b.add(torus(rr + 0.02, 0.035, 4, 32), T(0, y - 0.22, 0, Math.PI / 2), gold);
    const np = 12;
    for (let i = 0; i < np; i++) {
      const a = (i / np) * Math.PI * 2;
      const big = i % 2 === 0;
      b.add(cone(big ? 0.09 : 0.06, big ? 0.42 : 0.26, 4), T(Math.sin(a) * rr, y + (big ? 0.24 : 0.16), Math.cos(a) * rr), gold);
      if (big) b.add(octa(0.075), T(Math.sin(a) * (rr + 0.06), y - 0.11, Math.cos(a) * (rr + 0.06), 0, a, 0, 1, 1.4, 0.7), cryP(s, 1.6));
    }
    const ribs = L >= 9 ? 8 : 4;
    const h0 = c.footTop + 0.15, h1 = y - 0.25;
    for (let i = 0; i < ribs; i++) {
      const a = (i / ribs) * Math.PI * 2 + Math.PI / ribs;
      const rx = c.bodyR + 0.04;
      b.add(box(0.05, h1 - h0, 0.04), T(Math.sin(a) * rx, (h0 + h1) / 2, Math.cos(a) * rx, 0, a), gold);
      for (let k = 1; k < 4; k++) b.add(octa(0.05), T(Math.sin(a) * (rx + 0.02), h0 + (h1 - h0) * (k / 4), Math.cos(a) * (rx + 0.02), 0, a), gold);
    }
  }
  if (L >= 9) {
    // floating crown halo
    const g = new GeoBuilder(c.seed + 60); g.aoBase = -100;
    const rr = 0.55 + (L >= 10 ? 0.15 : 0);
    g.add(torus(rr, 0.04, 4, 32), T(0, 0, 0, Math.PI / 2), { c: GOLD, r: 0.25, m: 1, e: 0.3, ec: 0xffd27a });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      g.add(cone(0.06, 0.28, 4), T(Math.sin(a) * rr, 0.14, Math.cos(a) * rr), { c: GOLD, r: 0.25, m: 1 });
      g.add(octa(0.05), T(Math.sin(a) * rr, 0.32, Math.cos(a) * rr), cryP(c.el, 1.3));
    }
    c.d.parts.push({ geo: g.build(), parent: 'root', pos: v3(0, c.d.height + 0.4, 0), anim: { kind: 'spin', axis: v3(0, 1, 0), speed: 0.4, fire: 1.5 } });
    c.d.height += 0.6;
  }
  if (L >= 10) {
    // legendary: three crystal outcrops grown out of the foundation (grounded, not floating)
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.9;
      crystalCluster(b, T(Math.sin(a) * (c.footR - 0.05), c.footTop - 0.35, Math.cos(a) * (c.footR - 0.05), Math.cos(a) * 0.25, 0, -Math.sin(a) * 0.25), 0.5, 3, cryP(s, 0.8), c.seed + i);
    }
  }
}

function elementDress(c: Ctx, s: ElementStyle, secondary: boolean) {
  const b = c.base;
  const side = secondary ? -1 : 1;
  const fr = c.footR, ft = c.footTop;
  const rnd = c.rnd;
  switch (s.id) {
    case 'fire': {
      // ember cracks across the foundation + brass vent grilles + a coal brazier
      for (let i = 0; i < (secondary ? 3 : 6); i++) {
        const a = rnd() * Math.PI * 2;
        let x = Math.sin(a) * (fr + 0.02), z = Math.cos(a) * (fr + 0.02), y = ft - 0.1;
        for (let k = 0; k < 4; k++) {
          const ny = y - 0.12, nx = x + (rnd() - 0.5) * 0.12;
          b.add(box(0.03, 0.15, 0.03), T((x + nx) / 2, (y + ny) / 2, z, 0, a, (rnd() - 0.5) * 0.8), { c: 0x200800, e: 2.6, ec: 0xff5a10, r: 1 });
          x = nx; y = ny;
        }
      }
      const a = side * 0.9;
      b.push(T(Math.sin(a) * (fr - 0.1), ft, Math.cos(a) * (fr - 0.1)));
      b.add(cyl(0.05, 0.08, 0.5, 6), T(0, 0.25, 0), { c: s.trim, r: 0.35, m: 1 });
      b.add(lathe([[0.05, 0], [0.28, 0.08], [0.32, 0.22], [0.26, 0.22]], 10), T(0, 0.5, 0), { c: s.trim, r: 0.35, m: 1, h: 0.5 });
      for (let k = 0; k < 6; k++) b.add(octa(0.07), T((rnd() - 0.5) * 0.3, 0.68, (rnd() - 0.5) * 0.3, rnd(), rnd()), { c: 0x200800, e: 3, ec: 0xff6a10 });
      b.pop();
      c.d.emitters.push({ pos: v3(Math.sin(a) * (fr - 0.1), ft + 0.85, Math.cos(a) * (fr - 0.1)), kind: 'ember', rate: 3, color: 0xff7a22 });
      for (let i = 0; i < 2; i++) {
        const va = i * Math.PI + 0.3 * side;
        b.push(T(Math.sin(va) * (c.bodyR + 0.02), ft + 0.7, Math.cos(va) * (c.bodyR + 0.02), 0, va));
        b.add(box(0.42, 0.3, 0.06), T(), { c: 0x120806, r: 1, h: 1, e: 0.5, ec: 0xff4a10 });
        for (let k = 0; k < 4; k++) b.add(box(0.04, 0.32, 0.06), T(-0.15 + k * 0.1, 0, 0.03), { c: s.trim, r: 0.35, m: 1, h: 0.6 });
        b.pop();
      }
      break;
    }
    case 'frost': {
      // ice crystal clusters at the foot, snow caps
      for (let i = 0; i < (secondary ? 2 : 4); i++) {
        const a = (i / 4) * Math.PI * 2 + 0.6 + (secondary ? Math.PI : 0);
        crystalCluster(b, T(Math.sin(a) * (fr + 0.05), ft - 0.2, Math.cos(a) * (fr + 0.05), Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35), 0.45, 4, { c: 0xbfeeff, r: 0.1, e: 0.9, ec: 0x7fd8ff, j: 0.1 }, c.seed + i * 3);
      }
      if (!secondary) {
        b.add(cyl(fr - 0.05, fr + 0.03, 0.07, 16), T(0, ft + 0.03, 0), { c: 0xeef4fa, r: 0.7, j: 0.03 });
        // icicles under the body top
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2 + rnd() * 0.2;
          const l = 0.2 + rnd() * 0.35;
          b.add(cone(0.05, l, 4), T(Math.sin(a) * (c.bodyR + 0.1), c.bodyTop - 0.12 - l / 2, Math.cos(a) * (c.bodyR + 0.1), Math.PI), { c: 0xcff2ff, r: 0.15, e: 0.4, ec: 0x7fd8ff });
        }
      }
      break;
    }
    case 'lightning': {
      // lightning rods with copper coils at two corners
      for (let i = 0; i < (secondary ? 1 : 2); i++) {
        const a = (i ? -1 : 1) * 2.2 * side;
        b.push(T(Math.sin(a) * (fr - 0.15), ft, Math.cos(a) * (fr - 0.15)));
        b.add(cyl(0.04, 0.06, 1.5, 6), T(0, 0.75, 0), ironP);
        for (let k = 0; k < 6; k++) b.add(torus(0.1, 0.025, 4, 10), T(0, 0.35 + k * 0.12, 0, Math.PI / 2), { c: 0xc0703a, r: 0.3, m: 1 });
        b.add(cone(0.05, 0.3, 4), T(0, 1.6, 0), { c: 0xc0703a, r: 0.3, m: 1 });
        b.add(sphere(0.07, 1), T(0, 1.5, 0), { ...cryP(s, 1.3), smooth: true });
        b.pop();
        c.d.emitters.push({ pos: v3(Math.sin(a) * (fr - 0.15), ft + 1.6, Math.cos(a) * (fr - 0.15)), kind: 'spark', rate: 2, color: s.glow });
      }
      break;
    }
    case 'gravity': {
      // orbiting rubble chunks around the body + obsidian shards
      const g = new GeoBuilder(c.seed + 70 + (secondary ? 1 : 0)); g.aoBase = -100;
      const n = secondary ? 5 : 9;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const rr = c.bodyR + 0.55 + rnd() * 0.25;
        g.add(chamferBox(0.2 + rnd() * 0.2, 0.18 + rnd() * 0.15, 0.2 + rnd() * 0.2, 0.05), T(Math.sin(a) * rr, (rnd() - 0.5) * 0.5, Math.cos(a) * rr, rnd() * 3, rnd() * 3, rnd() * 3), { c: rnd() < 0.5 ? s.stone : s.stone2, r: 0.45, j: 0.1 });
        if (i % 3 === 0) g.add(octa(0.06), T(Math.sin(a) * rr, 0.25, Math.cos(a) * rr), cryP(s, 1.2));
      }
      c.d.parts.push({ geo: g.build(), parent: 'root', pos: v3(0, (ft + c.bodyTop) / 2 + 0.3, 0), anim: { kind: 'spin', axis: v3(0.1, 1, 0).normalize(), speed: 0.35 * side, fire: 1.5 } });
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.3;
        b.add(crystal(0.12, 0.8, 5, 0.4), T(Math.sin(a) * (fr + 0.1), ft - 0.3, Math.cos(a) * (fr + 0.1), Math.cos(a) * 0.4, 0, -Math.sin(a) * 0.4), { c: 0x16121c, r: 0.25, m: 0.2, j: 0.1 });
      }
      break;
    }
    case 'poison': {
      // bubbling verdigris vat + drip pipes
      const a = side * -0.9;
      const px = Math.sin(a) * (fr - 0.25), pz = Math.cos(a) * (fr - 0.25);
      b.push(T(px, ft, pz));
      b.add(lathe([[0, 0], [0.38, 0.02], [0.45, 0.25], [0.42, 0.55], [0.46, 0.6], [0.4, 0.6]], 14), T(), { c: s.trim, r: 0.5, m: 0.8 });
      for (const y of [0.15, 0.45]) b.add(torus(0.45, 0.03, 4, 16), T(0, y, 0, Math.PI / 2), ironP);
      b.add(cyl(0.4, 0.4, 0.04, 14), T(0, 0.55, 0), { c: 0x2a5010, e: 2.4, ec: 0x7dff4a, r: 0.2 });
      for (let k = 0; k < 4; k++) b.add(sphere(0.05 + rnd() * 0.04, 1), T((rnd() - 0.5) * 0.5, 0.58, (rnd() - 0.5) * 0.5), { c: 0x7dff4a, e: 2.8, ec: 0xb8ff7a, smooth: true });
      b.add(cyl(0.05, 0.05, 1.2, 6), T(0.0, 1.0, -0.25, 0.6), { c: s.trim, r: 0.5, m: 0.8 });
      b.pop();
      c.d.emitters.push({ pos: v3(px, ft + 0.6, pz), kind: 'bubble', rate: 3, color: 0x7dff4a });
      // moss patches on the masonry
      for (let i = 0; i < 10; i++) {
        const ma = rnd() * Math.PI * 2;
        b.add(sphere(0.12 + rnd() * 0.12, 0), T(Math.sin(ma) * (c.bodyR + 0.02), ft + rnd() * 1.2, Math.cos(ma) * (c.bodyR + 0.02), 0, 0, 0, 1, 0.5, 1), { c: 0x3d5a22, r: 1, j: 0.2 });
      }
      break;
    }
    case 'arcane': {
      for (let i = 0; i < (secondary ? 2 : 3); i++) {
        const a = (i / 3) * Math.PI * 2 + 1.1 + (secondary ? 0.5 : 0);
        crystalCluster(b, T(Math.sin(a) * (fr - 0.05), ft - 0.1, Math.cos(a) * (fr - 0.05), Math.cos(a) * 0.25, 0, -Math.sin(a) * 0.25), 0.5, 3, cryP(s, 1.1), c.seed + i * 7);
      }
      if (!secondary) runeBand(b, { r: c.bodyR + 0.02, y: c.footTop + 0.75, count: 8, size: 0.22, seed: c.seed, p: runeP(s, 1.1) });
      break;
    }
    case 'gold': {
      bands(b, c.bodyR + 0.04, (c.footTop + c.bodyTop) / 2, { c: GOLD, r: 0.25, m: 1 }, 14);
      const a = side * 2.4;
      b.push(T(Math.sin(a) * (fr - 0.2), ft, Math.cos(a) * (fr - 0.2), 0, a));
      b.add(chamferBox(0.5, 0.3, 0.32, 0.04), T(0, 0.15, 0), woodP);
      b.add(cyl(0.16, 0.16, 0.5, 8, false), T(0, 0.3, 0, 0, 0, Math.PI / 2), { c: WOOD, r: 0.8 });
      b.add(box(0.52, 0.04, 0.34), T(0, 0.22, 0), { c: GOLD, r: 0.25, m: 1 });
      for (let k = 0; k < 9; k++) b.add(cyl(0.07, 0.07, 0.025, 8), T(0.4 + (rnd() - 0.5) * 0.3, 0.02 + (k % 4) * 0.026, (rnd() - 0.5) * 0.3), { c: 0xffc93c, r: 0.25, m: 1, e: 0.3, ec: 0xffd23f });
      b.pop();
      break;
    }
  }
}

function graft(c: Ctx) {
  const b = c.base, s2 = c.el2!;
  // graft seam: bronze bands with rivets clamping two different stones together, glowing seam line
  const y = (c.footTop + c.bodyTop) / 2 + 0.2;
  bands(b, c.bodyR + 0.06, y - 0.08, { c: BRONZE, r: 0.4, m: 1 }, 14);
  bands(b, c.bodyR + 0.06, y + 0.12, { c: BRONZE, r: 0.4, m: 1 }, 14);
  b.add(torus(c.bodyR + 0.05, 0.02, 3, 28), T(0, y + 0.02, 0, Math.PI / 2), { c: s2.crystal, e: 2.4, ec: s2.glow });
  // staples crossing the seam
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.25;
    b.add(box(0.08, 0.38, 0.05), T(Math.sin(a) * (c.bodyR + 0.1), y + 0.02, Math.cos(a) * (c.bodyR + 0.1), 0, a), { c: BRONZE, r: 0.4, m: 1 });
  }
  // second crystal on the opposite side, in a bronze claw mount
  const a = Math.PI + 0.5;
  const px = Math.sin(a) * (c.bodyR + 0.15), pz = Math.cos(a) * (c.bodyR + 0.15);
  b.add(chamferBox(0.36, 0.2, 0.36, 0.04), T(px, y + 0.35, pz, 0, a), { c: BRONZE, r: 0.4, m: 1 });
  crystalCluster(b, T(px, y + 0.45, pz, Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.3), 0.55, 3, cryP(s2, 1.1), c.seed + 99);
  elementDress(c, s2, true);
}

// head-mounted adornments go on the head when there is one, otherwise on top of the body
function headSpot(c: Ctx): { b: GeoBuilder; top: number; r: number; front: number; parent: ParentId; base: THREE.Vector3 } {
  if (c.head && c.d.aims) return { b: c.head, top: c.headTop, r: c.headR, front: c.headFront, parent: 'head', base: v3(0, 0, 0) };
  return { b: c.base, top: c.bodyTop, r: c.bodyR, front: c.bodyR, parent: 'root', base: v3(0, 0, 0) };
}

function modDress(c: Ctx) {
  const s = c.el;
  const done = new Set<ModId>();
  let footSlot = 0;
  const footAngle = () => { const a = 0.35 + footSlot * 1.15; footSlot++; return a; };
  for (const m of c.r.mods) {
    const n = c.count(m);
    const first = !done.has(m);
    done.add(m);
    if (!first) continue;
    const hs = headSpot(c);
    const H = hs.b;
    switch (m) {
      case 'split': {
        // forked crystal: a Y of three crystals on the head
        H.push(T(hs.r * 0.5, hs.top, -hs.r * 0.3));
        H.add(cyl(0.1, 0.14, 0.12, 6), T(0, 0.06, 0), trimP(s));
        H.add(crystal(0.08, 0.35), T(0, 0.1, 0), cryP(s));
        for (let k = 0; k < 1 + n; k++) {
          const a = (k / (1 + n)) * Math.PI * 2;
          H.add(crystal(0.06, 0.38), T(Math.sin(a) * 0.05, 0.38, Math.cos(a) * 0.05, Math.cos(a) * 0.6, 0, -Math.sin(a) * 0.6), cryP(s));
        }
        H.pop();
        break;
      }
      case 'multishot': {
        const tgt = c.recoil ?? H;
        for (let k = 0; k < Math.min(2, n); k++) {
          for (const sx of [-1, 1]) {
            const x = sx * (0.45 + k * 0.22);
            const yb = c.recoil ? 0 : hs.top * 0.6;
            tgt.add(cyl(0.06, 0.07, 0.9, 8), T(x, yb + 0.05, 0.5, Math.PI / 2), { c: IRON_HI, r: 0.4, m: 0.9, h: 1 });
            tgt.add(cyl(0.085, 0.085, 0.08, 8), T(x, yb + 0.05, 0.95, Math.PI / 2), trimP(s));
            tgt.add(cyl(0.04, 0.04, 0.02, 8), T(x, yb + 0.05, 0.995, Math.PI / 2), cryP(s, 1.2));
            tgt.add(chamferBox(0.16, 0.2, 0.35, 0.03), T(x, yb, 0.05), ironP);
          }
        }
        break;
      }
      case 'pierce': {
        const tgt = c.recoil ?? H;
        const z0 = c.recoil ? c.d.muzzle.z - 0.1 : hs.front;
        const y0 = c.recoil ? 0.32 : hs.top * 0.5;
        tgt.add(cone(0.07, 0.9 + n * 0.2, 4), T(0, y0, z0 + 0.3, Math.PI / 2), { c: s.trim, r: 0.25, m: 1 });
        tgt.add(box(0.05, 0.05, 0.6), T(0, y0, z0 - 0.15), ironP);
        break;
      }
      case 'bounce': {
        // coiled springs bumpers on the foot
        for (let k = 0; k < Math.min(3, n + 1); k++) {
          const a = footAngle();
          c.base.push(T(Math.sin(a) * (c.footR - 0.1), c.footTop, Math.cos(a) * (c.footR - 0.1)));
          for (let i = 0; i < 6; i++) c.base.add(torus(0.13, 0.025, 4, 12), T(0, 0.08 + i * 0.07, 0, Math.PI / 2 + 0.15), { c: s.trim, r: 0.3, m: 1 });
          c.base.add(sphere(0.15, 1), T(0, 0.58, 0), { ...cryP(s, 0.8), smooth: true });
          c.base.pop();
        }
        break;
      }
      case 'chain': {
        // hanging chains with spark-charged links between posts
        const y = c.bodyTop - 0.15;
        const nn = 4 + n * 2;
        for (let i = 0; i < nn; i++) {
          const a0 = (i / nn) * Math.PI * 2, a1 = ((i + 1) / nn) * Math.PI * 2;
          const rr = c.bodyR + 0.1;
          chain(c.base, v3(Math.sin(a0) * rr, y, Math.cos(a0) * rr), v3(Math.sin(a1) * rr, y, Math.cos(a1) * rr), 0.35, 0.12, { c: IRON_HI, r: 0.4, m: 0.9 });
          c.base.add(sphere(0.06, 0), T(Math.sin(a0) * rr, y, Math.cos(a0) * rr), cryP(s, 1.3));
        }
        c.d.emitters.push({ pos: v3(0, y - 0.2, 0), kind: 'spark', rate: 2, color: s.glow });
        break;
      }
      case 'return': {
        // crescent blades on either side
        for (const sx of [-1, 1]) {
          const shape = new THREE.Shape();
          shape.absarc(0, 0, 0.42, -1.2, 1.2, false);
          shape.absarc(0.14, 0, 0.32, 1.05, -1.05, true);
          const g = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false, curveSegments: 8 });
          H.add(g, T(sx * (hs.r + 0.1), hs.top * 0.5, 0, 0, sx > 0 ? 0 : Math.PI, 0), { c: s.trim, r: 0.25, m: 1 });
        }
        break;
      }
      case 'orbit': {
        const g = new GeoBuilder(c.seed + 80); g.aoBase = -100;
        const ns = 3 + n * 2;
        for (let i = 0; i < ns; i++) {
          const a = (i / ns) * Math.PI * 2;
          const rr = c.bodyR + 0.85;
          g.add(chamferBox(0.22, 0.32, 0.18, 0.05), T(Math.sin(a) * rr, 0, Math.cos(a) * rr, 0, a), stoneP(s, true));
          glyph(g, T(Math.sin(a) * (rr + 0.1), 0, Math.cos(a) * (rr + 0.1), 0, a), 0.18, c.seed + i, runeP(s, 1.4));
        }
        g.add(torus(c.bodyR + 0.85, 0.012, 3, 48), T(0, 0, 0, Math.PI / 2), { c: s.crystal, e: 1.5, ec: s.glow });
        c.d.parts.push({ geo: g.build(), parent: 'root', pos: v3(0, c.bodyTop + 0.4, 0), anim: { kind: 'spin', axis: v3(0, 1, 0), speed: 0.9, fire: 3 } });
        break;
      }
      case 'accelerate': {
        const tgt = c.recoil ?? H;
        const yy = c.recoil ? 0 : hs.top * 0.5;
        for (let i = 0; i < 2 + n; i++) tgt.add(torus(0.3, 0.035, 4, 16), T(0, yy, (c.recoil ? 0.3 : hs.front) + i * 0.18), { c: 0xc0703a, r: 0.3, m: 1, e: 0.6, ec: s.glow });
        // rear exhaust vents
        for (const sx of [-1, 1]) H.add(cyl(0.08, 0.11, 0.3, 8), T(sx * 0.3, hs.top * 0.6, -hs.r - 0.05, Math.PI / 2), { c: IRON_HI, r: 0.4, m: 0.9, h: 1 });
        break;
      }
      case 'homing': {
        // eye sigil: almond plate with a glowing iris facing forward
        H.push(T(0, hs.top + 0.45, hs.front * 0.3));
        const sh = new THREE.Shape();
        sh.moveTo(-0.38, 0); sh.quadraticCurveTo(0, 0.3, 0.38, 0); sh.quadraticCurveTo(0, -0.3, -0.38, 0);
        H.add(new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: false, curveSegments: 8 }), T(0, 0, 0), { c: s.trim, r: 0.3, m: 1 });
        H.add(cyl(0.11, 0.11, 0.05, 12), T(0, 0, 0.04, Math.PI / 2), { c: s.crystal, e: 3, ec: s.glow });
        H.add(cyl(0.045, 0.045, 0.06, 8), T(0, 0, 0.06, Math.PI / 2), { c: 0x050505, r: 0.3 });
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI + Math.PI;
          H.add(box(0.03, 0.14, 0.03), T(Math.cos(a) * 0.3, -Math.sin(a) * 0.22 + 0.02, 0.0, 0, 0, a + Math.PI / 2), { c: s.trim, r: 0.3, m: 1 });
        }
        H.add(box(0.04, 0.4, 0.04), T(0, -0.3, -0.02), ironP);
        H.pop();
        break;
      }
      case 'explosive': {
        // powder kegs with red warning runes
        for (let k = 0; k < Math.min(4, 2 + n); k++) {
          const a = footAngle();
          const px = Math.sin(a) * (c.footR - 0.05), pz = Math.cos(a) * (c.footR - 0.05);
          c.base.push(T(px, c.footTop, pz, 0, a));
          c.base.add(lathe([[0.17, 0], [0.22, 0.2], [0.17, 0.42]], 10), T(), woodP);
          c.base.add(cyl(0.17, 0.17, 0.02, 10), T(0, 0.42, 0), woodDkP);
          for (const y of [0.06, 0.36]) c.base.add(torus(0.2, 0.018, 3, 12), T(0, y, 0, Math.PI / 2), ironP);
          glyph(c.base, T(0, 0.2, 0.22), 0.16, c.seed + k, { c: 0x200000, e: 2.5, ec: 0xff3010 });
          if (k === 0) c.base.add(chamferBox(0.32, 0.32, 0.32, 0.04), T(0.22, 0.6, 0, 0, 0.4, Math.PI / 2), woodP);
          c.base.pop();
        }
        break;
      }
      case 'growing': {
        const a = footAngle();
        crystalCluster(c.base, T(Math.sin(a) * (c.footR - 0.1), c.footTop - 0.1, Math.cos(a) * (c.footR - 0.1)), 0.45 + n * 0.15, 6, cryP(s, 0.9), c.seed + 5);
        c.d.parts.push({ geo: (() => { const g = new GeoBuilder(c.seed + 81); g.aoBase = -100; g.add(sphere(0.18, 1), null, { ...cryP(s, 1.4), smooth: true }); return g.build(); })(), parent: 'root', pos: v3(Math.sin(a) * (c.footR - 0.1), c.footTop + 0.9, Math.cos(a) * (c.footR - 0.1)), anim: { kind: 'pulse', amp: 0.35, speed: 0.6 } });
        break;
      }
      case 'overcharge': {
        // capacitor jars (glass with glowing core) wired to the tower
        for (let k = 0; k < Math.min(4, 1 + n); k++) {
          const a = footAngle();
          const px = Math.sin(a) * (c.footR - 0.1), pz = Math.cos(a) * (c.footR - 0.1);
          c.base.push(T(px, c.footTop, pz));
          c.base.add(cyl(0.16, 0.18, 0.08, 10), T(0, 0.04, 0), { c: s.trim, r: 0.3, m: 1 });
          c.base.add(cyl(0.13, 0.13, 0.5, 10), T(0, 0.33, 0), { c: 0x9ab0b8, r: 0.1, m: 0.1, e: 0.4, ec: s.glow });
          c.base.add(cyl(0.05, 0.05, 0.45, 6), T(0, 0.33, 0), { c: s.crystal, e: 3.4, ec: s.glow });
          c.base.add(cyl(0.16, 0.14, 0.08, 10), T(0, 0.62, 0), { c: s.trim, r: 0.3, m: 1, h: 1 });
          c.base.add(cone(0.03, 0.25, 4), T(0, 0.78, 0), { c: 0xc0703a, r: 0.3, m: 1 });
          c.base.pop();
          c.d.vents.push(v3(px, c.footTop + 0.8, pz));
        }
        break;
      }
      case 'rapid': {
        const g = new GeoBuilder(c.seed + 82); g.aoBase = -100;
        g.add(cog(0.28, 9, 0.07), T(0, 0, 0, 0, Math.PI / 2), { c: s.trim, r: 0.3, m: 1 });
        g.add(cog(0.16, 7, 0.08), T(0.0, 0.3, 0.24, 0, Math.PI / 2), ironHiP);
        if (hs.parent === 'head') c.d.parts.push({ geo: g.build(), parent: 'head', pos: v3(-(hs.r + 0.08), hs.top * 0.55, -0.1), anim: { kind: 'spin', axis: v3(1, 0, 0), speed: 2, fire: 12 } });
        else c.d.parts.push({ geo: g.build(), parent: 'root', pos: v3(-(c.bodyR + 0.08), c.bodyTop - 0.4, 0), anim: { kind: 'spin', axis: v3(1, 0, 0), speed: 2, fire: 12 } });
        break;
      }
      case 'giant': {
        // a heavier crown crystal; head scaling is applied in designTower
        H.add(crystal(0.2, 0.7), T(-hs.r * 0.45, hs.top, -hs.r * 0.35, 0.2, 0, 0.25), cryP(s, 1.1));
        H.add(cyl(0.22, 0.28, 0.1, 6), T(-hs.r * 0.45, hs.top, -hs.r * 0.35), trimP(s));
        break;
      }
      case 'lingering': {
        // residue drip: a hanging cauldron leaking glowing residue onto the foot
        const a = footAngle();
        const px = Math.sin(a) * (c.footR - 0.15), pz = Math.cos(a) * (c.footR - 0.15);
        c.base.push(T(px, c.footTop, pz, 0, a));
        for (const sx of [-1, 1]) c.base.add(cyl(0.025, 0.025, 0.9, 5), T(sx * 0.28, 0.42, 0, 0, 0, sx * -0.2), woodDkP);
        c.base.add(box(0.5, 0.04, 0.04), T(0, 0.85, 0), ironP);
        c.base.add(lathe([[0.02, 0], [0.2, 0.05], [0.22, 0.2], [0.18, 0.28]], 10), T(0, 0.35, 0), ironP);
        c.base.add(cyl(0.17, 0.17, 0.02, 10), T(0, 0.6, 0), { c: s.crystal, e: 2.5, ec: s.glow });
        c.base.add(cyl(0.25, 0.3, 0.02, 12), T(0, 0.01, 0), { c: s.crystal, e: 1.8, ec: s.glow, r: 0.3 });
        c.base.pop();
        c.d.emitters.push({ pos: v3(px, c.footTop + 0.65, pz), kind: 'bubble', rate: 1.5, color: s.glow });
        break;
      }
      case 'duplicate': {
        // twin floating crystal mirroring the crown
        const g = new GeoBuilder(c.seed + 83); g.aoBase = -100;
        g.add(crystal(0.14, 0.5), T(-0.35, -0.25, 0), cryP(s, 1.1));
        g.add(crystal(0.14, 0.5), T(0.35, -0.25, 0), cryP(s, 1.1));
        g.add(torus(0.5, 0.015, 3, 24), T(0, 0, 0, Math.PI / 2), { c: s.crystal, e: 1.6, ec: s.glow });
        c.d.parts.push({ geo: g.build(), parent: 'root', pos: v3(0, c.d.height + 0.3, 0), anim: { kind: 'spin', axis: v3(0, 1, 0), speed: -1.1, fire: 3 } });
        c.d.height += 0.4;
        break;
      }
      case 'shatter': {
        // jagged broken shards ring
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * Math.PI * 2 + 0.2;
          const l = 0.35 + c.rnd() * 0.4;
          c.base.add(crystal(0.08, l, 3, 0.5), T(Math.sin(a) * (c.footR + 0.25), c.footTop - 0.35, Math.cos(a) * (c.footR + 0.25), Math.cos(a) * 0.7, c.rnd(), -Math.sin(a) * 0.7), { c: 0xd8e8f0, r: 0.15, e: 0.8, ec: s.glow, j: 0.15 });
        }
        break;
      }
      case 'resonator': {
        // amplifier: a slowly rotating ring of violet crystal clusters around the head
        const vio: Paint = { c: 0xc9a8ff, r: 0.15, e: 2.4, ec: 0xc9a8ff, j: 0.1 };
        const g = new GeoBuilder(c.seed + 86); g.aoBase = -100;
        const rr = Math.max(hs.r, 0.7) + 0.55;
        const nc = 6;
        for (let k = 0; k < nc; k++) {
          const a = (k / nc) * Math.PI * 2;
          crystalCluster(g, T(Math.sin(a) * rr, (k % 2) * 0.12, Math.cos(a) * rr, Math.cos(a) * 0.5, 0, -Math.sin(a) * 0.5), 0.28, 2, vio, c.seed + 60 + k);
        }
        g.add(torus(rr, 0.022, 3, 40), T(0, 0.05, 0, Math.PI / 2), { ...vio, e: 1.6 });
        const y = hs.parent === 'head' ? c.d.headPos.y + hs.top * c.d.headScale * 0.5 : c.bodyTop + 0.3;
        c.d.parts.push({ geo: g.build(), parent: 'root', pos: v3(0, y, 0), anim: { kind: 'spin', axis: v3(0, 1, 0), speed: 0.3, fire: 0.6 } });
        if (n >= 2) {
          // faint 14 m resonance field on the ground (compensating the tower's level scale)
          const fg = new GeoBuilder(c.seed + 87); fg.aoBase = -100;
          const R = 14 / c.d.scale;
          fg.add(torus(R, 0.035, 3, 128), T(0, 0, 0, Math.PI / 2), { c: 0x2a2040, r: 0.9, e: 0.7, ec: 0xc9a8ff });
          for (let k = 0; k < 24; k++) {
            const a = (k / 24) * Math.PI * 2;
            fg.add(box(0.35, 0.03, 0.08), T(Math.sin(a) * (R - 0.35), 0, Math.cos(a) * (R - 0.35), 0, a), { c: 0x2a2040, e: 1.1, ec: 0xc9a8ff });
          }
          c.d.parts.push({ geo: fg.build(), parent: 'root', pos: v3(0, 0.12, 0), anim: { kind: 'spin', axis: v3(0, 1, 0), speed: 0.05 }, selOnly: true });
        }
        break;
      }
      case 'serrated': {
        // circular saws on both flanks, blood on the teeth
        for (const sx of [-1, 1]) {
          const g = new GeoBuilder(c.seed + 95); g.aoBase = -100;
          g.add(cog(0.46 + 0.05 * n, 11, 0.07), T(0, 0, 0, 0, Math.PI / 2), { c: 0xb01418, r: 0.35, m: 0.6, e: 0.25, ec: 0xff2010 });
          g.add(cyl(0.36, 0.36, 0.1, 18), T(0, 0, 0, 0, 0, Math.PI / 2), steelP);
          g.add(cyl(0.1, 0.1, 0.16, 8), T(0, 0, 0, 0, 0, Math.PI / 2), trimP(s));
          const onHead = hs.parent === 'head';
          c.d.parts.push({ geo: g.build(), parent: hs.parent, pos: v3(sx * (hs.r + 0.12), onHead ? hs.top * 0.6 : hs.top - 0.3, onHead ? 0.3 : 0), anim: { kind: 'spin', axis: v3(1, 0, 0), speed: 1.2, fire: 14 }, shadow: true });
        }
        break;
      }
      case 'hex': {
        // a cursed hexagram standing behind the weapon, tilted so the gameplay camera sees its face
        const V: Paint = { c: 0x2a0a3e, r: 0.4, e: 2.6, ec: 0xb03cff }, rr = 0.62 + 0.08 * Math.min(3, n);
        H.push(T(0, hs.top + 0.35, -hs.r - 0.25, -0.85));
        H.add(torus(rr, 0.055, 5, 26), null, V);
        for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + Math.PI / 6; H.add(box(rr * 1.73, 0.05, 0.05), T(Math.sin(a) * rr * 0.5, Math.cos(a) * rr * 0.5, 0, 0, 0, -a), V); }
        H.pop();
        H.add(cyl(0.05, 0.07, hs.top + 0.35, 6), T(0, (hs.top + 0.35) / 2, -hs.r - 0.25), ironP);
        break;
      }
      case 'catalyst': {
        // alchemist's flask of volatile amber on the foot, with a copper pipe up the wall
        const a = footAngle(), px = Math.sin(a) * (c.footR + 0.05), pz = Math.cos(a) * (c.footR + 0.05), y = c.footTop, k = 1 + 0.15 * (n - 1);
        c.base.add(cyl(0.34, 0.4, 0.14, 8), T(px, y + 0.07, pz), ironP);
        c.base.add(sphere(0.4 * k, 2), T(px, y + 0.5, pz), { c: 0xff8a1a, r: 0.12, e: 1.5, ec: 0xff6a00, smooth: true });
        c.base.add(cyl(0.1, 0.14, 0.45, 8), T(px, y + 1.05, pz), { c: 0xffc070, r: 0.12, e: 0.8, ec: 0xff8a1a });
        c.base.add(torus(0.13, 0.04, 5, 12), T(px, y + 1.25, pz, Math.PI / 2), { c: 0xc0703a, r: 0.3, m: 1 });
        c.d.emitters.push({ pos: v3(px, y + 1.35, pz), kind: 'bubble', rate: 5, color: 0xff9a30 });
        break;
      }
      case 'vortex': {
        const g = new GeoBuilder(c.seed + 84); g.aoBase = -100;
        g.add(sphere(0.3, 2), null, { c: 0x050308, r: 0.2, m: 0.5, smooth: true });
        for (let k = 0; k < 3; k++) g.add(torus(0.42 + k * 0.1, 0.02 + 0.01 * (2 - k), 3, 32), T(0, 0, 0, Math.PI / 2 + 0.25 * k, 0, 0.2 * k), { c: 0x5a2aff, e: 2.8 - k * 0.6, ec: k === 0 ? 0xc9a6ff : 0x8a4dff });
        for (let k = 0; k < 6; k++) { const a = k * 1.047; g.add(octa(0.04), T(Math.sin(a) * 0.7, 0, Math.cos(a) * 0.7), { c: 0xc9a6ff, e: 2.4, ec: 0xc9a6ff }); }
        c.d.parts.push({ geo: g.build(), parent: 'root', pos: v3(c.bodyR + 0.4, c.d.height - 0.2, -0.6), anim: { kind: 'spin', axis: v3(0.2, 1, 0.1).normalize(), speed: 2.2, fire: 6 } });
        break;
      }
    }
  }
}

// Level aura: floating rune rings (L3 / L6 / L9) and orbiting runestones (L8+), merged into one
// slowly spinning part so a maxed tower costs one extra draw call. Reads as "power" from far away.
// ============================================================ CC0 kit dressing
// KayKit pieces (see kit.ts / docs/research/assets.md) merged into the tower's static geometry: they add
// hand-modelled detail and delivery-specific props without extra draw calls. Before the kit has loaded
// (or if it fails) towers keep their procedural look.

/** Use a kit building as the tower body: footprint width `w`, height `h` from `y0` (stretched to fit). */
function kitBody(c: Ctx, id: KitId, y0: number, h: number, w: number, sink = 0): boolean {
  const k = kit(id);
  if (!k) return false;
  const sxz = w / Math.max(k.size.x, k.size.z);
  const sy = h / k.size.y;
  const cx = (k.box.min.x + k.box.max.x) / 2, cz = (k.box.min.z + k.box.max.z) / 2;
  c.base.push(T(0, y0 - sink, 0, 0, Math.PI / 6, 0, sxz, sy, sxz));
  c.base.add(k.geo, T(-cx, -k.box.min.y, -cz), { c: 0xffffff, vc: true, smooth: true, j: 0.03, r: 0.88 });
  c.base.pop();
  return true;
}

// ============================================================ archetype weapons (docs/design/archetypes.md)
// Longshot, Rail Slug and Spin-Up rebuild the weapon itself, so the role reads from its silhouette at the
// gameplay camera (about 6 px per metre). Lengths come from barrelLength (src/sim/muzzles.ts): the sim fires
// from the tip modelled here.
// pale, only half metallic: a full metal goes black against the ground when nothing bright reflects in it
const STEEL = 0xb4bac4;
const steelP: Paint = { c: STEEL, r: 0.42, m: 0.35, j: 0.03 };
/** along +z: a tube from z0 to z1 */
const tube = (b: GeoBuilder, r0: number, r1: number, z0: number, z1: number, y: number, p: Paint, seg = 10, x = 0) => b.add(cyl(r1, r0, z1 - z0, seg), T(x, y, (z0 + z1) / 2, Math.PI / 2), p);

/** Telescopic sight along +z: brass tube, flared bells, a glowing objective and a glow ring that reads from above. */
function scope(b: GeoBuilder, s: ElementStyle, x: number, y: number, z: number, len: number, r: number) {
  const z0 = z - len / 2, z1 = z + len / 2;
  tube(b, r, r, z0, z1, y, { c: GOLD, r: 0.4, m: 0.45 }, 10, x);
  tube(b, r, r * 1.6, z1 - 0.02, z1 + r * 1.7, y, ironP, 12, x);
  tube(b, r * 1.35, r, z0 - r * 1.1, z0 + 0.02, y, ironP, 10, x);
  tube(b, r * 1.35, r * 1.35, z1 + r * 1.6, z1 + r * 1.8, y, cryP(s, 1.4), 12, x);
  tube(b, r * 1.12, r * 1.12, z - 0.09, z + 0.09, y, cryP(s, 1.1), 10, x);
  b.add(cyl(r * 0.55, r * 0.55, r * 1.1, 8), T(x, y + r * 1.2, z - len * 0.2), ironHiP);
}

/** Rotating barrel cluster along +z, wound up by Tower.spin. Alternate barrels are brass, so the turning shows. */
function barrelCluster(c: Ctx, parent: ParentId, y: number, z0: number, len: number, R: number, r: number, nb: number, glowSlots: boolean, fire = 0) {
  const s = c.el, g = new GeoBuilder(c.seed + 90); g.aoBase = -100;
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2, x = Math.cos(a) * R, yy = Math.sin(a) * R;
    tube(g, r, r * 0.92, 0, len - 0.02, yy, i % 2 ? { c: GOLD, r: 0.4, m: 0.45, h: 1 } : { ...steelP, h: 1 }, 8, x);
    tube(g, r * 0.6, r * 0.6, len - 0.02, len, yy, cryP(s, 1), 8, x);
    if (glowSlots) { const b2 = a + Math.PI / nb; g.add(box(0.05, 0.05, len * 0.8), T(Math.cos(b2) * R, Math.sin(b2) * R, len * 0.45), cryP(s, 1.2)); }
  }
  for (const f of [0.04, 0.42, 0.86]) tube(g, R + r * 1.25, R + r * 1.25, len * f, len * f + 0.09, 0, f === 0.42 ? gunTrimP(s) : ironHiP, 14);
  tube(g, 0.08, 0.08, 0, len - 0.05, 0, ironP, 6);
  c.d.parts.push({ geo: g.build(), parent, pos: v3(0, y, z0), anim: { kind: 'spin', axis: v3(0, 0, 1), speed: 0.5, fire, wind: 26 }, shadow: true });
}

/** Gatling: six short barrels that turn as it fires. Longshot, Rail Slug and Spin-Up make it a long rifle, a pair of charged rails, a rotary cannon, or any mix. */
function gunHead(c: Ctx) {
  const s = c.el, d = c.d, H = c.head!, P = c.pitch!, R = c.recoil!;
  const sniper = c.count('longshot'), rail = c.count('rail'), spin = c.count('spinup');
  const L = barrelLength(MUZZLE.bolt!, c.r.mods), Y = 0.2; // the line of fire runs 0.2 above the trunnion
  H.add(cyl(0.95, 1.0, 0.16, 20), T(0, 0.08, 0), tableP);
  bands(H, 0.98, 0.15, gunTrimP(s), 16);
  for (const sx of [-1, 1]) {
    H.add(chamferBox(0.16, 0.8, 0.75, 0.05), T(sx * 0.46, 0.5, 0), ironHiP);
    H.add(cyl(0.15, 0.15, 0.1, 10), T(sx * 0.57, 0.62, 0, 0, 0, Math.PI / 2), gunTrimP(s));
  }
  c.headR = 0.75; c.headTop = 0.8; c.headFront = 0.5;
  d.pitchPos.set(0, 0.62, 0);
  P.add(cyl(0.09, 0.09, 1.0, 8), T(0, 0, 0, 0, 0, Math.PI / 2), ironP);
  P.add(crystal(0.16, 0.5), T(0, Y + 0.2, -0.62), cryP(s));
  // receiver
  R.add(chamferBox(0.5, 0.46, 1.15, 0.07), T(0, Y - 0.03, -0.12), gunP);
  R.add(chamferBox(0.54, 0.1, 0.9, 0.03), T(0, Y + 0.2, -0.12), gunTrimP(s));
  if (spin) {
    // rotary cannon: motor drum, barrel cluster, twin ammunition drums
    tube(R, 0.42, 0.42, 0.36, 0.56, Y, gunP, 14);
    tube(R, 0.44, 0.44, 0.42, 0.5, Y, gunTrimP(s), 14);
    barrelCluster(c, 'recoil', Y, 0.56, L - 0.56, 0.25, 0.1, 6, rail > 0);
    for (const sx of spin > 1 ? [-1, 1] : [1]) {
      R.add(cyl(0.36, 0.36, 0.42, 14), T(sx * 0.5, Y - 0.05, -0.38, 0, 0, Math.PI / 2), gunTrimP(s));
      R.add(cyl(0.25, 0.25, 0.46, 12), T(sx * 0.5, Y - 0.05, -0.38, 0, 0, Math.PI / 2), cryP(s, 0.7));
      for (let k = 0; k < 5; k++) R.add(box(0.12, 0.05, 0.07), T(sx * (0.45 - k * 0.06), Y + 0.2 + Math.sin(k / 4 * Math.PI) * 0.12, -0.2 + k * 0.06), { c: GOLD, r: 0.3, m: 1 });
    }
    for (let k = 0; k < 4; k++) d.steam.push(v3((k & 1 ? 1 : -1) * 0.3, Y + 0.15, 0.7 + k * (L - 0.9) / 4));
  } else if (rail) {
    // two charged rails with the slug channel glowing between them, clamped by coil yokes
    const z0 = 0.4, len = L - z0;
    for (const sx of [-1, 1]) {
      R.add(chamferBox(0.13, 0.36, len, 0.03), T(sx * 0.2, Y, z0 + len / 2), steelP);
      R.add(box(0.15, 0.06, len * 0.98), T(sx * 0.2, Y + 0.2, z0 + len / 2), gunTrimP(s));
    }
    R.add(box(0.2, 0.08, len - 0.06), T(0, Y, z0 + len / 2), cryP(s, 1.5));
    const ny = Math.max(3, Math.round(len / 0.55));
    for (let k = 0; k < ny; k++) {
      const z = z0 + 0.12 + k * (len - 0.5) / (ny - 1);
      for (const sy of [-1, 1]) R.add(chamferBox(0.66, 0.1, 0.16, 0.03), T(0, Y + sy * 0.25, z), ironP);
      for (const sx of [-1, 1]) R.add(cyl(0.07, 0.07, 0.42, 8), T(sx * 0.34, Y, z), { c: 0xc0703a, r: 0.3, m: 1, e: 0.8, ec: s.glow });
    }
  } else if (!sniper) {
    // hand-cranked look: a drum of barrels in an open jacket, a round magazine on top
    tube(R, 0.4, 0.4, 0.32, 0.5, Y, gunP, 14);
    tube(R, 0.42, 0.42, 0.38, 0.45, Y, gunTrimP(s), 14);
    barrelCluster(c, 'recoil', Y, 0.5, L - 0.5, 0.24, 0.095, 6, false, 26);
    R.add(cyl(0.34, 0.34, 0.2, 14), T(0, Y + 0.42, -0.2), gunTrimP(s));
    R.add(cyl(0.24, 0.24, 0.24, 12), T(0, Y + 0.42, -0.2), cryP(s, 0.8));
    for (const sx of [-1, 1]) R.add(cyl(0.035, 0.035, 0.42, 6), T(sx * 0.2, Y, -0.86, 0.5), ironP); // spade grips
  } else {
    // rifle barrel: tapered, banded, with a slotted muzzle brake
    tube(R, 0.2, 0.2, 0.4, 0.95, Y, gunP);
    tube(R, 0.155, 0.115, 0.9, L - 0.38, Y, { ...steelP, h: 0.6 });
    for (let z = 1.25; z < L - 0.6; z += 0.6) tube(R, 0.17, 0.17, z, z + 0.08, Y, gunTrimP(s));
    for (let k = 0; k < 3; k++) tube(R, 0.22 - k * 0.012, 0.22 - k * 0.012, L - 0.4 + k * 0.13, L - 0.31 + k * 0.13, Y, k === 1 ? gunTrimP(s) : ironP);
    tube(R, 0.1, 0.1, L - 0.42, L, Y, cryP(s, 1.2), 8);
    // folded bipod
    for (const sx of [-1, 1]) R.add(cyl(0.03, 0.045, 1.0, 6), T(sx * 0.17, Y - 0.24, L * 0.5, Math.PI / 2 - 0.25, 0, 0), steelP);
  }
  if (sniper) {
    // shoulder stock and a long sight on two mounts
    R.add(chamferBox(0.24, 0.3, 0.95, 0.06), T(0, Y - 0.1, -1.1, 0.12), woodP);
    R.add(chamferBox(0.28, 0.5, 0.14, 0.04), T(0, Y - 0.16, -1.58), ironP);
    const y = Y + (spin || rail ? 0.62 : 0.52), r = 0.13 + 0.03 * Math.min(2, sniper - 1);
    for (const z of [-0.25, 0.3]) R.add(chamferBox(0.1, y - Y - 0.1, 0.12, 0.02), T(0, (y + Y) / 2, z), ironP);
    scope(R, s, 0, y, 0.05, 1.15, r);
  }
  d.muzzle.set(0, Y, L);
  d.crown = v3(0, Y + 0.35, -0.62); d.crownParent = 'pitch';
  d.recoilDist = spin ? 0.08 : sniper ? 0.5 : rail ? 0.2 : 0.1; // a rifle kicks, a rotary gun shudders
  d.vents.push(v3(0.9, c.bodyTop + 0.6, 0), v3(-0.9, c.bodyTop + 0.6, 0));
  d.headScale = 1.2;
  d.height = c.bodyTop + 1.8;
}

/** a barbed harpoon along +z, its point at `tip` */
export function harpoonShape(g: GeoBuilder, s: ElementStyle, y: number, tip: number, len: number) {
  const z0 = tip - len, hi: Paint = { ...steelP, c: 0xd3d8e0, h: 0.3 };
  tube(g, 0.075, 0.075, z0, tip - 0.5, y, steelP, 8);
  for (const z of [z0 + 0.1, tip - 0.95]) tube(g, 0.12, 0.12, z, z + 0.14, y, trimP(s), 8);
  g.add(cone(0.2, 0.62, 4), T(0, y, tip - 0.31, Math.PI / 2), hi);
  tube(g, 0.13, 0.13, tip - 0.68, tip - 0.6, y, cryP(s, 1.5), 8);
  for (const [bx, by] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    // swept back: they let it in and not out
    g.add(cone(0.06, 0.46, 4), T(bx * 0.2, y + by * 0.2, tip - 0.72, -Math.PI / 2 + by * 0.6, 0, 0).multiply(T(0, 0, 0, 0, 0, bx * 0.6)), hi);
  }
}

/** Longshot / Spin-Up on the other weapons: a longer barrel or a turning mechanism. Runs before modDress, which reads the muzzle. */
function archetypeWeapon(c: Ctx) {
  const s = c.el, d = c.d, dl = c.r.delivery;
  const sniper = c.count('longshot'), spin = c.count('spinup');
  if (dl === 'bolt' || (!sniper && !spin)) return;
  const rig = MUZZLE[dl], L0 = d.muzzle.z, L = rig ? barrelLength(rig, c.r.mods) : 0;
  if (rig) d.muzzle.z = L;
  if (dl === 'cannon') {
    const R = c.recoil!;
    // howitzer: the mortar's mouth grows into a long banded barrel
    R.add(lathe([[0.33, L0 - 0.3], [0.44, L0 - 0.12], [0.37, L0 + 0.1], [0.33, L - 0.25], [0.44, L - 0.18], [0.44, L], [0.27, L + 0.01], [0.25, L0]], 16), T(0, 0, 0, Math.PI / 2), { ...steelP, h: 0.8 });
    for (let z = L0 + 0.12; z < L - 0.3; z += 0.35) R.add(torus(0.37, 0.05, 5, 18), T(0, 0, z), trimP(s));
    if (sniper) { R.add(chamferBox(0.12, 0.2, 0.14, 0.02), T(0, 0.55, 0), ironP); scope(R, s, 0, 0.72, 0.1, 1.0, 0.13); }
    if (spin) {
      // revolver cylinder: five shells turning round the breech
      const g = new GeoBuilder(c.seed + 91); g.aoBase = -100;
      for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; tube(g, 0.17, 0.17, -0.3, 0.3, Math.sin(a) * 0.62, i % 2 ? { ...trimP(s), h: 1 } : { ...steelP, h: 1 }, 10, Math.cos(a) * 0.62); tube(g, 0.1, 0.1, 0.3, 0.33, Math.sin(a) * 0.62, cryP(s, 1.1), 8, Math.cos(a) * 0.62); }
      for (const z of [-0.24, 0.2]) g.add(torus(0.62, 0.05, 5, 20), T(0, 0, z), ironP);
      d.parts.push({ geo: g.build(), parent: 'recoil', pos: v3(0, 0, -0.05), anim: { kind: 'spin', axis: v3(0, 0, 1), speed: 0.3, fire: 0, wind: 14 }, shadow: true });
      d.steam.push(v3(0.5, 0.4, 0), v3(-0.5, 0.4, 0), v3(0, 0.4, L));
    }
  } else if (dl === 'beam' && sniper) {
    // refractor telescope: lens rings on three rods in front of the lens
    const R = c.recoil!;
    const n = 3;
    for (let k = 1; k <= n; k++) { const z = 0.1 + (L - 0.1) * k / n, r = 0.42 - 0.05 * k; R.add(torus(r, 0.055, 6, 22), T(0, 0, z), k === n ? trimP(s) : ironHiP); }
    for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + Math.PI / 6; tube(R, 0.035, 0.035, 0.1, L, Math.sin(a) * 0.36, trimP(s), 6, Math.cos(a) * 0.36); }
    R.add(sphere(0.24, 2), T(0, 0, L - 0.02, 0, 0, 0, 1, 1, 0.25), { c: s.crystal, r: 0.1, e: s.glowI * 0.8, ec: s.glow, smooth: true });
  } else if (dl === 'arc') {
    const H = c.head!, copper: Paint = { c: 0xc0703a, r: 0.3, m: 1, h: 0.5 };
    if (sniper) {
      // discharge lance: a long rod with insulator discs and a charged point
      tube(H, 0.09, 0.06, L0 - 0.15, L - 0.12, 0.15, copper, 8);
      for (let z = L0 + 0.05; z < L - 0.2; z += 0.24) tube(H, 0.2, 0.2, z, z + 0.06, 0.15, { c: 0xd9d0bd, r: 0.4 }, 12);
      H.add(sphere(0.13, 1), T(0, 0.15, L - 0.12), { ...cryP(s, 1.6), smooth: true });
      scope(H, s, 0, 0.72, 0.1, 0.9, 0.12);
      H.add(chamferBox(0.1, 0.25, 0.12, 0.02), T(0, 0.55, 0.1), ironP);
    }
    if (spin) {
      const g = new GeoBuilder(c.seed + 92); g.aoBase = -100;
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; g.add(chamferBox(0.1, 0.1, 0.45, 0.02), T(Math.sin(a) * 0.95, 0, Math.cos(a) * 0.95, 0, a), i % 2 ? copper : steelP); g.add(sphere(0.12, 1), T(Math.sin(a) * 1.2, 0, Math.cos(a) * 1.2), { ...cryP(s, 1.2), smooth: true }); }
      g.add(torus(0.8, 0.05, 5, 24), T(0, 0, 0, Math.PI / 2), ironHiP);
      d.parts.push({ geo: g.build(), parent: 'root', pos: v3(0, d.headPos.y - 0.12, 0), anim: { kind: 'spin', axis: v3(0, 1, 0), speed: 0.4, fire: 0, wind: 18 }, shadow: true });
      d.steam.push(v3(0.6, 0.4, 0), v3(-0.6, 0.4, 0));
    }
  } else if (!rig) {
    // bodies without a barrel: a spyglass on a tripod, and a flywheel on the flank
    if (sniper) {
      const y = c.bodyTop + 0.75, g = c.base;
      g.push(T(c.bodyR * 0.5, y, c.bodyR * 0.55, -0.3, 0.3));
      scope(g, s, 0, 0, 0, 1.5, 0.17);
      g.pop();
      for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; g.add(cyl(0.035, 0.05, 0.85, 5), T(c.bodyR * 0.5 + Math.sin(a) * 0.16, y - 0.42, c.bodyR * 0.55 + Math.cos(a) * 0.16, -Math.cos(a) * 0.35, 0, Math.sin(a) * 0.35), ironP); }
    }
  }
  if (spin && dl !== 'cannon' && dl !== 'arc') {
    const g = new GeoBuilder(c.seed + 93); g.aoBase = -100;
    g.add(cog(0.62, 12, 0.14), T(0, 0, 0, 0, Math.PI / 2), trimP(s));
    for (let i = 0; i < 3; i++) g.add(sphere(0.12, 1), T(0.1, Math.sin(i * 2.094) * 0.4, Math.cos(i * 2.094) * 0.4), { ...cryP(s, 1.1), smooth: true });
    const y = Math.min(c.bodyTop - 0.4, c.footTop + 1.8);
    d.parts.push({ geo: g.build(), parent: 'root', pos: v3(c.bodyR + 0.16, y, 0), anim: { kind: 'spin', axis: v3(1, 0, 0), speed: 0.5, fire: 0, wind: 16 }, shadow: true });
    d.steam.push(v3(c.bodyR + 0.3, y + 0.5, 0));
  }
}

/** Stack modular kit storeys (Kenney castle kit) from y0 to y0+h, footprint w; false if any piece is missing. */
function kitStack(c: Ctx, ids: KitId[], y0: number, h: number, w: number, yaw = 0, b: GeoBuilder = c.base): boolean {
  const ks = ids.map((id) => kit(id));
  if (ks.some((k) => !k)) return false;
  const H = ks.reduce((n, k) => n + k!.size.y, 0);
  const sxz = w / Math.max(ks[0]!.size.x, ks[0]!.size.z), sy = h / H;
  let y = y0;
  for (const k of ks) {
    const cx = (k!.box.min.x + k!.box.max.x) / 2, cz = (k!.box.min.z + k!.box.max.z) / 2;
    b.push(T(0, y, 0, 0, yaw, 0, sxz, sy, sxz));
    b.add(k!.geo, T(-cx, -k!.box.min.y, -cz), { c: 0xffffff, vc: true, smooth: true, j: 0.03, r: 0.88 });
    b.pop();
    y += k!.size.y * sy;
  }
  return true;
}

function kitDress(c: Ctx) {
  if (!kit('barrel')) return;
  const b = c.base, L = c.level;
  const fr = c.footR, ft = c.footTop;
  // ring placement around the foundation, leaving the front (+z) clear for the trigger plate
  const at = (a: number, rr = fr + 0.45) => [Math.sin(a) * rr, Math.cos(a) * rr] as const;
  const prop = (id: KitId, a: number, o: { h?: number; w?: number; rr?: number; yaw?: number } = {}) => {
    const [x, z] = at(a, o.rr);
    kitAdd(b, id, x, 0, z, a + (o.yaw ?? 0) + c.rnd() * 0.5, o);
  };
  // wall torches on the body (two, flanking the back) and kit rocks bedding the foundation
  const tr = Math.max(c.bodyR, 0.7) + 0.02;
  for (const a of [Math.PI * 0.75, -Math.PI * 0.75]) kitAdd(b, 'd_torch', Math.sin(a) * tr, Math.min(c.bodyTop - 0.7, ft + 1.6), Math.cos(a) * tr, a, { h: 0.55 });
  for (let i = 0; i < 3; i++) prop((['rock_a', 'rock_b', 'rock_c'] as const)[i], 1.9 + i * 1.2, { w: 0.5 + c.rnd() * 0.25, rr: fr + 0.15 });
  switch (c.r.delivery) {
    case 'bolt':
      prop('weaponrack', Math.PI * 0.62, { h: 0.85 });
      prop('crate', -Math.PI * 0.6, { h: 0.5 });
      prop('barrel', Math.PI * 0.95, { h: 0.6 });
      break;
    case 'wrecker':
      prop('barrel', Math.PI * 0.8, { h: 0.6 }); prop('crate', -Math.PI * 0.75, { h: 0.55 });
      break;
    case 'spring':
      prop('crate', Math.PI * 0.72, { h: 0.55 }); prop('barrel', -Math.PI * 0.7, { h: 0.6 });
      break;
    case 'boulder':
      for (let i = 0; i < 4; i++) prop('boulder', Math.PI * 0.8 + i * 0.24, { w: 0.5 + (i % 2) * 0.2, rr: fr + 0.4 + (i % 2) * 0.25 });
      break;
    case 'harpoon':
      prop('weaponrack', Math.PI * 0.62, { h: 1.0 });
      prop('crate', -Math.PI * 0.62, { h: 0.6 });
      break;
    case 'cannon':
      for (let i = 0; i < 3; i++) prop('boulder', -Math.PI * 0.55 + i * 0.22, { w: 0.42, rr: fr + 0.35 + (i % 2) * 0.3 });
      prop('barrel', Math.PI * 0.6, { h: 0.6 });
      prop('d_keg', Math.PI * 0.82, { h: 0.55 });
      break;
    case 'beam':
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; const [x, z] = at(a, fr - 0.05); kitAdd(b, 'h_pillar', x, ft - 0.05, z, a, { h: 1.1 }); }
      break;
    case 'arc':
      for (const a of [Math.PI * 0.6, -Math.PI * 0.6]) prop('h_lantern', a, { h: 1.2 });
      prop('crate', Math.PI, { h: 0.5 });
      break;
    case 'nova':
      prop('h_shrine', Math.PI, { h: 0.9, rr: fr + 0.5 });
      break;
    case 'mine':
      // the shaft head: a squat kit mine building behind the press
      kitAdd(b, 'mine', 0, 0, -fr - 0.6, Math.PI, { w: 2.4 });
      prop('stone_pile', Math.PI * 0.55, { w: 0.9 });
      prop('barrel', -Math.PI * 0.6, { h: 0.6 });
      break;
    case 'summon':
      // kennel / portal: a crypt behind the kiln and a gate arch standing in front of the mouth
      if (!kit('h_arch_gate')) kitAdd(b, 'h_crypt', 0, 0, -fr - 0.9, 0, { w: 2.2 });
      for (const a of [Math.PI * 0.7, -Math.PI * 0.7]) prop('h_post_skull', a, { h: 1.0 });
      break;
    case 'prism':
      for (const a of [Math.PI * 0.6, -Math.PI * 0.6]) prop('h_lantern', a, { h: 1.0 });
      break;
    case 'meteor':
      prop('scaffolding', Math.PI * 0.78, { h: 1.6, rr: fr + 0.6 });
      prop('d_chest', -Math.PI * 0.62, { h: 0.45 });
      break;
  }
  // tier regalia from kit pieces: L5+ a war flag on the body, L8+ a stacked banner
  if (L >= 5 && c.r.delivery !== 'prism') kitAdd(b, 'flag', -tr * 0.7, c.bodyTop - 0.05, -tr * 0.7, Math.PI * 0.25, { h: 1.1 + (L >= 8 ? 0.5 : 0) });
}

// Siege: fallen masonry scattered around the foot, shown only while the tower is wrecked.
function wreckRubble(c: Ctx) {
  const s = c.el;
  const g = new GeoBuilder(c.seed + 150); g.aoBase = -100;
  const n = 8 + (c.seed % 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + c.rnd() * 0.6;
    const rr = c.footR + 0.3 + c.rnd() * 1.1;
    const sz = 0.3 + c.rnd() * 0.3;
    g.add(chamferBox(sz * (1.2 + c.rnd() * 0.6), sz * 0.75, sz, 0.05), T(Math.sin(a) * rr, sz * 0.3, Math.cos(a) * rr, (c.rnd() - 0.5) * 0.5, c.rnd() * 3, (c.rnd() - 0.5) * 0.5), stoneP(s, i % 2 === 0));
  }
  // a couple of blocks lodged on the foundation step
  for (let i = 0; i < 3; i++) {
    const a = c.rnd() * Math.PI * 2;
    g.add(chamferBox(0.32, 0.22, 0.26, 0.04), T(Math.sin(a) * (c.footR - 0.15), c.footTop + 0.1, Math.cos(a) * (c.footR - 0.15), c.rnd() * 0.4, c.rnd() * 3, 0), stoneP(s, true));
  }
  c.d.parts.push({ geo: g.build(), parent: 'root', pos: v3(0, 0, 0), anim: { kind: 'bob', speed: 0, amp: 0 }, shadow: true, wreckOnly: true });
}

// Spec tier markers: one tall vertical element above the crown per chosen spec tier, in the element
// colour with a gold rim, sized to read at game distance (tier 1 crystal spire, tier 2 orbiting
// runestones, tier 3 a war banner on a gilded pole). The signature pieces from specDress add detail.
function tierMarkers(c: Ctx, n: number, evo: boolean) {
  if (n <= 0) return;
  const s = c.el;
  const k = 1.1;
  const gold: Paint = { c: GOLD, r: 0.25, m: 1, e: 0.25, ec: 0xffd27a };
  const y0 = c.d.height + (evo ? 2.0 : 0.35);
  // tier 1: floating crystal spire with a gold rim collar
  const g = new GeoBuilder(c.seed + 140); g.aoBase = -100;
  g.add(torus(0.3 * k, 0.04 * k, 4, 20), T(0, 0, 0, Math.PI / 2), gold);
  g.add(crystal(0.17 * k, 1.1 * k, 6, 0.5), T(0, 0.05, 0), cryP(s, 1.5));
  g.add(crystal(0.09 * k, 0.5 * k, 5), T(0, -0.05, 0, Math.PI), cryP(s, 1.1));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    g.add(cone(0.05 * k, 0.32 * k, 4), T(Math.sin(a) * 0.3 * k, 0.12, Math.cos(a) * 0.3 * k, Math.cos(a) * 0.5, 0, -Math.sin(a) * 0.5), gold);
  }
  c.d.parts.push({ geo: g.build(), parent: 'root', pos: v3(0, y0, 0), anim: { kind: 'bob', speed: 0.35, amp: 0.12 } });
  if (n >= 2) {
    // tier 2: three runestones orbiting the spire, each tipped with an element shard
    const o = new GeoBuilder(c.seed + 141); o.aoBase = -100;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const rr = 0.7 * k;
      o.add(chamferBox(0.2 * k, 0.32 * k, 0.16 * k, 0.04), T(Math.sin(a) * rr, 0, Math.cos(a) * rr, 0, a), stoneP(s, true));
      o.add(crystal(0.06 * k, 0.32 * k, 5), T(Math.sin(a) * rr, 0.25 * k, Math.cos(a) * rr), cryP(s, 1.5));
    }
    c.d.parts.push({ geo: o.build(), parent: 'root', pos: v3(0, y0 + 0.5, 0), anim: { kind: 'spin', axis: v3(0, 1, 0), speed: 0.6, fire: 1.5 } });
  }
  if (n >= 3) {
    // tier 3: a tall gilded pole with an element-coloured war banner, planted beside the crown
    const b = c.base;
    const px = -(Math.max(c.bodyR, 0.8) + 0.05), top = c.d.height + 1.2 * k;
    const y1 = Math.max(c.bodyTop - 0.4, c.d.height - 1.6);
    b.add(cyl(0.04 * k, 0.05 * k, top - y1, 6), T(px, (top + y1) / 2, 0), gold);
    b.add(sphere(0.09 * k, 1), T(px, top + 0.08, 0), gold);
    b.add(cone(0.05 * k, 0.35 * k, 4), T(px, top + 0.3, 0), gold);
    banner(b, T(px, top - 0.12, 0, 0, -Math.PI / 2), { w: 0.6 * k, h: 1.0 * k, cloth: s.cloth, trim: GOLD, pole: GOLD, emblem: { c: s.crystal, e: 2.2, ec: s.glow, r: 0.3 } });
  }
}

function auraDress(c: Ctx) {
  const L = c.level;
  if (L < 3) return;
  const s = c.el;
  const g = new GeoBuilder(c.seed + 90); g.aoBase = -100;
  const ringP: Paint = { c: s.crystal, r: 0.3, e: 0.8, ec: s.glow };
  const ring = (y: number, rr: number, stones: number, tilt: number) => {
    g.push(T(0, y, 0, tilt, 0, tilt * 0.6));
    g.add(torus(rr, 0.018, 3, 40), T(0, 0, 0, Math.PI / 2), ringP);
    for (let i = 0; i < stones; i++) {
      const a = (i / stones) * Math.PI * 2;
      g.add(chamferBox(0.2, 0.28, 0.12, 0.04), T(Math.sin(a) * rr, 0, Math.cos(a) * rr, 0, a), stoneP(s, true));
      glyph(g, T(Math.sin(a) * (rr + 0.07), 0, Math.cos(a) * (rr + 0.07), 0, a), 0.17, c.seed + i * 5, runeP(s, 1.2));
    }
    g.pop();
  };
  // one orbit ring per tower at most: the nova already carries its own floating rune ring
  if (c.r.delivery !== 'nova' && !c.count('orbit') && !c.count('resonator')) ring(c.footTop + 0.3, c.footR + 0.3, L >= 6 ? 6 : 4, 0);
  // (L8+ floating runestones were removed: they read as noise around the body at gameplay distance)
  if (!g.vertexCount) return;
  c.d.parts.push({ geo: g.build(), parent: 'root', pos: v3(0, 0, 0), anim: { kind: 'spin', axis: v3(0, 1, 0), speed: 0.35, fire: 1.2 } });
}

// Evolution crown: a unique floating gold-and-crystal crown construct per named evolution. Shape
// (spike count, sun vs crown vs twin rings) comes from the evolution id so every evolution differs.
function evolutionCrown(c: Ctx, evo: Evolution) {
  const s = c.el, s2 = c.el2 ?? c.el;
  const h = hashStr(evo.id);
  const style = h % 3;
  const nSp = 5 + ((h >> 3) % 4);
  const k = 0.9 + c.level * 0.03;
  const g = new GeoBuilder(c.seed + 95); g.aoBase = -100;
  const gold: Paint = { c: GOLD, r: 0.22, m: 1, e: 0.35, ec: 0xffd27a };
  const R0 = 0.75 * k;
  g.add(torus(R0, 0.08 * k, 6, 40), T(0, 0, 0, Math.PI / 2), gold);
  g.add(torus(R0, 0.03, 3, 40), T(0, 0.1, 0, Math.PI / 2), { c: s.crystal, e: 3, ec: s.glow });
  for (let i = 0; i < nSp; i++) {
    const a = (i / nSp) * Math.PI * 2;
    const tall = (i % 2 === 0 ? 0.75 : 0.5) * k;
    if (style === 1) {
      // radiant sun: spikes point outward
      g.add(cone(0.07 * k, tall, 4), T(Math.sin(a) * (R0 + tall / 2), 0, Math.cos(a) * (R0 + tall / 2), Math.PI / 2, a), gold);
      g.add(octa(0.07 * k), T(Math.sin(a) * (R0 + tall + 0.06), 0, Math.cos(a) * (R0 + tall + 0.06), 0, a), cryP(i % 2 ? s2 : s, 1.6));
    } else {
      g.add(cone(0.08 * k, tall, 4), T(Math.sin(a) * R0, tall / 2 + 0.05, Math.cos(a) * R0, Math.cos(a) * 0.18, 0, -Math.sin(a) * 0.18), gold);
      g.add(octa(0.08 * k), T(Math.sin(a) * R0 * 1.06, tall + 0.12, Math.cos(a) * R0 * 1.06, 0, 0, 0, 1, 1.5, 1), cryP(i % 2 ? s2 : s, 1.6));
    }
  }
  if (style === 2) {
    g.add(torus(R0 * 1.45, 0.035, 4, 48), T(0, 0.1, 0, Math.PI / 2 + 0.5, 0, 0.3), gold);
    g.add(torus(R0 * 1.3, 0.025, 3, 48), T(0, 0.1, 0, Math.PI / 2 - 0.5, 0, -0.3), { c: s2.crystal, e: 2.6, ec: s2.glow });
  }
  // the heart of the crown: a large floating element crystal (two-tone if grafted)
  g.add(crystal(0.22 * k, 1.1 * k, 6, 0.35), T(0, 0.05, 0), cryP(s, 1.5));
  g.add(crystal(0.18 * k, 0.6 * k, 6, 0.35), T(0, 0.05, 0, Math.PI), cryP(s2, 1.3));
  const y = c.d.height + 0.9;
  c.d.parts.push({ geo: g.build(), parent: 'root', pos: v3(0, y, 0), anim: { kind: 'spin', axis: v3(0, 1, 0), speed: style === 1 ? -0.7 : 0.6, fire: 2 } });
  c.d.crown = v3(0, y + 0.45 * k, 0); c.d.crownParent = 'root';
  c.d.height = y + 1.2 * k;
  c.d.evolution = evo.id;
}

// Specialisations (src/sim/specs.ts): each chosen spec adds a small visible signature, merged into the
// existing static/head/recoil geometry (no extra draw calls), except the orbiting stones of starfall /
// extinction which ride one spinning part.
const SPEC_BANNER: Record<string, number> = { sharpshooter: 0x2a5a8e, barrage: 0x8e5a1a, ruin: 0x6e1212, tempest: 0x1e6a6a, apotheosis: 0xb08a2a, cataclysm: 0x4a1a6e };
function specDress(c: Ctx, id: string) {
  const s = c.el, hs = headSpot(c), H = hs.b, B = c.base;
  const gold: Paint = { c: GOLD, r: 0.25, m: 1 };
  const copper: Paint = { c: 0xc0703a, r: 0.3, m: 1, h: 0.5 };
  const R = c.recoil;
  const around = (n: number, f: (a: number, i: number) => void, off = 0) => { for (let i = 0; i < n; i++) f((i / n) * Math.PI * 2 + off, i); };
  const footPt = (a: number, inset = 0.15) => [Math.sin(a) * (c.footR - inset), c.footTop, Math.cos(a) * (c.footR - inset)] as const;
  switch (id) {
    // ---- generic: coloured war banner with the spec's rune, hung at the tier height
    case 'sharpshooter': case 'barrage': case 'ruin': case 'tempest': case 'apotheosis': case 'cataclysm': {
      const tier = id === 'sharpshooter' || id === 'barrage' ? 0 : id === 'ruin' || id === 'tempest' ? 1 : 2;
      const a = Math.PI * 0.75 + tier * 0.9;
      const y = Math.min(c.bodyTop - 0.05, c.footTop + 1.3 + tier * 0.5);
      banner(B, T(Math.sin(a) * (c.bodyR + 0.14), y, Math.cos(a) * (c.bodyR + 0.14), 0, a), { w: 0.5, h: 1.25, cloth: SPEC_BANNER[id], trim: GOLD, pole: IRON, emblem: { c: 0x1a1414, e: 2.6, ec: s.glow, r: 0.4 } });
      if (id === 'sharpshooter') { H.add(cyl(0.07, 0.07, 0.7, 8), T(0.32, hs.top + 0.12, 0.1, Math.PI / 2), ironHiP); H.add(cyl(0.05, 0.05, 0.02, 8), T(0.32, hs.top + 0.12, 0.46, Math.PI / 2), cryP(s, 1.5)); }
      if (id === 'barrage') for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) H.add(cyl(0.05, 0.05, 0.45, 6), T(sx * (hs.r + 0.12), hs.top * 0.7 + k * 0.11, 0.1, Math.PI / 2 - 0.2), copper);
      break;
    }
    // ---- harpoon
    case 'barbs':
      if (R) for (let k = 0; k < 3; k++) for (const sx of [-1, 1]) R.add(cone(0.08, 0.42, 4), T(sx * 0.42, 0.1, 0.5 + k * 0.45, -Math.PI / 2, 0, 0).multiply(T(0, 0, 0, 0, 0, sx * 0.7)), gold);
      break;
    case 'winch':
      for (const sx of [-1, 1]) { H.add(cog(0.55, 14, 0.14), T(sx * (hs.r + 0.05), 0.55, -0.55, 0, Math.PI / 2), gold); H.add(cyl(0.12, 0.12, 0.24, 8), T(sx * (hs.r + 0.05), 0.55, -0.55, 0, 0, Math.PI / 2), cryP(s, 1.2)); }
      break;
    case 'whaler':
      // spare harpoons standing round the platform, points up
      around(6, (a) => { const x = Math.sin(a) * (c.bodyR + 0.02), z = Math.cos(a) * (c.bodyR + 0.02); B.add(cyl(0.05, 0.05, 1.3, 6), T(x, c.bodyTop + 0.35, z), steelP); B.add(cone(0.13, 0.42, 4), T(x, c.bodyTop + 1.2, z), { ...steelP, c: 0xd3d8e0 }); B.add(cyl(0.09, 0.09, 0.08, 6), T(x, c.bodyTop + 0.95, z), cryP(s, 1.4)); }, 0.5);
      break;
    // ---- bolt
    case 'beltfed': {
      // ammo drum on the flank with a belt of brass cartridges feeding the gun
      H.add(cyl(0.32, 0.32, 0.36, 12), T(hs.r + 0.2, hs.top * 0.55, -0.15, 0, 0, Math.PI / 2), ironHiP);
      H.add(torus(0.33, 0.03, 4, 14), T(hs.r + 0.2, hs.top * 0.55, -0.15, 0, Math.PI / 2), gold);
      for (let k = 0; k < 7; k++) H.add(box(0.07, 0.16, 0.05), T(hs.r + 0.05 - k * 0.07, hs.top * 0.55 + 0.25 + Math.sin(k / 6 * Math.PI) * 0.08, -0.05 + k * 0.05, 0, 0, 0.2), { c: 0xd8a43a, r: 0.3, m: 1 });
      break;
    }
    case 'ricochet':
      for (const sx of [-1, 1]) H.add(chamferBox(0.08, 0.5, 0.6, 0.03), T(sx * (hs.r + 0.15), hs.top * 0.6, 0.25, 0, sx * 0.5, sx * 0.25), trimP(s));
      break;
    case 'steelstorm': {
      const t = R ?? H;
      for (const sx of [-1, 1]) {
        t.add(cyl(0.13, 0.13, 0.9, 10), T(sx * 0.48, R ? -0.12 : hs.top * 0.5, 0.45, Math.PI / 2), ironHiP);
        t.add(cyl(0.15, 0.15, 0.08, 10), T(sx * 0.48, R ? -0.12 : hs.top * 0.5, 0.9, Math.PI / 2), trimP(s));
        t.add(cyl(0.06, 0.06, 0.02, 8), T(sx * 0.48, R ? -0.12 : hs.top * 0.5, 0.95, Math.PI / 2), cryP(s, 1.4));
      }
      break;
    }
    // ---- cannon
    case 'heavyshot': {
      const t = R ?? H;
      for (const z of [-0.35, 0.05, 0.45]) t.add(torus(0.54, 0.07, 5, 18), T(0, 0, z), ironHiP);
      break;
    }
    case 'clustershell':
      around(3, (a) => { const [x, y, z] = footPt(a + 0.7); B.add(chamferBox(0.55, 0.22, 0.4, 0.03), T(x, y + 0.11, z, 0, a), woodP); for (let k = 0; k < 4; k++) B.add(sphere(0.09, 1), T(x + Math.cos(a) * (k - 1.5) * 0.12, y + 0.3, z - Math.sin(a) * (k - 1.5) * 0.12), { ...cryP(s, 0.7), smooth: true }); });
      break;
    case 'siegebreaker': {
      // reinforced: heavy riveted iron bands and a spiked collar
      for (let k = 0; k < 3; k++) bands(B, c.bodyR + 0.06, c.footTop + 0.3 + k * (c.bodyTop - c.footTop - 0.4) / 2, ironHiP, 14);
      around(10, (a) => B.add(cone(0.07, 0.4, 4), T(Math.sin(a) * (c.bodyR + 0.2), c.bodyTop - 0.1, Math.cos(a) * (c.bodyR + 0.2), Math.cos(a) * 1.2, 0, -Math.sin(a) * 1.2), ironP));
      break;
    }
    // ---- beam
    case 'lens': {
      const t = R ?? H;
      t.add(cyl(0.5, 0.5, 0.05, 20), T(0, 0, 0.55, Math.PI / 2), { c: s.crystal, r: 0.1, e: s.glowI * 0.6, ec: s.glow });
      t.add(torus(0.52, 0.04, 4, 24), T(0, 0, 0.55), trimP(s));
      break;
    }
    case 'prism':
      H.add(crystal(0.16, 0.7, 3, 0.2), T(0, hs.top + 0.45, -0.2, 0.3, 0.5, 0), cryP(s, 1.4));
      H.add(crystal(0.12, 0.5, 3, 0.2), T(0.25, hs.top + 0.35, -0.2, -0.4, 1.2, 0.3), cryP(s, 1.2));
      break;
    case 'solarlance':
      // sun disc with rays behind the head
      H.push(T(0, hs.top * 0.6, -hs.r - 0.1));
      H.add(torus(0.6, 0.06, 5, 28), T(), gold);
      H.add(cyl(0.5, 0.5, 0.04, 20), T(0, 0, -0.02, Math.PI / 2), cryP(s, 0.9));
      around(12, (a, i) => H.add(cone(0.06, i % 2 ? 0.3 : 0.5, 4), T(Math.sin(a) * (0.7 + (i % 2 ? 0.15 : 0.25)), Math.cos(a) * (0.7 + (i % 2 ? 0.15 : 0.25)), 0, 0, 0, -a), gold));
      H.pop();
      break;
    // ---- arc
    case 'overvolt':
      // taller coil: a lightning rod mast with copper windings above the head
      B.add(cyl(0.05, 0.07, 1.6, 6), T(0, c.d.height + 0.6, 0), ironP);
      for (let k = 0; k < 6; k++) B.add(torus(0.16 - k * 0.015, 0.03, 4, 12), T(0, c.d.height + 0.1 + k * 0.2, 0, Math.PI / 2), copper);
      B.add(sphere(0.13, 1), T(0, c.d.height + 1.45, 0), { ...cryP(s, 1.6), smooth: true });
      c.d.height += 1.4;
      break;
    case 'conductor':
      around(3, (a) => { const [x, y, z] = footPt(a + 0.3, 0.2); B.add(cyl(0.035, 0.05, 1.3, 6), T(x, y + 0.65, z), copper); B.add(sphere(0.09, 1), T(x, y + 1.35, z), { ...cryP(s, 1.3), smooth: true }); });
      break;
    case 'thunderhead':
      // a brooding storm crown: dark cloud puffs with charged glints, high above the coil
      for (let k = 0; k < 7; k++) { const a = k * 0.9; B.add(sphere(0.32 + (k % 3) * 0.08, 1), T(Math.sin(a) * 0.45, c.d.height + 1.0 + (k % 2) * 0.15, Math.cos(a) * 0.45), { c: 0x4a4e58, r: 0.95, smooth: true }); }
      around(4, (a) => B.add(octa(0.08), T(Math.sin(a) * 0.6, c.d.height + 0.75, Math.cos(a) * 0.6, 0, 0, 0, 1, 2.2, 1), cryP(s, 1.8)));
      c.d.height += 1.5;
      break;
    // ---- nova
    case 'widepulse':
      B.add(lathe([[c.footR + 0.05, 0], [c.footR + 0.55, 0.02], [c.footR + 0.5, 0.1], [c.footR + 0.05, 0.12]], 24), T(0, 0.02, 0), trimP(s));
      B.add(torus(c.footR + 0.45, 0.025, 3, 40), T(0, 0.14, 0, Math.PI / 2), { c: s.crystal, e: 2, ec: s.glow });
      break;
    case 'resonantpulse':
      for (const sx of [-1, 1]) B.add(chamferBox(0.1, 1.1, 0.1, 0.02), T(sx * 0.25, c.d.height + 0.4, 0, 0, 0, sx * 0.12), gold);
      B.add(chamferBox(0.6, 0.1, 0.1, 0.02), T(0, c.d.height - 0.15, 0), gold);
      c.d.height += 0.9;
      break;
    case 'heartquake':
      around(5, (a, i) => crystalCluster(B, T(Math.sin(a) * (c.footR + 0.3), 0, Math.cos(a) * (c.footR + 0.3), Math.cos(a) * 0.5, 0, -Math.sin(a) * 0.5), 0.6, 2, cryP(s, 1.2), c.seed + 200 + i), 0.4);
      break;
    // ---- mine
    case 'shapedcharge':
      H.add(cone(0.3, 0.6, 8), T(0, hs.top + 0.2, hs.front * 0.6, -Math.PI / 2), { c: IRON_HI, r: 0.45, m: 0.9 });
      H.add(cyl(0.18, 0.18, 0.03, 10), T(0, hs.top + 0.2, hs.front * 0.6 + 0.31, Math.PI / 2), cryP(s, 1.4));
      break;
    case 'clustermine':
      around(5, (a) => { const [x, y, z] = footPt(a, 0.1); B.add(sphere(0.14, 1), T(x, y + 0.1, z, 0, 0, 0, 1, 0.6, 1), { c: IRON, r: 0.5, m: 0.8, smooth: true }); B.add(cyl(0.03, 0.03, 0.04, 6), T(x, y + 0.2, z), cryP(s, 1.6)); }, 0.2);
      break;
    case 'minefield':
      around(6, (a, i) => { const x = Math.sin(a) * (c.footR + 0.55), z = Math.cos(a) * (c.footR + 0.55); B.add(box(0.06, 0.8, 0.06), T(x, 0.4, z, (i % 2 - 0.5) * 0.2), woodDkP); glyph(B, T(x, 0.6, z + 0.04, 0, a), 0.16, c.seed + i, { c: 0x200000, e: 2.4, ec: 0xff3010 }); });
      break;
    // ---- summon
    case 'pack':
      around(3, (a) => { const [x, y, z] = footPt(a + 1.3, 0.2); B.add(cyl(0.05, 0.06, 0.9, 5), T(x, y + 0.45, z), { c: 0xd9cba8, r: 0.7 }); B.add(sphere(0.12, 1), T(x, y + 0.95, z), { c: 0xd9cba8, r: 0.7 }); B.add(octa(0.03), T(x, y + 0.97, z + 0.1), cryP(s, 2)); });
      break;
    case 'brood':
      for (let k = 0; k < 5; k++) { const a = 2.2 + k * 0.35; const [x, y, z] = footPt(a, 0.15); B.add(sphere(0.16, 1), T(x, y + 0.15, z, 0, 0, 0, 1, 1.35, 1), { c: s.crystal, r: 0.25, e: s.glowI * 0.4, ec: s.glow, smooth: true }); }
      break;
    case 'alpha':
      // horned trophy skull over the furnace mouth
      B.push(T(0, c.bodyTop - 0.2, c.bodyR + 0.15));
      B.add(sphere(0.2, 1), T(), { c: 0xd9cba8, r: 0.7 });
      for (const sx of [-1, 1]) B.add(cone(0.07, 0.6, 5), T(sx * 0.25, 0.25, 0, 0, 0, -sx * 0.9), { c: 0xd9cba8, r: 0.6 });
      for (const sx of [-1, 1]) B.add(octa(0.04), T(sx * 0.07, 0.02, 0.17), cryP(s, 2.2));
      B.pop();
      break;
    // ---- meteor
    case 'starfall': case 'extinction': {
      const big = id === 'extinction';
      const g = new GeoBuilder(c.seed + (big ? 211 : 210)); g.aoBase = -100;
      const n = big ? 3 : 5, rr = Math.max(c.bodyR, 1) + (big ? 2.0 : 1.6);
      around(n, (a, i) => {
        const sz = big ? 0.55 : 0.28;
        g.add(sphere(sz, 1), T(Math.sin(a) * rr, (i % 2) * 0.4, Math.cos(a) * rr, i, i * 2, 0, 1, 0.85, 1.1), { c: 0x3a3230, r: 0.9 });
        g.add(sphere(sz * 0.75, 0), T(Math.sin(a) * rr, (i % 2) * 0.4, Math.cos(a) * rr, i * 3, i, 0), { c: 0x200800, e: big ? 2.2 : 1.6, ec: s.glow });
      });
      if (big) g.add(torus(rr, 0.03, 3, 48), T(0, 0.2, 0, Math.PI / 2), { c: s.crystal, e: 1.6, ec: s.glow });
      c.d.parts.push({ geo: g.build(), parent: 'root', pos: v3(0, c.d.height + (big ? 0.6 : 0.2), 0), anim: { kind: 'spin', axis: v3(0.1, 1, 0).normalize(), speed: big ? 0.25 : 0.45, fire: 1 } });
      break;
    }
    case 'crater':
      B.add(lathe([[c.footR + 0.1, 0.02], [c.footR + 0.9, 0.0], [c.footR + 1.0, 0.12], [c.footR + 0.85, 0.16]], 20), T(0, 0, 0), { c: 0x2a2420, r: 1, j: 0.25 });
      around(8, (a) => B.add(box(0.05, 0.03, 0.6), T(Math.sin(a) * (c.footR + 0.5), 0.05, Math.cos(a) * (c.footR + 0.5), 0, a), { c: 0x200800, e: 2, ec: 0xff5a14 }));
      break;
  }
}

const TRIG_COLORS: Record<Recipe['when'], number> = { none: 0, hit: 0xfff1c0, kill: 0xff3a2a, crit: 0xffb020, timer: 0x5fe1ff, shatter: 0xbfefff };
function triggerPlate(c: Ctx) {
  if (c.r.when === 'none') return;
  const col = TRIG_COLORS[c.r.when];
  const b = c.base;
  // sigil plate leaning on the front of the foundation (facing +z)
  const z = c.footR + 0.12;
  b.push(T(0, c.footTop * 0.55, z, -0.5));
  b.add(cyl(0.38, 0.4, 0.08, 6), T(0, 0, 0, Math.PI / 2, 0, 0), { c: 0x2b2522, r: 0.7 });
  b.add(torus(0.36, 0.03, 4, 6), T(0, 0, 0.05, 0, 0, Math.PI / 6), { c: c.el.trim, r: 0.3, m: 1 });
  glyph(b, T(0, 0, 0.05), 0.42, hashStr(c.r.when + c.r.what), { c: 0x100808, e: 3, ec: col }, true);
  b.add(torus(0.22, 0.015, 3, 20), T(0, 0, 0.06), { c: 0x100808, e: 2.5, ec: col });
  b.pop();
}

export { MORTAR };
export type { ElementId };
