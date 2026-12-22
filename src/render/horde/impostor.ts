// The zoomed-out crowd: every small foe is one textured quad, and all kinds together are ONE draw call.
//
// When a kind's model arrives, its crowd mesh is drawn once into an atlas: 16 headings x 8 moments of the walk x 2 camera
// heights, colour in one texture and surface direction in the other. In play the quad faces the camera, picks the cell that
// matches the foe's heading as the camera sees it, and is lit by the same sun and sky as the meshes. A foe costs 2 triangles
// and 8 numbers, and mipmaps keep it solid where thin triangles would flicker.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { MAX_ENEMIES } from '../../sim/types';
import { ENEMY_TYPES } from '../../sim/enemies';
import { InstPool } from './pool';
import { animSkin } from './anim/skin';
import { clipRow, type ClipMeta } from './anim/format';
import { hordeFill, hordeRimK, hordeValue, rotX, rotY } from './material';
import type { ModelDef } from './models';

type N = any;
const { Fn, attribute, atan, cameraPosition, dot, float, floor, fract, length, max, mix, mrt, normalize, output, positionGeometry, pow, saturate, step, smoothstep, texture, uniform, uniformArray, uv, varying, vec2, vec3, vec4 } = TSL as N;

const YAWS = 16, PHASES = 8, PITCH = [0.92, 1.32] as const, CELL = 48, GRID = 3;
const BLOCK = CELL * YAWS, SIZE = BLOCK * GRID;

/** kinds that are drawn as quads when far; the big ones stay meshes, they are never that small */
const FAR_KINDS = ['goblin', 'orc', 'skeleton', 'imp', 'burrower', 'shaman', 'wraith', 'ogre'];
/** body heights each one's cell is wide: room for weapons, wings and legs, and no more */
const SPAN = [1.25, 1.3, 1.25, 1.6, 2.7, 1.6, 1.5, 1.45, 1];

export class Impostors {
  /** iPos = x, y, z, yaw; iFar = size (metres, body height), kind slot + dissolve, walk phase 0..1, seed */
  readonly pool: InstPool;
  /** atlas slot of each enemy type (-1: not baked yet, or never) */
  readonly slot = new Int8Array(ENEMY_TYPES.length).fill(-1);
  private waiting: { t: number; geom: THREE.BufferGeometry; tex: THREE.Texture; walk: ClipMeta; modelHeight: number; tone: number }[] = [];
  private colour = target(); private normal = target();
  private cam = new THREE.OrthographicCamera(0, SIZE, SIZE, 0, 0, 200);
  private scene = new THREE.Scene();
  private clean = false;
  // light, copied from the scene's rig once a frame
  private sunDir = uniform(new THREE.Vector3(0, 1, 0)); private sunCol = uniform(new THREE.Color());
  private backDir = uniform(new THREE.Vector3(0, 1, 0)); private backCol = uniform(new THREE.Color());
  private sky = uniform(new THREE.Color()); private groundCol = uniform(new THREE.Color());
  private rim = uniformArray(Array.from({ length: GRID * GRID }, () => new THREE.Color(0.5, 0.5, 0.6)), 'color');
  private sun: THREE.DirectionalLight | null = null; private hemi: THREE.HemisphereLight | null = null; private back: THREE.DirectionalLight | null = null;

  constructor() {
    this.cam.position.z = 100;
    this.pool = new InstPool(new THREE.PlaneGeometry(1, 1), ['iPos', 'iFar'], this.material(), 2048);
    this.pool.mesh.name = 'horde-far';
  }

  /** a kind's model has arrived: bake it when the renderer next has a moment */
  add(t: number, m: ModelDef, geom: THREE.BufferGeometry, tex: THREE.Texture, walk: ClipMeta | undefined, modelHeight: number): void {
    const s = FAR_KINDS.indexOf(ENEMY_TYPES[t].kind);
    if (s < 0 || !walk) return;
    this.waiting.push({ t, geom, tex, walk, modelHeight, tone: m.spec.tone ?? 1 });
    (this.rim.array[s] as THREE.Color).setHex(m.spec.rim);
  }

