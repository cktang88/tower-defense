// The zoomed-out crowd: every small foe is one textured quad, and all kinds together are ONE draw call.
//
// When a kind's model arrives, its crowd mesh is drawn once into an atlas: 16 headings x 10 moments of the walk x 2 camera
// heights, colour in one texture and surface direction in the other. In play the quad faces the camera, picks the cell that
// matches the foe's heading as the camera sees it, and is lit by the same sun and sky as the meshes. A foe costs 2 triangles
// and 8 numbers, and mipmaps keep it solid where thin triangles would flicker.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { ENEMY_TYPES } from '../../sim/enemies';
import { InstPool } from './pool';
import { animSkin } from './anim/skin';
import { clipRow, type ClipMeta } from './anim/format';
import { crowdEdge, goblinSkin, hordeRimK, rotX, rotY } from './material';
import { crowdLit } from './crowdlight';
import type { ModelDef } from './models';
import { GROW } from './levels';
import { inkU } from '../post/ink';

type N = any;
const { Fn, abs, attribute, atan, cameraPosition, dot, float, floor, fract, length, max, mix, mrt, normalize, output, positionGeometry, pow, saturate, step, smoothstep, texture, uniform, uniformArray, uv, varying, vec2, vec3, vec4 } = TSL as N;

const YAWS = 16, PHASES = 10, PITCH = [0.92, 1.32] as const, CELL = 56, COLS = 4, ROWS = 2;
const BW = CELL * YAWS, BH = CELL * PHASES * PITCH.length, W = BW * COLS, H = BH * ROWS;

/** kinds that are drawn as quads when far; the big ones stay meshes, they are never that small */
const FAR_KINDS = ['goblin', 'orc', 'skeleton', 'imp', 'burrower', 'shaman', 'wraith', 'ogre'];
/** body heights each one's cell is wide: room for weapons, wings and legs, and no more */
const SPAN = [1.42, 1.3, 1.47, 1.6, 2.95, 1.6, 1.5, 1.45];

/** a pixel covered less than this is left alone */
export const CUT = 0.12;

/** from 75 to 135 m: how much stronger the light from behind them gets (and how much bigger the small kinds: levels.ts) */
const BACK = 0.9;

interface Waiting { t: number; geom: THREE.BufferGeometry; tex: THREE.Texture; walk: ClipMeta; modelHeight: number; tone: number; paint?: THREE.Texture }

export class Impostors {
  /** filled by HordeRenderer. iPos = x, y, z, yaw; iFar = size (metres, body height), kind slot + dissolve, walk phase 0..1, seed */
  readonly pool: InstPool;
  /** atlas slot of each enemy type (-1: not baked yet, or never) */
  readonly slot = new Int8Array(ENEMY_TYPES.length).fill(-1);
  private waiting: Waiting[] = [];
  private colour = target(); private normal = target();
  private cam = new THREE.OrthographicCamera(0, W, H, 0, 0, 200);
  private scene = new THREE.Scene();
  private clean = false;
  private rim = uniformArray(Array.from({ length: COLS * ROWS }, () => new THREE.Color(0.5, 0.5, 0.6)), 'color');

  constructor() {
    this.cam.position.z = 100;
    this.pool = new InstPool(new THREE.PlaneGeometry(1, 1), ['iPos', 'iFar'], this.material(), 10240);
    this.pool.mesh.name = 'horde-far'; this.pool.mesh.renderOrder = 101; // after the sky (100)
  }

  /** a kind's model has arrived: bake it when the renderer next has a moment */
  add(t: number, m: ModelDef, geom: THREE.BufferGeometry, tex: THREE.Texture, walk: ClipMeta | undefined, modelHeight: number, paint?: THREE.Texture): void {
    const s = FAR_KINDS.indexOf(ENEMY_TYPES[t].kind);
    if (s < 0 || !walk) return;
    this.waiting.push({ t, geom, tex, walk, modelHeight, tone: m.spec.tone ?? 1, paint });
    (this.rim.array[s] as THREE.Color).setHex(m.spec.rim);
  }

