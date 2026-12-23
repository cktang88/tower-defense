// The stones of the Boulder Cradle on their way: one mesh for all stones, one for the ruts they press into the road.
// Dust, chips and flames go through the shared particle pools (FxRenderer.stones).
import { hypot } from './hypot';
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Stone } from '../../sim/boulder';
import { ELEMENTS } from '../../sim/components';
import { crownGeo, rockGeo } from '../structures/stone';
import { fnoise, noise } from './noise';
import { drape, follows } from './land';
import { hem, ss, PAD } from './tslutil';
import { srgb } from './palette';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const { Fn, attribute, positionGeometry, positionView, positionViewDirection, normalView, cameraProjectionMatrix, float, step, vec3, vec4, mix, uv, abs, sin, uniform } = TSL as N;
/** it is drawn so much bigger than it hits, standing on the same spot; and it is drawn as if it were so many metres nearer: its own flames and whoever stands round its foot do not hide it */
const SHOW = 1.36, NEARER = 2.8;
const MOST = 128, RUTS = 420, RUT_LIFE = 14, UNDER = 12, EACH = 1.5;
/** granite: well off the grey of a road, light enough to have a light side */
const ROCK = srgb(0.72, 0.65, 0.56);
const EARTH = srgb(0.17, 0.13, 0.1);

const axle = new THREE.Vector3(), turn = new THREE.Quaternion();
/** turns a stone of radius r that moved by dx, dz: about the axle across its way, by the ground it covered, so it never slides */
export function rollBy(q: THREE.Quaternion, dx: number, dz: number, r: number): void {
  const d = hypot(dx, dz);
  if (d > 1e-5 && d < 6) q.premultiply(turn.setFromAxisAngle(axle.set(dz / d, 0, -dx / d), d / r)).normalize();
}

export class BoulderFx {
  readonly group = new THREE.Group();
  readonly body: THREE.InstancedMesh; readonly ruts: THREE.Mesh; readonly spikes: THREE.InstancedMesh; readonly chips: THREE.InstancedMesh;
  private look: THREE.InstancedBufferAttribute; private rock: THREE.InstancedBufferAttribute; private kind: THREE.InstancedBufferAttribute; private e = new THREE.Euler(); private o = new THREE.Quaternion();
  private rA = new Float32Array(RUTS * 4); private rB = new Float32Array(RUTS * 4); private lie = new Float32Array(RUTS * 2);
  private rutAttrs: THREE.InstancedBufferAttribute[]; private rutGeo: THREE.InstancedBufferGeometry;
  private at = 0; private used = 0; private last = new Map<number, { x: number; z: number; px: number; pz: number; q: THREE.Quaternion; rut: boolean }>();
  private now = uniform(0);
  private m = new THREE.Matrix4(); private p = new THREE.Vector3(); private s = new THREE.Vector3(); private c = new THREE.Color();

