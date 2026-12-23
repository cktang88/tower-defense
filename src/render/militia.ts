// Foundry militia: spearmen and a halberdier who hold a rally point, and the banner post they muster at.
// The men are sculpted and animated like the horde (tools/monsters/types/militia.mjs, tools/anim/militia.mjs) and drawn the
// same way: one instanced draw per level of detail with one material, for every man of every post. The Foundry's blue is in
// the paint and the cloth; nothing on them glows.
import * as THREE from 'three/webgpu';
import type { Engine } from './engine';
import { markInk, INK } from './post/ink';
import type { World, Post, Soldier } from '../sim/world';
import { packLean } from './horde/lean';
import { InstPool } from './horde/pool';
import { parseHordeGlb, makeSkinnedMaterial, type HordeModel } from './horde/skinned';
import { makeAnimTexture } from './horde/anim/skin';
import { clipRow, type ClipMeta } from './horde/anim/format';
import { DEFAULT_SPEC } from './horde/spec';
import { blobMaterial, hpBarMaterial } from './horde/overlays';
import { postGeometry } from './structures/muster';
import { structureMaterial, newState } from './structures/materials';

/** to the top of the helmet, in metres: eye to eye with an orc */
export const MILITIA_HEIGHT = 2.95;
/** the banner stands beside the rally point */
const BANNER_X = 3.2;
const NEAR = 75, MEN = 16;
const SPEC = { ...DEFAULT_SPEC, headK: 1, weaponK: 1, rim: 0xc8d0dc, rimK: 0.22, warmRim: true };
const SKIN = ['iPos', 'iMot', 'iSt', 'iElite', 'iX', 'iAnim'], OVER = ['iPos', 'iSz'];

type Clip = 'walk' | 'run' | 'idle' | 'rest' | 'attack' | 'chop' | 'hit' | 'death';
interface Moves { rows: number; width: number; clips: Record<Clip, ClipMeta> }
/** seconds a move takes; the sim strikes every 0.8 s */
const LASTS: Partial<Record<Clip, number>> = { attack: 0.76, chop: 0.78, hit: 0.4, death: 0.75 };
interface Assets { model: HordeModel; moves: Moves; rows: Uint16Array }
let assets: Assets | null = null, loading: Promise<void> | null = null;

/** the men's files, already fetched (tools read them from disk) */
export function useMilitia(glb: ArrayBuffer, moves: Moves, rows: Uint16Array): void { assets = { model: parseHordeGlb(glb, 'militia'), moves, rows }; }
function fetchMilitia(base = './assets/models/units/militia'): Promise<void> {
  const get = async (ext: string): Promise<Response> => { const r = await fetch(base + ext); if (!r.ok) throw new Error(`militia${ext}: HTTP ${r.status}`); return r; };
  return (loading ??= Promise.all([get('.glb').then((r) => r.arrayBuffer()), get('.json').then((r) => r.json()), get('.bin').then((r) => r.arrayBuffer())])
    .then(([g, m, b]) => useMilitia(g, m as Moves, new Uint16Array(b))).catch((e) => { loading = null; console.warn('[militia] model unavailable:', e); }));
}
export const militiaReady = (): boolean => !!assets;

/** which gear a man of the post carries (a bit of the sculpt's kit masks): spear, halberd, spear with a pennon */
const KIT = [0, 1, 2];
const seedOf = (post: number, k: number): number => (KIT[k % 3] + 0.15 + (((post * 7 + k * 3) % 10) / 10) * 0.7) / 4 / 7.31;

function bannerMesh(): THREE.Mesh {
  const m = new THREE.Mesh(postGeometry(), structureMaterial());
  m.name = 'militia-post'; m.castShadow = m.receiveShadow = true;
  m.userData.st = { ...newState(), outline: 0.25 };
  markInk(m, INK.ally);
  return m;
}