  /** bake at most one kind (a single instanced draw per texture) */
  bake(r: THREE.WebGPURenderer): void {
    const b = this.waiting.shift();
    if (!b) return;
    const s = FAR_KINDS.indexOf(ENEMY_TYPES[b.t].kind), n = YAWS * PHASES * PITCH.length, g = new THREE.InstancedBufferGeometry();
    for (const k of Object.keys(b.geom.attributes)) g.setAttribute(k, b.geom.attributes[k]);
    g.setIndex(b.geom.index); g.instanceCount = n;
    const cell = new Float32Array(n * 4), anim = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const y = i % YAWS, p = Math.floor(i / YAWS), ph = p % PHASES, el = PITCH[Math.floor(p / PHASES)];
      cell.set([(s % GRID) * BLOCK + (y + 0.5) * CELL, Math.floor(s / GRID) * BLOCK + (p + 0.5) * CELL, (y / YAWS) * Math.PI * 2, el], i * 4);
      const row = clipRow(b.walk, ph / PHASES); anim.set([row, row, 0, 0], i * 4);
    }
    g.setAttribute('cell', new THREE.InstancedBufferAttribute(cell, 4)); g.setAttribute('iAnim', new THREE.InstancedBufferAttribute(anim, 4));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const was = r.getRenderTarget(), mrtWas = r.getMRT(), auto = r.autoClear, bg = r.getClearColor(new THREE.Color()), ba = r.getClearAlpha();
    r.setMRT(null); r.autoClear = false;
    const mats = [this.bakeMaterial(b, s, false), this.bakeMaterial(b, s, true)];
    [this.colour, this.normal].forEach((rt, k) => {
      r.setRenderTarget(rt);
      if (!this.clean) { r.setClearColor(0x000000, 0); r.clear(); }
      const mesh = new THREE.Mesh(g, mats[k]); mesh.frustumCulled = false;
      this.scene.add(mesh); r.render(this.scene, this.cam); this.scene.remove(mesh);
    });
    this.clean = true;
    r.setMRT(mrtWas); r.setRenderTarget(was); r.autoClear = auto; r.setClearColor(bg, ba);
    this.slot[b.t] = s;
    setTimeout(() => { for (const m of mats) m.dispose(); }, 2000);
  }
  get pending(): number { return this.waiting.length; }

  private bakeMaterial(b: { tex: THREE.Texture; modelHeight: number; tone: number }, s: number, normals: boolean): THREE.NodeMaterial {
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
    m.fragmentNode = normals ? vec4(normalize(n).mul(0.5).add(0.5), 1) : vec4((varying(vcol) as N).mul(b.tone).mul(mix(shade, float(1), varying(vmat.z))).sqrt(), 1);
    m.side = THREE.DoubleSide;
    return m;
  }

  private material(): THREE.NodeMaterial {
    const m = new THREE.MeshBasicNodeMaterial(), iPos = attribute('iPos', 'vec4') as N, iFar = attribute('iFar', 'vec4') as N, P = positionGeometry as N;
    const toCam = (cameraPosition as N).sub(iPos.xyz), flat = length(toCam.xz), f = normalize(toCam);
    const right = normalize(vec3(toCam.z, 0, toCam.x.negate())), up = vec3(f.y.mul(f.x).div(flat.div(length(toCam))).negate(), flat.div(length(toCam)), f.y.mul(f.z).div(flat.div(length(toCam))).negate());
    const size = iFar.x, slot = floor(iFar.y), gone = fract(iFar.y), wide = size.mul((uniformArray(SPAN, 'float') as N).element(slot.toInt()));
    m.positionNode = iPos.xyz.add(vec3(0, size.mul(0.5).sub(gone.mul(gone).mul(size).mul(0.4)), 0)).add(right.mul(P.x.mul(wide))).add(up.mul(P.y.mul(wide)));
    // which cell: heading as seen from the camera, moment of the walk, camera height
    const TAU = Math.PI * 2, rel = fract(iPos.w.sub(atan(toCam.x, toCam.z)).div(TAU).add(0.5 / YAWS)), yaw = floor(rel.mul(YAWS)), ph = floor(fract(iFar.z).mul(PHASES));
    const high = step((PITCH[0] + PITCH[1]) / 2, atan(toCam.y, flat));
    const col = slot.mod(GRID).mul(YAWS).add(yaw), row = floor(slot.div(GRID)).mul(YAWS).add(high.mul(PHASES)).add(ph);
    const at = varying(vec2(col, row)), q = vec2((uv() as N).x, (uv() as N).y).clamp(0.02, 0.98);
    const st = floor((at as N).add(0.5)).add(q).mul(CELL / SIZE).toVar(), st2 = vec2(st.x, (st.y as N).oneMinus()); // render targets start at the top
    const A = texture(this.colour.texture, st2) as N, B = texture(this.normal.texture, st2) as N;
    const cover = A.a, inv = float(1).div(max(cover, 0.05)), seed = varying(iFar.w) as N;
    const nv = B.xyz.mul(inv).mul(2).sub(1), R = varying(right) as N, U = varying(up) as N, F = varying(f) as N;
    const nw = normalize(R.mul(nv.x).add(U.mul(nv.y)).add(F.mul(nv.z)).add(vec3(0, 1e-4, 0)));
    const root = A.rgb.mul(inv), base = root.mul(root).mul(float(0.88).add(fract(seed.mul(17.3)).mul(0.24)));
    const dark = float(1).sub(smoothstep(0.2, 0.6, dot(base, vec3(0.2126, 0.7152, 0.0722)))).mul(0.85).add(0.15), body = base.mul(mix(float(1), hordeValue as N, dark));
    const E = (this.sunCol as N).mul(max(dot(nw, this.sunDir as N), 0)).add((this.backCol as N).mul(max(dot(nw, this.backDir as N), 0))).add(mix(this.groundCol as N, this.sky as N, nw.y.mul(0.5).add(0.5)));
    const edge = pow(float(1).sub(saturate(nv.z)), 3).mul(0.7), rim = (this.rim as N).element(varying(slot).add(0.5).toInt()).mul(edge).mul(hordeRimK as N);
    m.colorNode = vec4(body.mul(E).mul(0.88 / Math.PI).add(body.mul(dark).mul(hordeFill as N)).add(rim), 1);
    m.opacityNode = cover.mul(float(1).sub(varying(gone)));
    m.alphaTest = 0.42;
    // real glow goes to the bloom target only from the meshes: at this size it would only shimmer
    const none = mrt({ output, emissive: vec4(0, 0, 0, 1) }), setup = (m as N).setup.bind(m);
    (m as N).setup = (b: N) => { (m as N).mrtNode = b.renderer?.getMRT?.() ? none : null; return setup(b); };
    return m;
  }

  /** once a frame before drawing: the scene's light */
  light(scene: THREE.Scene): void {
    if (!this.sun) {
      scene.traverse((o: N) => { if (o.isHemisphereLight) this.hemi ??= o; else if (o.isDirectionalLight) { if (o.name === 'sun' || (!this.sun && o.castShadow)) this.sun = o; else this.back ??= o; } });
      if (!this.sun) { this.sun = this.back; this.back = null; }
    }
    const S = this.sun, H = this.hemi, B = this.back;
    if (S) { (this.sunDir.value as THREE.Vector3).copy(S.position).sub(S.target.position).normalize(); (this.sunCol.value as THREE.Color).copy(S.color).multiplyScalar(S.intensity); }
    if (B) { (this.backDir.value as THREE.Vector3).copy(B.position).sub(B.target.position).normalize(); (this.backCol.value as THREE.Color).copy(B.color).multiplyScalar(B.intensity); }
    if (H) { (this.sky.value as THREE.Color).copy(H.color).multiplyScalar(H.intensity); (this.groundCol.value as THREE.Color).copy(H.groundColor).multiplyScalar(H.intensity); }
  }

  begin(): void { this.pool.count = 0; }
  /** false when there is no room */
  put(t: number, x: number, y: number, z: number, yaw: number, size: number, phase: number, seed: number, dissolve: number): boolean {
    const k = this.pool.count;
    if (k >= MAX_ENEMIES || !this.pool.ensure(k)) return false;
    this.pool.count++;
    const A = this.pool.data, o = k * 8;
    A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = yaw; A[o + 4] = size; A[o + 5] = this.slot[t] + Math.min(0.98, dissolve); A[o + 6] = phase; A[o + 7] = seed;
    return true;
  }
  dispose(): void { this.colour.dispose(); this.normal.dispose(); (this.pool.mesh.material as THREE.Material).dispose(); this.pool.mesh.geometry.dispose(); }
}

function target(): THREE.RenderTarget {
  const t = new THREE.RenderTarget(SIZE, SIZE, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, colorSpace: THREE.NoColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, samples: 0 });
  t.texture.name = 'crowd-atlas'; t.texture.anisotropy = 1;
  return t;
}
