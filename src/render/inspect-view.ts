// Monster inspector visuals: the live close-up portrait (a second camera that sees only the monster and what clings to it,
// before a painting of its homeland; rendered small into a render target and blitted into a scissored rectangle of the canvas under the inspector's portrait frame) and
// the selection marker (a turning ground ring and a chevron over the head).
import * as THREE from 'three/webgpu';
import { texture, uv, vec2, vec4, float, time, sin, length, smoothstep, uniform, renderOutput } from 'three/tsl';
import { hem, ss, PAD } from './fx/tslutil';
import type { Engine } from './engine';

export interface Focus { x: number; y: number; z: number; yaw: number; h: number; r: number; lift: number; type?: number }
/** the render layer the portrait camera sees */
export const PORTRAIT = 6;
const CLEAR = new THREE.Color();
const blank = (): THREE.Texture => { const t = new THREE.DataTexture(new Uint8Array([26, 20, 16, 255]), 1, 1); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
const nextFrame = (): Promise<void> => new Promise((go) => { if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(go, 0)); else go(); });

export interface Rect { x: number; y: number; w: number; h: number }

/** Where each walking monster's face is, per ENEMY_TYPES index: head centre height, forward reach and head radius over
 *  body height, the sine of the pitch the face looks along, and how many head radii of air the shot needs (horns,
 *  crowns, legs), and how far above the middle of the window the face sits, in hundredths of its height (below, where
 *  a crest or horns stand over it). The first four are measured from the baked walk clips by tools/monsters/face-frame.mts. */
const FACE: readonly [number, number, number, number, number, number][] = [
  [0.724, 0.365, 0.101, -0.32, 7, 4], // goblin
  [0.782, 0.215, 0.068, -0.15, 8.4, 4], // orc
  [0.807, 0.049, 0.062, -0.04, 8.8, -4], // skeleton
  [0.859, 0.258, 0.079, -0.26, 9.6, -6], // imp
  [0.751, 0.382, 0.099, -0.3, 7.8, 13], // ogre
  [0.544, 0.817, 0.186, -0.11, 11.2, 1], // burrower
  [0.677, 0.24, 0.069, -0.32, 11.2, -8], // shaman
  [0.696, 0.088, 0.062, 0.06, 16.5, -10], // boss
  [0.811, 0.133, 0.078, -0.15, 8.4, -5], // wraith
  [0.401, 0.428, 0.097, -0.28, 11.8, -1], // juggernaut
];

/** Where the portrait camera sits for a unit: in front of its face, a little to one side, and as low as the face looks. */
export function portraitPose(f: Focus & { type?: number }, out = { px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0, dist: 0, near: 0.1, rise: 5 }) {
  const [up, fwd, rad, pitch, air, rise] = FACE[f.type ?? 0] ?? [0.8, 0.1, 0.08, 0, 10, 5];
  const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
  const r = f.h * rad, dist = r * air;
  out.tx = f.x + fx * f.h * fwd; out.ty = f.y + f.lift + f.h * up; out.tz = f.z + fz * f.h * fwd;
  const a = f.yaw + 0.38; // a touch off the front: the face, not the profile
  // hunched heads look at the road: meet most of that angle, but stay clear of the ground
  const s = pitch * 0.75, c = Math.sqrt(1 - s * s);
  out.px = out.tx + Math.sin(a) * dist * c; out.pz = out.tz + Math.cos(a) * dist * c;
  out.py = Math.max(f.y + f.lift + f.h * 0.12, out.ty + s * dist);
  out.dist = dist; out.rise = rise;
  // the near plane slices away the crowd standing between the lens and the face, never the head itself
  out.near = Math.max(0.1, dist - Math.max(r * 2.4, f.r * 0.9 + 0.25));
  return out;
}

export class InspectView {
  readonly portraitCam = new THREE.PerspectiveCamera(30, 1, 0.1, 140);
  private rt: THREE.RenderTarget | null = null;
  private quad: THREE.QuadMesh | null = null;
  private fade = uniform(0);
  private frame = 0;
  private fresh = 0;
  /** eased yaw and head offset from the unit's feet */
  private smooth: { yaw: number; x: number; y: number; z: number } | null = null;
  private pose = portraitPose({ x: 0, y: 0, z: 0, yaw: 0, h: 1, r: 1, lift: 0 });
  private lights: THREE.DirectionalLight[] = [];
  private lightScan = 0;
  readonly marker = new THREE.Group();
  /** the marks' shaders are written (render/warm.ts); until then they wait, a few frames at most */
  canMark: (o: THREE.Object3D) => boolean = () => true;
  private ring: THREE.Mesh;
  private chevron: THREE.Mesh;
  private markColor = uniform(new THREE.Color(0xf2d27a));