/** one man standing at ease, as plain triangles (for the ghost under the cursor) */
function standing(kit: number): THREE.BufferGeometry {
  const { model, moves, rows } = assets!, src = model.lods[1].geom, n = src.getAttribute('position').count;
  const P = src.getAttribute('position'), V = src.getAttribute('variant'), J = src.getAttribute('skinIndex'), W = src.getAttribute('skinWeight');
  const row = Math.round(clipRow(moves.clips[kit === 1 ? 'rest' : 'idle'], 0)) * moves.width * 4, s = MILITIA_HEIGHT / model.height, out = new Float32Array(n * 3), h = THREE.DataUtils.fromHalfFloat;
  for (let i = 0; i < n; i++) {
    const v = V.getX(i);
    if (v >= 10 && !(((v - 10) >> kit) & 1)) continue;
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    for (let b = 0; b < 4; b++) {
      const w = W.getComponent(i, b); if (!w) continue;
      const o = row + J.getComponent(i, b) * 12;
      for (let r = 0; r < 3; r++) out[i * 3 + r] += w * s * (h(rows[o + r * 4]) * x + h(rows[o + r * 4 + 1]) * y + h(rows[o + r * 4 + 2]) * z + h(rows[o + r * 4 + 3]));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(out, 3)); g.setIndex(src.index); g.computeVertexNormals();
  return g;
}

/** a post as it stands when raised: its banner and its three men, for the ghost under the cursor */
export function postMesh(): THREE.Group {
  const g = new THREE.Group(), banner = bannerMesh();
  banner.position.x = BANNER_X; g.add(banner);
  if (assets) for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2, m = new THREE.Mesh(standing(KIT[k])); m.position.set(Math.sin(a) * 1.6, 0, Math.cos(a) * 1.6); g.add(m); }
  return g;
}

/** what one man is doing, for the picture only */
interface Man { x: number; z: number; speed: number; clip: Clip; u: number; from: number; fade: number; swing: number; dead: number; back: number }
const fresh = (so: Soldier): Man => ({ x: so.x, z: so.z, speed: 0, clip: 'idle', u: Math.random(), from: 0, fade: 1, swing: 0, dead: -1, back: 1 });

export class MilitiaRenderer {
  private banners = new Map<number, THREE.Mesh>();
  private men = new Map<number, Man[]>();
  private group = new THREE.Group();
  private pools: { lods: InstPool[]; blobs: InstPool; bars: InstPool } | null = null;
  private lastT = NaN;
  constructor(private engine: Engine, load = true) {
    this.group.name = 'militia';
    markInk(this.group, INK.ally);
    engine.scene.add(this.group);
    if (load) void this.load();
  }
  /** fetch the men and make what draws them; until then a post shows its banner */
  load(): Promise<void> { return (assets ? Promise.resolve() : fetchMilitia()).then(() => { this.make(); }); }

  private make(): void {
    if (this.pools || !assets) return;
    const { model, moves, rows } = assets, shadows = this.engine.quality !== 'low';
    const mat = makeSkinnedMaterial({ spec: SPEC, modelHeight: model.height, height: MILITIA_HEIGHT, anim: makeAnimTexture(moves.rows, moves.width, rows), twoClips: true });
    const lods = model.lods.slice(0, 2).map((l, i) => { const p = new InstPool(l.geom, SKIN, mat, MEN); p.mesh.name = `militia-lod${i}`; p.mesh.castShadow = p.mesh.receiveShadow = shadows; return p; });
    const bm = blobMaterial(); bm.side = THREE.DoubleSide; bm.forceSinglePass = true;
    const blobs = new InstPool(new THREE.PlaneGeometry(1, 1), OVER, bm, MEN), bars = new InstPool(new THREE.PlaneGeometry(1, 1), OVER, hpBarMaterial(), MEN);
    blobs.mesh.renderOrder = 1; bars.mesh.renderOrder = 10; blobs.mesh.name = 'militia-shadows'; bars.mesh.name = 'militia-health';
    this.pools = { lods, blobs, bars };
    for (const p of [...lods, blobs, bars]) { p.mesh.visible = false; this.group.add(p.mesh); }
  }

