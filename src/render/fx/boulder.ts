// The stones of the Boulder Cradle on their way: one mesh for all stones, one for the ruts they press into the road.
// Dust, chips and flames go through the shared particle pools (FxRenderer.stones).
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Stone } from '../../sim/boulder';
import { ELEMENTS } from '../../sim/components';
import { stoneGeo } from '../structures/stone';
import { fnoise, noise } from './noise';
import { drape, follows } from './land';
import { hem, ss, PAD } from './tslutil';
import { STYLE } from '../structures/style';
import { srgb } from './palette';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const { Fn, attribute, positionGeometry, positionLocal, normalLocal, float, vec3, vec4, mix, uv, abs, sin, uniform } = TSL as N;
const MOST = 128, RUTS = 420, RUT_LIFE = 14, EACH = 1.5;
const EARTH = srgb(0.17, 0.13, 0.1);

const axle = new THREE.Vector3(), turn = new THREE.Quaternion();
/** turns a stone of radius r that moved by dx, dz: about the axle across its way, by the ground it covered, so it never slides */
export function rollBy(q: THREE.Quaternion, dx: number, dz: number, r: number): void {
  const d = Math.hypot(dx, dz);
  if (d > 1e-5 && d < 6) q.premultiply(turn.setFromAxisAngle(axle.set(dz / d, 0, -dx / d), d / r)).normalize();
}

export class BoulderFx {
  readonly group = new THREE.Group();
  readonly body: THREE.InstancedMesh; readonly ruts: THREE.Mesh;
  private look: THREE.InstancedBufferAttribute; private rock: THREE.InstancedBufferAttribute;
  private rA = new Float32Array(RUTS * 4); private rB = new Float32Array(RUTS * 4); private lie = new Float32Array(RUTS * 2);
  private rutAttrs: THREE.InstancedBufferAttribute[]; private rutGeo: THREE.InstancedBufferGeometry;
  private at = 0; private used = 0; private last = new Map<number, { x: number; z: number; px: number; pz: number; q: THREE.Quaternion; rut: boolean }>();
  private now = uniform(0);
  private m = new THREE.Matrix4(); private p = new THREE.Vector3(); private s = new THREE.Vector3(); private c = new THREE.Color();