  constructor() {
    // ---- the stone: broken rock; its element is what fills the cracks and what has grown on it, never a colour laid over all of it
    // sL: colour of the element, and its seed; sR: colour of the rock, and how far the ice has grown; sK: how much of it is lava, ice, slime, metal
    const g = rockGeo(), sL = attribute('sL', 'vec4'), sR = attribute('sR', 'vec4'), sK = attribute('sK', 'vec4'), mat = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
    const inst = () => new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
    this.look = inst(); this.rock = inst(); this.kind = inst();
    g.setAttribute('sL', this.look); g.setAttribute('sR', this.rock); g.setAttribute('sK', this.kind);
    const at = positionGeometry, grain = fnoise(at.mul(7), 4, 2, 0.55), big = noise(at.mul(1.9).add(3.1)), fine = noise(at.mul(21)), gap = attribute('aCrack', 'float');
    const rock = sR.xyz.mul(attribute('color', 'vec3')).mul(float(0.92).add(grain.mul(0.5)).add(fine.mul(0.16))).mul(mix(vec3(0.82, 0.86, 0.95), vec3(1.16, 1.02, 0.86), ss(-0.4, 0.5, big)));
    // the crack is as wide as the noise lets it be: hair in one place, a hand's breadth in the next, closed in a third
    const wide = float(0.055).add(big.mul(0.075)).add(grain.mul(0.03)).max(0.004), open = ss(1, 0.45, gap.div(wide)), deep = ss(0.6, 0.05, gap.div(wide));
    const crust = sR.w.mul(ss(-0.45, 0.2, big.add(grain.mul(0.7)))), ooze = sK.z.mul(ss(0.05, 0.3, big.add(grain.mul(0.45)).add(open.mul(0.5))));
    const ice = mix(vec3(0.2, 0.42, 0.6), vec3(0.8, 0.92, 0.98), ss(-0.35, 0.5, grain.add(fine.mul(0.4)))), slime = sL.xyz.mul(float(0.3).add(ss(-0.3, 0.5, grain).mul(0.35)));
    mat.colorNode = mix(mix(mix(rock, sL.xyz.mul(0.75), sK.w.mul(open)), ice, crust), slime, ooze).mul(float(1).sub(open.mul(float(1).sub(sK.w)).mul(0.6)));
    mat.roughnessNode = mix(mix(float(0.95), float(0.22), crust), float(0.12), ooze.max(sK.w.mul(open).mul(0.9)));
    mat.metalnessNode = sK.w.mul(open);
    const beat = sin(this.now.mul(3.1).add(big.mul(9)).add(sL.w)).mul(0.22).add(0.78);
    const lava = mix(sL.xyz.mul(1.5), vec3(1, 0.72, 0.28).mul(3.4), deep).mul(open), faint = sL.xyz.mul(open).mul(deep.mul(0.7).add(0.45));
    const heat = sL.xyz.mul(ss(3.2, 0.6, gap.div(wide))).mul(0.16); // the rock beside a crack is lit by it
    mat.emissiveNode = mix(faint.mul(float(1).sub(sK.w.mul(0.7))).mul(float(1).sub(crust)), lava.add(heat), sK.x).mul(beat).add(sL.xyz.mul(ooze).mul(0.1));
    // light catches its edge, so that it stands out from road and crowd
    const edge = float(1).sub(normalView.dot(positionViewDirection).clamp(0, 1)).pow(2.6);
    mat.emissiveNode = (mat.emissiveNode as N).add(mix(vec3(0.62, 0.55, 0.45), sL.xyz, 0.35).mul(edge).mul(0.42));
    const nearer = cameraProjectionMatrix.mul(vec4(positionView.mul(float(1).sub(float(NEARER).div(positionView.length()))), 1));
    mat.vertexNode = nearer;
    this.body = new THREE.InstancedMesh(g, mat, MOST);
    this.body.name = 'fx-boulders'; this.body.castShadow = this.body.receiveShadow = true;
    // ice that stands off it, and what gravity keeps going round it: one mesh each, there only when such a stone is
    const im = new THREE.MeshStandardNodeMaterial({ metalness: 0, roughness: 0.18, color: 0x9fd4ee, emissive: 0x16425c }), cm = new THREE.MeshStandardNodeMaterial({ metalness: 0, roughness: 0.95, color: 0x5a5262, emissive: 0x1c0a38 });
    im.vertexNode = nearer;
    this.spikes = new THREE.InstancedMesh(crownGeo('spikes'), im, 24); this.chips = new THREE.InstancedMesh(crownGeo('chips'), cm, 24);
    this.spikes.name = 'fx-boulder-ice'; this.chips.name = 'fx-boulder-chips'; this.spikes.castShadow = this.chips.castShadow = true;
    // ---- the rut: pressed earth between two low banks, lying on the road; pieces overlap and fade into each other
    const plane = new THREE.PlaneGeometry(1, 1, 2, 3); plane.rotateX(-Math.PI / 2);
    const rg = this.rutGeo = new THREE.InstancedBufferGeometry(); rg.index = plane.index; rg.setAttribute('position', plane.attributes.position); rg.setAttribute('uv', plane.attributes.uv); rg.instanceCount = 0;
    const mk = (n: string, a: Float32Array, k: number) => { const b = new THREE.InstancedBufferAttribute(a, k); rg.setAttribute(n, b); return b; };
    this.rutAttrs = [mk('rA', this.rA, 4), mk('rB', this.rB, 4), mk('rT', this.lie, 2)];
    const A = attribute('rA', 'vec4'), B = attribute('rB', 'vec4'), T = attribute('rT', 'vec2'), rm = new THREE.NodeMaterial();
    rm.transparent = true; rm.depthWrite = false; rm.polygonOffset = true; rm.polygonOffsetFactor = -2; rm.polygonOffsetUnits = -4;
    // A: middle x, y, z and half width; B: sine and cosine of the way it rolls, length, birth
    const lx = positionGeometry.x.mul(abs(A.w)).mul(2 * PAD), lz = positionGeometry.z.mul(B.z).mul(PAD), wx = A.x.add(lx.mul(B.y)).add(lz.mul(B.x)), wz = A.z.sub(lx.mul(B.x)).add(lz.mul(B.y));
    rm.positionNode = vec3(wx, A.y.add(drape(T, wx, wz)), wz);
    rm.fragmentNode = Fn(() => {
      const c = uv().sub(0.5).mul(2 * PAD).toVar(), under = step(A.w, 0), dark = ss(0.96, 0.6, c.length()).mul(0.78), age = this.now.sub(B.w).div(RUT_LIFE).clamp(0, 1), n = fnoise(vec3(A.x.add(c.x), A.z.add(c.y.mul(1.6)), 0.3).mul(1.9), 3, 2, 0.5);
      const w = abs(c.x).add(n.mul(0.13)), dip = ss(0.62, 0.3, w), bank = ss(0.45, 0.66, w).mul(ss(0.92, 0.7, w));
      const along = ss(1.0, 0.45, abs(c.y)), side = hem(abs(c.x).div(PAD)), live = ss(1.0, 0.55, age);
      const grit = float(0.75).add(n.mul(0.5)).add(sin(c.y.mul(9).add(n.mul(4))).mul(0.08));
      const col = mix(vec3(...EARTH).mul(0.62), vec3(...EARTH).mul(2.1), bank.mul(0.8)).mul(grit);
      return mix(vec4(col, dip.mul(0.8).add(bank.mul(0.5)).mul(along).mul(side).mul(live).clamp(0, 1)), vec4(0.012, 0.011, 0.012, dark), under);
    })();
    this.ruts = new THREE.Mesh(rg, rm); this.ruts.name = 'fx-ruts'; this.ruts.renderOrder = 4;
    for (const o of [this.body, this.spikes, this.chips, this.ruts]) { o.frustumCulled = false; o.visible = false; this.group.add(o); }
    this.body.count = this.spikes.count = this.chips.count = 0; this.at = UNDER;
  }