  /** bake at most one kind now. It builds two small shaders, so the game does it behind the loading screen or between waves */
  bake(r: THREE.WebGPURenderer): void { const b = this.waiting.shift(); if (b) this.draw(r, this.setup(b)); }
  private setup(b: Waiting): { t: number; s: number; meshes: THREE.Mesh[] } {
    const s = FAR_KINDS.indexOf(ENEMY_TYPES[b.t].kind), n = YAWS * PHASES * PITCH.length, g = new THREE.InstancedBufferGeometry();
    for (const k of Object.keys(b.geom.attributes)) g.setAttribute(k, b.geom.attributes[k]);
    g.setIndex(b.geom.index); g.instanceCount = n;
    const cell = new Float32Array(n * 4), anim = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const y = i % YAWS, p = Math.floor(i / YAWS), ph = p % PHASES, el = PITCH[Math.floor(p / PHASES)];
      cell.set([(s % COLS) * BW + (y + 0.5) * CELL, Math.floor(s / COLS) * BH + (p + 0.5) * CELL, (y / YAWS) * Math.PI * 2, el], i * 4);
      const row = clipRow(b.walk, ph / PHASES); anim.set([row, row, 0, 0], i * 4);
    }
    g.setAttribute('cell', new THREE.InstancedBufferAttribute(cell, 4)); g.setAttribute('iAnim', new THREE.InstancedBufferAttribute(anim, 4));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const meshes = [false, true].map((normals) => { const m = new THREE.Mesh(g, this.bakeMaterial(b, s, normals)); m.frustumCulled = false; return m; });
    return { t: b.t, s, meshes };
  }
  private draw(r: THREE.WebGPURenderer, o: { t: number; s: number; meshes: THREE.Mesh[] }): void {
    const was = r.getRenderTarget(), mrtWas = r.getMRT(), auto = r.autoClear, bg = r.getClearColor(new THREE.Color()), ba = r.getClearAlpha();
    r.setMRT(null); r.autoClear = false;
    [this.colour, this.normal].forEach((rt, k) => {
      r.setRenderTarget(rt);
      if (!this.clean) { r.setClearColor(0x000000, 0); r.clear(); }
      this.scene.add(o.meshes[k]); r.render(this.scene, this.cam); this.scene.remove(o.meshes[k]);
    });
    this.clean = true;
    r.setMRT(mrtWas); r.setRenderTarget(was); r.autoClear = auto; r.setClearColor(bg, ba);
    this.slot[o.t] = o.s;
    setTimeout(() => { for (const m of o.meshes) (m.material as THREE.Material).dispose(); }, 2000);
  }
  get pending(): number { return this.waiting.length; }

  private bakeMaterial(b: Waiting, s: number, normals: boolean): THREE.NodeMaterial {
    const m = new THREE.NodeMaterial(), c = attribute('cell', 'vec4') as N, sk = animSkin(b.tex, 'iAnim', false), H = b.modelHeight;
    const vflag = attribute('variant', 'float') as N, vcol = attribute('color', 'vec3') as N, vmat = attribute('mat', 'vec3') as N;
    // one gear kit for all: the first
    const on = floor(vflag.sub(10)).mod(2), vis = mix(float(1), on, step(9.5, vflag));
    const view = (p: N): N => rotX(rotY(p, c.z), c.w); // turn the body, then look down on it
    m.positionNode = Fn(() => {
      const p = view((sk.position as N).mul(vis).sub(vec3(0, H * 0.5, 0))).div(H * SPAN[s]).mul(CELL);
      return vec3(c.x.add(p.x), c.y.add(p.y), p.z);
    })();
    const n = varying(view(sk.normal)), y = varying((attribute('position', 'vec3') as N).y) as N;
    const shade = mix(float(0.62), float(1), smoothstep(0, H * 0.45, y)); // dark feet, light shoulders, as on the mesh
    m.fragmentNode = normals ? vec4(normalize(n).mul(0.5).add(0.5), 1) : vec4((b.paint ? texture(b.paint, uv()).rgb : varying(vcol) as N).mul(b.tone).mul(mix(shade, float(1), varying(vmat.z))).sqrt(), 1);
    m.side = THREE.DoubleSide;
    return m;
  }

  private material(): THREE.NodeMaterial {
    const m = new THREE.MeshBasicNodeMaterial(); const iPos = attribute('iPos', 'vec4') as N, iFar = attribute('iFar', 'vec4') as N, P = positionGeometry as N;
    const toCam = (cameraPosition as N).sub(iPos.xyz), flat = length(toCam.xz), f = normalize(toCam);
    const right = normalize(vec3(toCam.z, 0, toCam.x.negate())), up = vec3(f.y.mul(f.x).div(flat.div(length(toCam))).negate(), flat.div(length(toCam)), f.y.mul(f.z).div(flat.div(length(toCam))).negate());
    // seen from high up a small foe is a few pixels: there it is drawn a little bigger, and light from behind outlines it more (far below)
    const afar = smoothstep(75, 135, length(toCam)) as N, size = iFar.x.mul(afar.mul(saturate(float(3.4).sub(iFar.x).div(1.4))).mul(GROW).add(1)), slot = floor(iFar.y), gone = fract(iFar.y), wide = size.mul((uniformArray(SPAN, 'float') as N).element(slot.toInt()));
    m.positionNode = iPos.xyz.add(vec3(0, size.mul(0.5).sub(gone.mul(gone).mul(size).mul(0.4)), 0)).add(right.mul(P.x.mul(wide))).add(up.mul(P.y.mul(wide)));
    // which cell: heading as seen from the camera, moment of the walk, camera height
    const TAU = Math.PI * 2, rel = fract(iPos.w.sub(atan(toCam.x, toCam.z)).div(TAU).add(0.5 / YAWS)), yaw = floor(rel.mul(YAWS)), ph = floor(fract(iFar.z).mul(PHASES));
    const high = step((PITCH[0] + PITCH[1]) / 2, atan(toCam.y, flat));
    const col = slot.mod(COLS).mul(YAWS).add(yaw), row = floor(slot.div(COLS)).mul(PHASES * PITCH.length).add(high.mul(PHASES)).add(ph);
    const at = varying(vec2(col, row)), q = vec2((uv() as N).x, (uv() as N).y).clamp(0.02, 0.98);
    const st = floor((at as N).add(0.5)).add(q).mul(vec2(CELL / W, CELL / H)).toVar(), st2 = vec2(st.x, (st.y as N).oneMinus()); // render targets start at the top
    const A = texture(this.colour.texture, st2) as N, B = texture(this.normal.texture, st2) as N;
    const cover = A.a, inv = float(1).div(max(cover, 0.05)), seed = varying(iFar.w) as N;
    // a wing seen from behind faces us as well: taken for an outline, it got all of the edge light and red imps came out peach
    const nv = B.xyz.mul(inv).mul(2).sub(1), facing = saturate(abs(nv.z)) as N, R = varying(right) as N, U = varying(up) as N, F = varying(f) as N;
    const nw = normalize(R.mul(nv.x).add(U.mul(nv.y)).add(F.mul(nv.z)).add(vec3(0, 1e-4, 0)));
    const root = A.rgb.mul(inv), paint = root.mul(root), base = mix(goblinSkin(paint, seed), paint, step(0.5, varying(slot))).mul(float(0.88).add(fract(seed.mul(17.3)).mul(0.24)));
    const edge = pow(float(1).sub(facing), 3).mul(0.16), rim = (this.rim as N).element(varying(slot).add(0.5).toInt()).mul(edge).mul(hordeRimK as N);
    const hue = (base as N).div(max(max(base.x, base.y), max(base.z, 0.02))); // the extra light from behind wears the foe's own colour: white would bleach it
    m.colorNode = vec4(crowdLit(base, nw).mul(0.86).add(rim).add(crowdEdge(facing, nw.y).mul(hue.mul(varying(afar)).mul(BACK).add(1))), 1);
    // The smaller copies of the picture know how much of a pixel a foe covers. Its outline is mixed in by that much instead of
    // being cut out hard: thin arms and weapons keep their weight and nothing crawls. Drawn after the land and the sky, with depth
    // and without sorting: where two foes overlap, a half-covered pixel shows the land for one of them, which nobody can see.
    const solid = smoothstep(CUT, 0.62, cover.mul(float(1).sub(varying(gone))));
    m.opacityNode = solid;
    m.alphaTest = 0.02;
    m.blending = THREE.CustomBlending; // blends, yet stays with the solid things
    // real glow goes to the bloom target only from the meshes: at this size it would only shimmer
    const none = mrt({ output, emissive: vec4(0, 0, 0, 1), mask: vec4((inkU as N).mul(solid), 0, 0, solid) }), setup = (m as N).setup.bind(m);
    (m as N).setup = (b: N) => { (m as N).mrtNode = b.renderer?.getMRT?.() ? none : null; return setup(b); };
    return m;
  }

  begin(): void { this.pool.count = 0; }
  dispose(): void { this.colour.dispose(); this.normal.dispose(); (this.pool.mesh.material as THREE.Material).dispose(); this.pool.mesh.geometry.dispose(); }
}

function target(): THREE.RenderTarget {
  const t = new THREE.RenderTarget(W, H, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, colorSpace: THREE.NoColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, samples: 0 });
  t.texture.name = 'crowd-atlas'; t.texture.anisotropy = 1;
  return t;
}