  constructor() {
    // ---- the stone: hewn faces, grain and moss-dark hollows; in its seams the element: embers, ice, coin
    const g = stoneGeo(6), sL = attribute('sL', 'vec4'), sR = attribute('sR', 'vec4'), mat = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4); this.rock = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
    g.setAttribute('sL', this.look); g.setAttribute('sR', this.rock);
    const at = positionGeometry, grain = fnoise(at.mul(5), 3, 2, 0.5), big = noise(at.mul(1.7).add(3.1)), vein = ss(0.075, 0.0, abs(noise(at.mul(1.9).add(7.7)).add(grain.mul(0.12))));
    const shade = attribute('color', 'vec3').mul(float(0.9).add(grain.mul(0.42)).add(big.mul(0.2))), cold = sR.w;
    const stone = sR.xyz.mul(shade), ice = mix(vec3(0.3, 0.52, 0.66), vec3(0.78, 0.9, 0.96), ss(-0.3, 0.6, grain.add(big)));
    mat.colorNode = mix(stone, ice, cold.mul(ss(-0.5, 0.35, big.add(grain.mul(0.5))))).mul(float(1).sub(vein.mul(0.55)));
    mat.roughnessNode = mix(float(0.93), float(0.35), cold);
    mat.emissiveNode = sL.xyz.mul(vein).mul(sL.w);
    mat.positionNode = positionLocal.add(normalLocal.mul(grain.mul(0.018)));
    this.body = new THREE.InstancedMesh(g, mat, MOST);
    this.body.name = 'fx-boulders'; this.body.castShadow = this.body.receiveShadow = true;
    // ---- the rut: pressed earth between two low banks, lying on the road; pieces overlap and fade into each other
    const plane = new THREE.PlaneGeometry(1, 1, 2, 3); plane.rotateX(-Math.PI / 2);
    const rg = this.rutGeo = new THREE.InstancedBufferGeometry(); rg.index = plane.index; rg.setAttribute('position', plane.attributes.position); rg.setAttribute('uv', plane.attributes.uv); rg.instanceCount = 0;
    const mk = (n: string, a: Float32Array, k: number) => { const b = new THREE.InstancedBufferAttribute(a, k); rg.setAttribute(n, b); return b; };
    this.rutAttrs = [mk('rA', this.rA, 4), mk('rB', this.rB, 4), mk('rT', this.lie, 2)];
    const A = attribute('rA', 'vec4'), B = attribute('rB', 'vec4'), T = attribute('rT', 'vec2'), rm = new THREE.NodeMaterial();
    rm.transparent = true; rm.depthWrite = false; rm.polygonOffset = true; rm.polygonOffsetFactor = -2; rm.polygonOffsetUnits = -4;
    // A: middle x, y, z and half width; B: sine and cosine of the way it rolls, length, birth
    const lx = positionGeometry.x.mul(A.w).mul(2 * PAD), lz = positionGeometry.z.mul(B.z).mul(PAD), wx = A.x.add(lx.mul(B.y)).add(lz.mul(B.x)), wz = A.z.sub(lx.mul(B.x)).add(lz.mul(B.y));
    rm.positionNode = vec3(wx, A.y.add(drape(T, wx, wz)), wz);
    rm.fragmentNode = Fn(() => {
      const c = uv().sub(0.5).mul(2 * PAD).toVar(), age = this.now.sub(B.w).div(RUT_LIFE).clamp(0, 1), n = fnoise(vec3(A.x.add(c.x), A.z.add(c.y.mul(1.6)), 0.3).mul(1.9), 3, 2, 0.5);
      const w = abs(c.x).add(n.mul(0.13)), dip = ss(0.62, 0.3, w), bank = ss(0.45, 0.66, w).mul(ss(0.92, 0.7, w));
      const along = ss(1.0, 0.45, abs(c.y)), side = hem(abs(c.x).div(PAD)), live = ss(1.0, 0.55, age);
      const grit = float(0.75).add(n.mul(0.5)).add(sin(c.y.mul(9).add(n.mul(4))).mul(0.08));
      const col = mix(vec3(...EARTH).mul(0.62), vec3(...EARTH).mul(2.1), bank.mul(0.8)).mul(grit);
      return vec4(col, dip.mul(0.5).add(bank.mul(0.34)).mul(along).mul(side).mul(live).clamp(0, 1));
    })();
    this.ruts = new THREE.Mesh(rg, rm); this.ruts.name = 'fx-ruts'; this.ruts.renderOrder = 4;
    for (const o of [this.body, this.ruts]) { o.frustumCulled = false; o.visible = false; this.group.add(o); }
    this.body.count = 0;
  }

  /** a piece of the rut: middle, half width, sine and cosine of the way, length */
  press(x: number, y: number, z: number, half: number, sx: number, cz: number, len: number, time: number) {
    const i = this.at, o = i * 4; this.at = (this.at + 1) % RUTS; this.used = Math.min(RUTS, this.used + 1);
    this.rA[o] = x; this.rA[o + 1] = y + 0.05; this.rA[o + 2] = z; this.rA[o + 3] = half;
    this.rB[o] = sx; this.rB[o + 1] = cz; this.rB[o + 2] = len; this.rB[o + 3] = time;
    follows(x, y, z, len * 0.5, this.lie, i * 2);
    for (const a of this.rutAttrs) a.needsUpdate = true;
  }

  frame(stones: readonly Stone[], time: number) {
    this.now.value = time;
    let n = 0;
    for (const s of stones) {
      if (s.wait > 0 || n >= MOST) continue;
      let l = this.last.get(s.id);
      if (!l) this.last.set(s.id, l = { x: s.x, z: s.z, px: s.x, pz: s.z, q: new THREE.Quaternion().setFromAxisAngle(this.p.set(Math.sin(s.id), 0, Math.cos(s.id)), s.id * 1.7), rut: false });
      rollBy(l.q, s.x - l.px, s.z - l.pz, s.r); l.px = s.x; l.pz = s.z;
      const st = STYLE[s.element], o = n * 4, hot = s.element === 'fire' ? 2.4 : s.element === 'frost' ? 0.25 : 1.3;
      this.body.setMatrixAt(n, this.m.compose(this.p.set(s.x, s.y, s.z), l.q, this.s.setScalar(s.r)));
      this.c.setHex(ELEMENTS[s.element].color); this.look.array.set([this.c.r, this.c.g, this.c.b, hot], o);
      this.c.setHex(st.stone); this.rock.array.set([this.c.r, this.c.g, this.c.b, s.element === 'frost' || s.element2 === 'frost' ? Math.min(1, 0.35 + s.went / 30) : 0], o);
      n++;
      if (s.state !== 1) continue;
      const y = s.y - s.r;
      if (!l.rut) { l.rut = true; l.x = s.x; l.z = s.z; }
      else { const dx = s.x - l.x, dz = s.z - l.z, d = Math.hypot(dx, dz); if (d >= EACH) { this.press((s.x + l.x) / 2, y, (s.z + l.z) / 2, s.r * 0.95, dx / d, dz / d, d + 2.2, time); l.x = s.x; l.z = s.z; } }
    }
    for (const id of this.last.keys()) if (!stones.some((s) => s.id === id)) this.last.delete(id);
    this.body.count = n; this.body.visible = n > 0;
    if (n) { this.body.instanceMatrix.needsUpdate = this.look.needsUpdate = this.rock.needsUpdate = true; }
    // a new wave starts its clock anew, and a rut older than its life costs nothing
    let live = false; for (let i = 0; i < this.used && !live; i++) { const a = time - this.rB[i * 4 + 3]; live = a >= 0 && a < RUT_LIFE; }
    this.rutGeo.instanceCount = live ? this.used : 0; this.ruts.visible = live;
  }
  dispose() { for (const o of [this.body, this.ruts]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }
}

