// Monster inspector visuals: the live close-up portrait (a second camera on the same scene, rendered small into a
// render target and blitted into a scissored rectangle of the canvas under the inspector's portrait frame) and
// the selection marker (a turning ground ring and a chevron over the head).
import * as THREE from 'three/webgpu';
import { texture, uv, vec4, float, time, sin, length, smoothstep, uniform, renderOutput } from 'three/tsl';
import type { Engine } from './engine';

export interface Focus { x: number; y: number; z: number; yaw: number; h: number; r: number; lift: number; type?: number }
export interface Rect { x: number; y: number; w: number; h: number }

/** Neck height and forward reach as fractions of model height, per ENEMY_TYPES index (from the rig specs in
 *  src/render/horde/models.ts): the juggernaut and the delve maw carry their heads far out in front. */
const NECK: readonly [number, number][] = [
  [0.76, 0.1], [0.84, 0.03], [0.86, 0], [0.72, 0.05], [0.76, 0.2], [0.36, 0.95], [0.81, 0.05], [0.77, 0.03], [0.78, 0], [0.64, 0.4],
];

/** Pull-back per kind: broad and long-bodied ones need air around the head. */
const PULL = [1.3, 1.2, 1.05, 1.1, 1.2, 1.75, 1.05, 1.2, 1.05, 1.55];

/** Where the portrait camera sits for a unit: in front of its face, a little to one side and above eye line. */
export function portraitPose(f: Focus & { type?: number }, out = { px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0, dist: 0, near: 0.1 }) {
  const [ny, nz] = NECK[f.type ?? 0] ?? [0.8, 0];
  const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
  const head = f.y + f.lift + f.h * ny;
  const hx = f.x + fx * f.h * nz, hz = f.z + fz * f.h * nz;
  const dist = (f.h * 0.5 + f.r * 0.5 + 0.7) * (PULL[f.type ?? 0] ?? 1);
  const a = f.yaw + 0.3; // a touch off the front: the face, not the profile
  out.tx = hx; out.ty = head + f.h * 0.05; out.tz = hz;
  out.px = hx + Math.sin(a) * dist; out.pz = hz + Math.cos(a) * dist; out.py = head + f.h * 0.12;
  out.dist = dist;
  // the near plane slices away the crowd standing between the lens and the face, never the head itself
  out.near = Math.max(0.1, dist - f.r * 0.9 - 0.25);
  return out;
}

export class InspectView {
  readonly portraitCam = new THREE.PerspectiveCamera(30, 1, 0.1, 140);
  private rt: THREE.RenderTarget | null = null;
  private quad: THREE.QuadMesh | null = null;
  private fade = uniform(0);
  private frame = 0;
  private smooth: { yaw: number; x: number; y: number; z: number } | null = null;
  private pose = portraitPose({ x: 0, y: 0, z: 0, yaw: 0, h: 1, r: 1, lift: 0 });
  private lights: THREE.DirectionalLight[] = [];
  private lightScan = 0;
  readonly marker = new THREE.Group();
  private ring: THREE.Mesh;
  private chevron: THREE.Mesh;
  private markColor = uniform(new THREE.Color(0xf2d27a));