  constructor(private engine: Engine) {
    this.portraitCam.layers.set(PORTRAIT);
    // ---- selection marker: double ring with turning ticks (no depth write) ----
    const ringMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    const p = uv().sub(0.5).mul(2 * PAD); // the ring runs at the full radius: a little more room around it
    const r = length(p);
    const ang = p.y.atan(p.x);
    const out = hem(r.div(PAD));
    const band = smoothstep(0.78, 0.84, r).mul(out);
    const inner = smoothstep(0.6, 0.64, r).mul(float(1).sub(smoothstep(0.66, 0.7, r))).mul(0.55);
    const ticks = smoothstep(0.55, 0.95, sin(ang.mul(12).add(time.mul(1.6)))).mul(smoothstep(0.86, 0.9, r)).mul(out);
    const pulse = sin(time.mul(4)).mul(0.15).add(0.85);
    ringMat.colorNode = vec4(this.markColor.mul(pulse), band.add(inner).add(ticks).clamp(0, 1).mul(0.9));
    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(2 * PAD, 2 * PAD), ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.renderOrder = 5;
    this.ring.frustumCulled = false;
    // chevron: a flat downward arrow that always faces the camera (billboarded each frame)
    const shape = new THREE.Shape([new THREE.Vector2(-0.5, 0.45), new THREE.Vector2(0, -0.3), new THREE.Vector2(0.5, 0.45), new THREE.Vector2(0.28, 0.45), new THREE.Vector2(0, 0.1), new THREE.Vector2(-0.28, 0.45)]);
    const chevMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, forceSinglePass: true });
    chevMat.colorNode = vec4(this.markColor.mul(pulse.mul(1.3)), float(0.95));
    this.chevron = new THREE.Mesh(new THREE.ShapeGeometry(shape), chevMat);
    this.chevron.renderOrder = 6;
    this.chevron.frustumCulled = false;
    this.marker.add(this.ring, this.chevron);
    this.marker.visible = false;
    engine.scene.add(this.marker);
  }

  /** show the marker on a unit (null hides it); tone: 0 common, 1 elite, 2 boss, 3 fallen */
  mark(f: Focus | null, tone = 0, groundY = 0) {
    this.marker.visible = !!f && this.marker.children.every(this.canMark);
    if (!f) return;
    this.markColor.value.set([0xe8dcc0, 0xf2c14e, 0xff5a3a, 0x8a7f70][tone] ?? 0xe8dcc0);
    const s = Math.max(0.9, f.r * 1.6);
    this.ring.scale.set(s, s, 1);
    this.ring.position.set(f.x, groundY + 0.12, f.z);
    const cam = this.engine.camera;
    const hover = f.y + f.lift + f.h + 0.5 + Math.sin(performance.now() / 260) * 0.15;
    const cs = Math.max(0.7, Math.min(2.2, cam.position.distanceTo(this.ring.position) * 0.018)) * Math.max(1, f.h / 4);
    this.chevron.position.set(f.x, hover + cs * 0.4, f.z);
    this.chevron.scale.setScalar(cs);
    this.chevron.quaternion.copy(cam.quaternion);
  }

  /**
   * Aim the portrait camera. `head` is the head as drawn (HordeRenderer.closeUpHead). The unit's own travel is followed
   * exactly, or a runner would outpace the lens; the head's offset from its feet is eased slowly, so the camera holds
   * steady while the head bobs in frame, and glides when the monster digs in, tumbles or falls.
   */
  aim(f: Focus, dt: number, snap = false, head: { x: number; y: number; z: number; yaw: number } | null = null) {
    if (head) f = { ...f, yaw: head.yaw };
    // a newly chosen monster has no drawn head until the next frame: settle on it then, without a glide
    if (snap) { this.smooth = null; this.fresh = head ? 0 : 2; } else if (this.fresh > 0) { if (head) { this.smooth = null; this.fresh = 0; } else this.fresh--; }
    const from = this.smooth?.yaw ?? f.yaw, turn = Math.atan2(Math.sin(f.yaw - from), Math.cos(f.yaw - from));
    const yaw = from + turn * Math.min(1, dt * 2.5);
    const p = portraitPose({ ...f, yaw }, this.pose);
    // no head to look at (burrowed, gone): settle on where the face would be
    const gx = (head ? head.x : p.tx) - f.x, gy = (head ? head.y : p.ty) - f.y, gz = (head ? head.z : p.tz) - f.z;
    const s = this.smooth ??= { yaw, x: gx, y: gy, z: gz }, k = 1 - Math.exp(-dt * 1.1), cap = f.h * dt; // and never faster than a slow pan: a skull may fly off
    const ease = (from: number, to: number): number => from + Math.max(-cap, Math.min(cap, (to - from) * k));
    s.yaw = yaw; s.x = ease(s.x, gx); s.y = ease(s.y, gy); s.z = ease(s.z, gz);
    const dx = f.x + s.x - p.tx, dy = f.y + s.y - p.ty, dz = f.z + s.z - p.tz;
    p.tx += dx; p.ty += dy; p.tz += dz; p.px += dx; p.pz += dz;
    p.py = Math.max(f.y + 0.3, p.py + dy); // a fallen head must not pull the lens into the ground
    // a tumbling head can swing at the lens: open the near plane for it
    if (head) p.near = Math.max(0.1, Math.min(p.near, Math.hypot(head.x - p.px, head.y - p.py, head.z - p.pz) - f.h * 0.16));
    const c = this.portraitCam;
    c.position.set(p.px, p.py, p.pz);
    c.near = p.near; c.far = p.dist + Math.max(f.h, f.r * 2) * 1.6; // what its neighbours wear stays out
    c.lookAt(p.tx, p.ty, p.tz);
    const window = c.aspect; c.setViewOffset(100, 100, 6, p.rise, 100, 100); // face left of the vitals
    c.aspect = window; c.updateProjectionMatrix(); // setViewOffset takes the shape of its 100 by 100
    c.updateMatrixWorld();
  }

  private target(W: number, H: number): THREE.RenderTarget {
    if (!this.rt) this.rt = new THREE.RenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: true, samples: 4 });
    else if (this.rt.width !== W || this.rt.height !== H) this.rt.setSize(W, H);
    return this.rt;
  }

  /** what clings to a body besides itself (ice, wards, signs): in the portrait too, each once its shader for it is ready */
  private worn: THREE.Object3D[] = [];
  wears(...list: (THREE.Object3D | null | undefined)[]): void { for (const o of list) if (o) { o.layers.enable(PORTRAIT); this.worn.push(o); } }

  /** the lights shine on the portrait's layer as well */
  private scanLights(): void {
    this.lightScan = 90;
    this.lights.length = 0;
    this.engine.scene.traverse((o) => {
      if (!(o as THREE.Light).isLight) return;
      o.layers.enable(PORTRAIT);
      if ((o as THREE.Light).castShadow && (o as THREE.DirectionalLight).shadow) this.lights.push(o as THREE.DirectionalLight);
    });
  }

  /** Build the shader one mesh needs for the portrait lens. It draws the monster and what it wears, never the battlefield: that
   *  took a second copy of every shader in the game, and the whole scene again every other frame. */
  private async warm(obj: THREE.Object3D): Promise<void> {
    const { renderer: r, scene } = this.engine, vis = obj.visible, mask = obj.layers.mask, cull = obj.frustumCulled;
    const rt0 = r.getRenderTarget(), mrt0 = r.getMRT();
    this.scanLights();
    // the draw list is gathered before compileAsync first yields: the state only has to hold until then
    obj.visible = true; obj.frustumCulled = false; obj.layers.enable(PORTRAIT);
    r.setRenderTarget(this.target(this.rt?.width ?? 360, this.rt?.height ?? 160)); r.setMRT(null);
    const job = r.compileAsync(obj, this.portraitCam, scene);
    r.setRenderTarget(rt0); r.setMRT(mrt0); obj.visible = vis; obj.layers.mask = mask; obj.frustumCulled = cull;
    await job;
  }
  /** meshes whose portrait shaders are ready (true) or on their way (false) */
  private warmed = new WeakMap<THREE.Object3D, boolean>();
  /** false: compile on first draw instead (fast mode, where software frames are too slow to spread the work over) */
  prewarm = true;
  /** one shader at a time, with a frame in between */
  private turn: Promise<unknown> = Promise.resolve();
  ensureWarm(o: THREE.Object3D): Promise<void> {
    if (this.warmed.has(o)) return this.turn.then(() => {});
    this.warmed.set(o, false);
    const job = this.turn.then(() => nextFrame()).then(() => this.warm(o)).catch(() => {}).then(() => { this.warmed.set(o, true); });
    this.turn = job;
    return job;
  }
  /** everything a monster may wear, in quiet moments */
  async warmWorn(): Promise<void> { for (const o of this.worn) await this.ensureWarm(o); }
  /** ready to draw? starts the work if nobody has */
  private isWarm(o: THREE.Object3D): boolean {
    const w = this.warmed.get(o);
    if (w === undefined) void this.ensureWarm(o);
    return w === true;
  }

  /** the painted land behind the monster: its own home (a small picture, softened by its mipmaps) */
  private backdrop = texture(blank());
  private backdropOf = '';
  private backdrops = new Map<string, THREE.Texture>();
  setBackdrop(url: string): void {
    if (url === this.backdropOf) return;
    this.backdropOf = url;
    let t = this.backdrops.get(url);
    if (!t) {
      this.backdrops.set(url, t = blank());
      const at = t;
      new THREE.TextureLoader().load(url, (got) => {
        got.flipY = false; got.colorSpace = THREE.SRGBColorSpace; got.generateMipmaps = true; got.minFilter = THREE.LinearMipmapLinearFilter;
        this.backdrops.set(url, got); at.dispose();
        if (this.backdropOf === url) this.backdrop.value = got;
      });
    }
    this.backdrop.value = t;
  }

  /**
   * After the main frame: draw the portrait (every other frame, low resolution) and blit it under `rect`
   * (CSS px, top-left origin). `rect` or `body` null skips all work: the stand-in glyph covers the moment a kind's model takes.
   */
  render(rect: Rect | null, body: THREE.Object3D | null = null, opacity = 1): boolean {
    if (!rect || !body || rect.w < 8 || rect.h < 8) return false;
    if (this.prewarm && !this.isWarm(body)) return false;
    const r = this.engine.renderer;
    const dpr = Math.min(1.5, r.getPixelRatio());
    const W = Math.min(640, Math.round(rect.w * dpr)), H = Math.min(400, Math.round(rect.h * dpr));
    const rt = this.target(W, H);
    if (!this.quad) {
      const m = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
      const q = uv();
      // soft vignette so the image melts into the frame
      const v = ss(0.75, 0.32, length(q.sub(0.5)));
      const drawn = texture(rt.texture, q);
      const land = this.backdrop.sample(q.mul(vec2(0.8, 0.62)).add(vec2(0.1, 0.16))).bias(float(1.5)).rgb.mul(0.45);
      const lit = drawn.rgb.add(land.mul(float(1).sub(drawn.a.clamp(0, 1)))).mul(v.mul(0.5).add(0.5)).mul(this.fade).mul(1.12);
      // tone mapping and sRGB happen here: the renderer's own output pass would squash its full-screen buffer into the rect
      m.fragmentNode = renderOutput(vec4(lit, 1), r.toneMapping, r.outputColorSpace);
      this.quad = new THREE.QuadMesh(m);
    }
    this.fade.value = opacity;
    if (this.portraitCam.aspect !== rect.w / rect.h) { this.portraitCam.aspect = rect.w / rect.h; this.portraitCam.updateProjectionMatrix(); }
    const scene = this.engine.scene;
    if ((this.frame++ & 1) === 0) {
      if (--this.lightScan <= 0) this.scanLights();
      // reuse this frame's shadow maps: the portrait must not pay for a second shadow pass
      const auto = this.lights.map((l) => l.shadow.autoUpdate);
      for (const l of this.lights) l.shadow.autoUpdate = false;
      const late = this.prewarm ? this.worn.filter((o) => o.visible && o.layers.mask !== 0 && !this.isWarm(o)) : [];
      for (const o of late) o.visible = false;
      const mask = body.layers.mask;
      body.layers.enable(PORTRAIT);
      const ca = r.getClearAlpha(), cc = r.getClearColor(CLEAR);
      const [cr, cg, cb] = [cc.r, cc.g, cc.b];
      r.setClearColor(0x000000, 0);
      r.setRenderTarget(rt);
      r.render(scene, this.portraitCam);
      r.setRenderTarget(null);
      r.setClearColor(new THREE.Color(cr, cg, cb), ca);
      body.layers.mask = mask;
      for (const o of late) o.visible = true;
      this.lights.forEach((l, k) => { l.shadow.autoUpdate = auto[k]; });
    }
    const ac = r.autoClear, tm = r.toneMapping, cs = r.outputColorSpace;
    r.autoClear = false;
    r.toneMapping = THREE.NoToneMapping;
    r.outputColorSpace = THREE.LinearSRGBColorSpace;
    r.setViewport(rect.x, rect.y, rect.w, rect.h);
    r.setScissor(rect.x, rect.y, rect.w, rect.h);
    r.setScissorTest(true);
    this.quad!.render(r);
    r.setScissorTest(false);
    const size = r.getSize(new THREE.Vector2());
    r.setViewport(0, 0, size.x, size.y);
    r.autoClear = ac; r.toneMapping = tm; r.outputColorSpace = cs;
    return true;
  }

  dispose() {
    this.rt?.dispose();
    this.engine.scene.remove(this.marker);
  }
}
