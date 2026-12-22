// CC0 kit pieces (KayKit Medieval Hexagon / Dungeon Remastered / Halloween Bits, optimised by
// tools/structures-kit.mjs into public/assets/models/structures/*.glb).
//
// Pieces are loaded once, flattened to a single non-indexed BufferGeometry each, and their palette
// atlas colour is baked into a per-vertex `color` attribute, so they merge into the shared structure
// GeoBuilders (`{ vc: true }` paint) and render with the one structure material: kit detail, same draw
// calls, same state uniforms (heat, selection, damage, wreck, rim, capped glow).
//
// Loading is asynchronous: designs built before the kit arrives use the procedural fallbacks; once
// `kitVersion()` changes the tower renderer rebuilds its instances and the fortress rebuilds itself.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { T, type GeoBuilder } from './geo';
import { fetchBytes as download } from '../../load/net';
import { runAsync } from '../../perf/scheduler';

export const KIT_IDS = [
  'castle', 'tower_a', 'tower_b', 'tower_base', 'tower_catapult', 'blacksmith', 'mine', 'barracks', 'church', 'archery', 'well', 'windmill',
  'wall', 'wall_gate', 'wall_corner_a', 'wall_corner_b', 'wall_corner_gate', 'destroyed', 'scaffolding', 'fence_wood', 'fence_stone', 'boulder',
  'barrel', 'crate', 'flag', 'weaponrack', 'target', 'stone_pile', 'rock_a', 'rock_b', 'rock_c',
  'd_wall', 'd_wall_broken', 'd_wall_cracked', 'd_wall_arched', 'd_wall_window', 'd_wall_gated', 'd_wall_corner', 'd_wall_half', 'd_wall_pillar',
  'd_pillar', 'd_pillar_deco', 'd_column', 'd_stairs', 'd_rubble', 'd_rubble_half', 'd_torch', 'd_barrier', 'd_barrier_col', 'd_chest', 'd_keg',
  'd_banner', 'd_banner_thin', 'h_shrine', 'h_crypt', 'h_arch_gate', 'h_pillar', 'h_lantern', 'h_post_skull', 'h_fence',
  'k_ballista', 'k_ballista_wreck', 'k_catapult', 'k_trebuchet', 'k_hex_base', 'k_hex_mid', 'k_hex_top', 'k_hex_roof',
  'k_sq_base', 'k_sq_mid', 'k_sq_mid_win', 'k_sq_mid_door', 'k_sq_top', 'k_sq_roof', 'k_sq_arch', 'k_tower_top',
  'k_wall', 'k_wall_half', 'k_wall_corner', 'k_wall_pillar', 'k_wall_doorway', 'k_wall_narrow_wood', 'k_gate', 'k_metal_gate',
  'k_stairs', 'k_flag', 'k_pennant', 'k_rocks', 'k_rocks_small',
] as const;
export type KitId = (typeof KIT_IDS)[number];

/** Pieces the fortress and the hero are made of: needed before the title screen shows. */
export const KIT_WORLD: readonly KitId[] = ['barrel', 'crate', 'weaponrack', 'stone_pile', 'rock_a', 'rock_b', 'rock_c', 'd_wall', 'd_wall_half', 'd_rubble', 'd_rubble_half', 'd_keg'];
/** Pieces towers, forges and palisades use: needed before the player can build. */
export const KIT_BUILD: readonly KitId[] = [
  'tower_b', 'tower_base', 'blacksmith', 'mine', 'scaffolding', 'boulder', 'flag', 'd_torch', 'd_chest', 'h_shrine', 'h_crypt', 'h_arch_gate', 'h_pillar', 'h_lantern', 'h_post_skull', 'h_fence',
  'k_ballista', 'k_sq_base', 'k_sq_mid', 'k_sq_mid_win', 'k_sq_mid_door', 'k_sq_top',
];
/* The rest of KIT_IDS is drawn by nothing in the game (tests/loading.test.ts checks), so it is never downloaded. */

export interface KitPiece { geo: THREE.BufferGeometry; box: THREE.Box3; size: THREE.Vector3 }