  /** a piece of the rut: middle, half width, sine and cosine of the way, length */
  press(x: number, y: number, z: number, half: number, sx: number, cz: number, len: number, time: number) {
    const i = this.at; this.at = this.at + 1 < RUTS ? this.at + 1 : UNDER; this.used = Math.max(this.used, i + 1);
    this.lay(i, x, y, z, half, sx, cz, len, time);
  }
  /** piece i; a negative half width makes it the shadow under a stone. The first UNDER pieces are those */
  private lay(i: number, x: number, y: number, z: number, half: number, sx: number, cz: number, len: number, time: number) {
    const o = i * 4;
    this.rA[o] = x; this.rA[o + 1] = y + 0.05; this.rA[o + 2] = z; this.rA[o + 3] = half;
    this.rB[o] = sx; this.rB[o + 1] = cz; this.rB[o + 2] = len; this.rB[o + 3] = time;
    follows(x, y, z, len * 0.5, this.lie, i * 2);
    for (const a of this.rutAttrs) a.needsUpdate = true;
  }

  frame(stones: readonly Stone[], time: number) {
    this.now.value = time;
    let n = 0, cold = 0, held = 0, on = 0;
    for (const s of stones) {
      if (s.wait > 0 || n >= MOST) continue;
      let l = this.last.get(s.id);
      if (!l) this.last.set(s.id, l = { x: s.x, z: s.z, px: s.x, pz: s.z, q: new THREE.Quaternion().setFromAxisAngle(this.p.set(Math.sin(s.id), 0, Math.cos(s.id)), s.id * 1.7), rut: false });
      rollBy(l.q, s.x - l.px, s.z - l.pz, s.r); l.px = s.x; l.pz = s.z;
      const big = s.state === 0 ? 1 + (SHOW - 1) * Math.min(1, s.t * 2) : SHOW;
      const o = n * 4, is = (e: string, half = 0.6) => (s.element === e ? 1 : s.element2 === e ? half : 0), frozen = is('frost') ? Math.min(1, 0.55 + s.went / 40) * is('frost', 0.8) : 0;
      this.body.setMatrixAt(n, this.m.compose(this.p.set(s.x, s.y + s.r * (big - 1), s.z), l.q, this.s.setScalar(s.r * big)));
      this.c.setHex(ELEMENTS[s.element].color); this.look.array.set([this.c.r, this.c.g, this.c.b, s.id * 1.7], o);
      this.rock.array.set([ROCK[0], ROCK[1], ROCK[2], frozen], o);
      this.kind.array.set([Math.max(is('fire'), is('gravity', 0) * 0.35, is('lightning', 0) * 0.5, is('arcane', 0) * 0.4), frozen, is('poison'), is('gold')], o);
      if (frozen > 0 && cold < 24) this.spikes.setMatrixAt(cold++, this.m.compose(this.p, l.q, this.s.setScalar(s.r * big * (0.9 + 0.16 * frozen))));
      if (is('gravity') && held < 24) this.chips.setMatrixAt(held++, this.m.compose(this.p, this.o.setFromEuler(this.e.set(0.35 * Math.sin(time * 0.9), time * 2.6 + s.id, 0.3)), this.s.setScalar(s.r * big)));
      if (s.state === 1 && on < UNDER && s.lift < 4) { const w = s.r * (1.75 - 0.15 * s.lift), f = s.r * 0.55; this.lay(on++, s.x + Math.sin(s.yaw) * f, s.y - s.r - s.lift, s.z + Math.cos(s.yaw) * f, -w, 0, 1, w * 2, time); }
      n++;
      if (s.state !== 1) continue;
      const y = s.y - s.r;
      if (s.lift > 0.4) { l.rut = false; continue; } // in the air it presses nothing
      if (!l.rut) { l.rut = true; l.x = s.x; l.z = s.z; }
      else { const dx = s.x - l.x, dz = s.z - l.z, d = hypot(dx, dz); if (d >= EACH) { this.press((s.x + l.x) / 2, y, (s.z + l.z) / 2, s.r * 1.25, dx / d, dz / d, d + 2.2, time); l.x = s.x; l.z = s.z; } }
    }
    for (const id of this.last.keys()) if (!stones.some((s) => s.id === id)) this.last.delete(id);
    for (; on < UNDER && this.rA[on * 4 + 3] !== 0; on++) { this.rA[on * 4 + 3] = 0; this.rB[on * 4 + 2] = 0; for (const a of this.rutAttrs) a.needsUpdate = true; } // no stone, no shadow
    this.spikes.count = cold; this.spikes.visible = cold > 0; this.chips.count = held; this.chips.visible = held > 0;
    if (cold) this.spikes.instanceMatrix.needsUpdate = true; if (held) this.chips.instanceMatrix.needsUpdate = true;
    this.body.count = n; this.body.visible = n > 0;
    if (n) { this.body.instanceMatrix.needsUpdate = this.look.needsUpdate = this.rock.needsUpdate = this.kind.needsUpdate = true; }
    // a new wave starts its clock anew, and a rut older than its life costs nothing
    let live = false; for (let i = 0; i < this.used && !live; i++) { const a = time - this.rB[i * 4 + 3]; live = this.rA[i * 4 + 3] !== 0 && a >= 0 && a < RUT_LIFE; }
    this.rutGeo.instanceCount = live ? Math.max(UNDER, this.used) : 0; this.ruts.visible = live;
  }
  dispose() { for (const o of [this.body, this.spikes, this.chips, this.ruts]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }
}