  constructor(private engine: Engine) {
    // ---- selection marker: double ring with turning ticks (no depth write) ----
    const ringMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const p = uv().sub(0.5).mul(2);
    const r = length(p);
    const ang = p.y.atan(p.x);
    const band = smoothstep(0.78, 0.84, r).mul(smoothstep(1.0, 0.94, r));
    const inner = smoothstep(0.6, 0.64, r).mul(smoothstep(0.7, 0.66, r)).mul(0.55);
    const ticks = smoothstep(0.55, 0.95, sin(ang.mul(12).add(time.mul(1.6)))).mul(smoothstep(0.86, 0.9, r)).mul(smoothstep(1.0, 0.95, r));
    const pulse = sin(time.mul(4)).mul(0.15).add(0.85);
    ringMat.colorNode = vec4(this.markColor.mul(pulse), band.add(inner).add(ticks).clamp(0, 1).mul(0.9));
    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.renderOrder = 5;
    this.ring.frustumCulled = false;
    // chevron: a flat downward arrow that always faces the camera (billboarded each frame)
    const shape = new THREE.Shape([new THREE.Vector2(-0.5, 0.45), new THREE.Vector2(0, -0.3), new THREE.Vector2(0.5, 0.45), new THREE.Vector2(0.28, 0.45), new THREE.Vector2(0, 0.1), new THREE.Vector2(-0.28, 0.45)]);
    const chevMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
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
    this.marker.visible = !!f;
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

  /** aim the portrait camera (smoothed so turning units do not whip the view) */
  aim(f: Focus, dt: number, snap = false) {
    if (!this.smooth || snap) this.smooth = { yaw: f.yaw, x: f.x, y: f.y, z: f.z };
    const s = this.smooth, k = Math.min(1, dt * 6);
    let d = f.yaw - s.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    s.yaw += d * Math.min(1, dt * 3); s.x += (f.x - s.x) * k; s.y += (f.y - s.y) * k; s.z += (f.z - s.z) * k;
    const p = portraitPose({ ...f, x: s.x, y: s.y, z: s.z, yaw: s.yaw }, this.pose);
    const c = this.portraitCam;
    c.position.set(p.px, p.py, p.pz);
    c.near = p.near; c.far = p.dist + 120;
    c.lookAt(p.tx, p.ty, p.tz);
    c.setViewOffset(100, 100, -8, 8, 100, 100); // face a little up: the afflictions run along the bottom
    c.updateMatrixWorld();
  }

  /**
   * After the main frame: re-render the portrait (every other frame, low resolution) and blit it under `rect`
   * (CSS px, top-left origin). `rect` null skips all work.
   */
  render(rect: Rect | null, opacity = 1): boolean {
    if (!rect || rect.w < 8 || rect.h < 8) return false;
    const r = this.engine.renderer;
    const dpr = Math.min(1.5, r.getPixelRatio());
    const W = Math.min(640, Math.round(rect.w * dpr)), H = Math.min(400, Math.round(rect.h * dpr));
    if (!this.rt) {
      this.rt = new THREE.RenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: true, samples: 4 });
      const m = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
      const q = uv();
      // soft vignette so the image melts into the frame
      const v = smoothstep(0.75, 0.32, length(q.sub(0.5)));
      const lit = texture(this.rt.texture, q).rgb.mul(v.mul(0.5).add(0.5)).mul(this.fade).mul(1.12);
      // tone mapping and sRGB happen here: the renderer's own output pass would squash its full-screen buffer into the rect
      m.fragmentNode = renderOutput(vec4(lit, 1), r.toneMapping, r.outputColorSpace);
      this.quad = new THREE.QuadMesh(m);
    } else if (this.rt.width !== W || this.rt.height !== H) this.rt.setSize(W, H);
    this.fade.value = opacity;
    this.portraitCam.aspect = rect.w / rect.h;
    this.portraitCam.updateProjectionMatrix();
    const scene = this.engine.scene;
    if ((this.frame++ & 1) === 0) {
      // reuse this frame's shadow maps: the portrait must not pay for a second shadow pass
      if (--this.lightScan <= 0) {
        this.lightScan = 90;
        this.lights.length = 0;
        scene.traverse((o) => { if ((o as THREE.Light).isLight && (o as THREE.Light).castShadow && (o as THREE.DirectionalLight).shadow) this.lights.push(o as THREE.DirectionalLight); });
      }
      const auto = this.lights.map((l) => l.shadow.autoUpdate);
      for (const l of this.lights) l.shadow.autoUpdate = false;
      const markerVis = this.marker.visible;
      this.marker.visible = false;
      r.setRenderTarget(this.rt);
      r.render(scene, this.portraitCam);
      r.setRenderTarget(null);
      this.marker.visible = markerVis;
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