const pieces = new Map<string, KitPiece>();
let version = 0;
let loading: Promise<void> | null = null;
let worldVersion = 0;
let managed = false;
let baseOverride: string | null = null;
/** Override the asset base URL (pages that don't live at the site root, e.g. tools/). */
export function setKitBase(url: string) { baseOverride = url; }
let fetchBytes: ((path: string) => Promise<ArrayBuffer>) | null = null;
/** Read kit files with `fn` instead of HTTP (plain Node, e.g. tools/lightrender: `(p) => fs.readFile('public/' + p)`). */
export function setKitFetch(fn: (path: string) => Promise<ArrayBuffer>) { fetchBytes = fn; }

/** Bumps when kit pieces become available (designs cache on it). */
export function kitVersion() { return version; }
/** the same for the pieces the fortress uses, so the arrival of the others does not rebuild it */
export function kitWorldVersion() { return worldVersion; }
export function kitReady() { return version > 0; }
export function kit(id: KitId): KitPiece | null { return pieces.get(id) ?? null; }

type Img = { width: number; height: number };
const atlasCache = new Map<unknown, { w: number; h: number; data: Uint8ClampedArray } | null>();
function atlasPixels(tex: THREE.Texture | null | undefined) {
  if (!tex || !tex.image) return null;
  if (atlasCache.has(tex.image)) return atlasCache.get(tex.image)!;
  const img = tex.image as Img & CanvasImageSource;
  let out: { w: number; h: number; data: Uint8ClampedArray } | null = null;
  try {
    const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(img.width, img.height) : Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
    const ctx = (cv as HTMLCanvasElement).getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | null;
    if (ctx) {
      ctx.drawImage(img, 0, 0);
      out = { w: img.width, h: img.height, data: ctx.getImageData(0, 0, img.width, img.height).data };
    }
  } catch { out = null; }
  atlasCache.set(tex.image, out);
  return out;
}

const _c = new THREE.Color();
const _m = new THREE.Matrix4();

/** Flatten a loaded glTF scene into one non-indexed geometry with baked vertex colours (linear). */
function flatten(root: THREE.Object3D): THREE.BufferGeometry {
  root.updateMatrixWorld(true);
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const g = mesh.geometry as THREE.BufferGeometry;
    const groups = g.groups.length ? g.groups : [{ start: 0, count: g.index ? g.index.count : g.getAttribute('position').count, materialIndex: 0 }];
    const idx = g.index;
    const P = g.getAttribute('position') as THREE.BufferAttribute;
    const N = g.getAttribute('normal') as THREE.BufferAttribute | undefined;
    const UV = g.getAttribute('uv') as THREE.BufferAttribute | undefined;
    const VC = g.getAttribute('color') as THREE.BufferAttribute | undefined;
    _m.copy(mesh.matrixWorld);
    const nm = new THREE.Matrix3().getNormalMatrix(_m);
    const v = new THREE.Vector3(), n = new THREE.Vector3();
    for (const gr of groups) {
      const mat = mats[gr.materialIndex ?? 0] as THREE.MeshStandardMaterial;
      const px = atlasPixels(mat?.map);
      const tint = mat?.color ?? new THREE.Color(1, 1, 1);
      for (let k = gr.start; k < gr.start + gr.count; k++) {
        const i = idx ? idx.getX(k) : k;
        v.fromBufferAttribute(P, i).applyMatrix4(_m);
        pos.push(v.x, v.y, v.z);
        if (N) n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); else n.set(0, 1, 0);
        nor.push(n.x, n.y, n.z);
        _c.setRGB(1, 1, 1);
        if (px && UV) {
          let u = UV.getX(i), w = UV.getY(i);
          u = u - Math.floor(u); w = w - Math.floor(w);
          const x = Math.min(px.w - 1, Math.max(0, Math.floor(u * px.w)));
          const y = Math.min(px.h - 1, Math.max(0, Math.floor(w * px.h)));
          const o4 = (y * px.w + x) * 4;
          _c.setRGB(px.data[o4] / 255, px.data[o4 + 1] / 255, px.data[o4 + 2] / 255, THREE.SRGBColorSpace);
        }
        _c.multiply(tint);
        if (VC) _c.multiply(new THREE.Color(VC.getX(i), VC.getY(i), VC.getZ(i)));
        col.push(_c.r, _c.g, _c.b);
      }
    }
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeBoundingBox();
  return out;
}