  /** which move, and how far through it */
  private act(m: Man, so: Soldier, kit: number, dt: number): void {
    const C = assets!.moves.clips, sp = dt > 0 ? Math.min(8, Math.hypot(so.x - m.x, so.z - m.z) / dt) : m.speed;
    m.speed += (sp - m.speed) * Math.min(1, dt * 12); m.x = so.x; m.z = so.z;
    const go = (c: Clip, at = 0): void => { m.from = clipRow(C[m.clip], m.u); m.fade = 0; m.clip = c; m.u = at; };
    const strike: Clip = kit === 1 ? 'chop' : 'attack', busy = m.clip === strike || m.clip === 'hit';
    if (so.respawn > 0) { if (m.dead < 0) { m.dead = 0; go('death'); } m.dead += dt; m.back = 0; }
    else {
      if (m.dead >= 0) { m.dead = -1; m.back = 0; m.speed = 0; go(kit === 1 ? 'rest' : 'idle'); m.fade = 1; }
      m.back = Math.min(1, m.back + dt * 2.5);
      if (so.swing > m.swing + 0.05) go(strike, 0.06);
      else if (so.hitT > 0 && !busy) go('hit');
      else if (!busy || m.u >= 1) { const want: Clip = m.speed > 3 ? 'run' : m.speed > 0.5 ? 'walk' : kit === 1 ? 'rest' : 'idle'; if (want !== m.clip) go(want, want === 'walk' || want === 'run' ? (m.clip === 'walk' || m.clip === 'run' ? m.u : 0) : m.u % 1); }
    }
    m.swing = so.swing;
    const c = C[m.clip], stride = (c.strideN ?? 0) * MILITIA_HEIGHT;
    m.u += stride ? (m.speed * dt) / stride : dt / (LASTS[m.clip] ?? c.duration ?? 1);
    if (c.loop) m.u %= 1;
    m.fade = Math.min(1, m.fade + dt / 0.14);
  }

  private post(w: World, p: Post, dt: number, cam: THREE.Vector3): void {
    let men = this.men.get(p.id);
    if (!men) this.men.set(p.id, (men = p.soldiers.map(fresh)));
    p.soldiers.forEach((so, k) => {
      const m = men![k] ?? (men![k] = fresh(so)), kit = KIT[k % 3], P = this.pools!;
      this.act(m, so, kit, dt);
      const gone = m.dead < 0 ? 1 - m.back : Math.max(0, Math.min(1, (m.dead - 1.6) / 0.9));
      if (gone >= 1) return;
      const y = w.foot(so.x, so.z, p.y), pool = P.lods[(so.x - cam.x) ** 2 + (y - cam.y) ** 2 + (so.z - cam.z) ** 2 < NEAR * NEAR ? 0 : 1];
      if (pool.ensure(pool.count)) {
        const row = clipRow(assets!.moves.clips[m.clip], m.u);
        pool.data.set([so.x, y, so.z, so.yaw, 0.97 + ((p.id * 5 + k * 7) % 6) / 100, 0, 0, 0, so.hitT > 0 && m.dead < 0 ? 0.22 : 0, seedOf(p.id, k), 0, gone, 0, 0, 0, 0,
          0, 0, 0, Math.max(0, Math.min(1, (3.5 - y) / 3)), m.fade < 1 ? m.from : row, row, m.fade, 0], pool.count++ * pool.stride);
      }
      if (P.blobs.ensure(P.blobs.count)) P.blobs.data.set([so.x, y, so.z, packLean(w.map, so.x, y, so.z), 1.9, 0.75 * (1 - gone), 0, 1], P.blobs.count++ * 8);
      const f = Math.max(0, so.hp / so.maxHp);
      if (this.bars && m.dead < 0 && so.hp < so.maxHp - 1 && P.bars.ensure(P.bars.count)) P.bars.data.set([so.x, y + MILITIA_HEIGHT + 0.45, so.z, f, 1.1, 3, f, 0], P.bars.count++ * 8);
    });
  }

  /** false: no health bars */
  bars = true;
  update(w: World, time: number, camera: THREE.Camera): void {
    const dt = Number.isNaN(this.lastT) ? 0 : Math.min(0.1, Math.max(0, time - this.lastT)), P = this.pools;
    this.lastT = time;
    if (!w.posts.length && !this.banners.size) return;
    if (P) for (const q of [...P.lods, P.blobs, P.bars]) q.count = 0;
    for (const p of w.posts) {
      let b = this.banners.get(p.id);
      if (!b) { b = bannerMesh(); this.banners.set(p.id, b); this.engine.scene.add(b); }
      b.position.set(p.x + BANNER_X, w.foot(p.x + BANNER_X, p.z, p.y), p.z);
      if (P) this.post(w, p, dt, camera.position);
    }
    if (this.banners.size > w.posts.length) for (const [id, b] of this.banners) if (!w.posts.some((p) => p.id === id)) { this.engine.scene.remove(b); this.banners.delete(id); this.men.delete(id); }
    if (P) for (const q of [...P.lods, P.blobs, P.bars]) q.commit();
  }
}