// Kenney's castle kit paints its masonry warm sand; ours is grey granite. Pull low-saturation tans to
// cool stone (keeps roofs, flags, wood and iron), which also routes them to the stone detail cell.
const STONEIFY = /^k_(hex|sq|tower|wall(?!_narrow_wood)|stairs)/;
function stoneify(geo: THREE.BufferGeometry) {
  const c = geo.getAttribute('color') as THREE.BufferAttribute;
  const hsl = { h: 0, s: 0, l: 0 };
  for (let i = 0; i < c.count; i++) {
    _c.setRGB(c.getX(i), c.getY(i), c.getZ(i)).getHSL(hsl);
    if (hsl.h > 0.02 && hsl.h < 0.16 && hsl.s < 0.97 && hsl.l > 0.3) {
      _c.setHSL(0.6, 0.06, hsl.l * 0.78);
      c.setXYZ(i, _c.r, _c.g, _c.b);
    }
  }
}

/** Resolve a public asset path against the site base (or the override set by setKitBase). */
export function assetUrl(path: string) {
  const base = baseOverride ?? (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './';
  return base + path;
}

/** Load a rigged CC0 unit (public/assets/models/units/<id>.glb: skin + bundled clips), cached. */
const units = new Map<string, Promise<{ scene: THREE.Group; clips: THREE.AnimationClip[] } | null>>();
export function loadUnit(id: string) {
  let p = units.get(id);
  if (!p) {
    const loader = new GLTFLoader();
    const path = `assets/models/units/${id}.glb`;
    p = (fetchBytes ? fetchBytes(path) : download(assetUrl(path))).then((buf) => loader.parseAsync(buf, ''))
      .then((g) => ({ scene: g.scene, clips: g.animations }))
      .catch((e) => { console.warn('[unit] failed', id, e); return null; });
    units.set(id, p);
  }
  return p;
}

/** One piece: download, parse, flatten. Its slices are a few milliseconds each. */
export function* kitPieceJob(id: KitId): Generator<unknown, void, any> {
  if (pieces.has(id)) return;
  try {
    const path = `assets/models/structures/${id}.glb`;
    const buf: ArrayBuffer = yield fetchBytes ? fetchBytes(path) : download(assetUrl(path));
    const gltf: { scene: THREE.Group } = yield new GLTFLoader().parseAsync(buf, '');
    const geo = flatten(gltf.scene);
    yield;
    if (STONEIFY.test(id)) stoneify(geo);
    const box = geo.boundingBox!.clone();
    pieces.set(id, { geo, box, size: box.getSize(new THREE.Vector3()) });
  } catch (e) { console.warn('[kit] failed', id, e); }
}
/** Tell the renderers that a set of pieces is in (they rebuild what was drawn with stand-ins). */
export function kitArrived(set: 'world' | 'build') { version++; if (set === 'world') worldVersion++; }

/** The game loads the kit itself, in steps (src/load): the renderers' own requests then do nothing. */
export function manageKit() { managed = true; }

/** Start loading every kit piece the game draws (idempotent). Resolves when all are in (failures are skipped). */
export function loadKit(ids: readonly KitId[] = [...KIT_WORLD, ...KIT_BUILD]): Promise<void> {
  if (managed) return Promise.resolve();
  return (loading ??= Promise.all(ids.map((id) => runAsync(kitPieceJob(id)))).then(() => kitArrived('world')));
}

/** Merge kit piece `id` into builder `b`, base on y, centred on (x, z), yaw `ry`; scaled so its height is
 *  `h`, its larger footprint side is `w`, or uniformly by `s`. Returns false if the piece isn't loaded. */
export function kitAdd(b: GeoBuilder, id: KitId, x: number, y: number, z: number, ry: number,
  o: { h?: number; w?: number; s?: number; tint?: number; rx?: number; rz?: number; rough?: number } = {}): boolean {
  const k = kit(id);
  if (!k) return false;
  const s = o.s ?? (o.h ? o.h / k.size.y : o.w ? o.w / Math.max(k.size.x, k.size.z) : 1);
  const cx = (k.box.min.x + k.box.max.x) / 2, cz = (k.box.min.z + k.box.max.z) / 2;
  b.push(T(x, y, z, o.rx ?? 0, ry, o.rz ?? 0, s));
  b.add(k.geo, T(-cx, -k.box.min.y, -cz), { c: o.tint ?? 0xffffff, vc: true, smooth: true, j: 0.03, r: o.rough ?? 0.85 });
  b.pop();
  return true;
}
