// Draws a route plan: one instanced draw of small flat signs on the road and in the air. The buffers are filled once per
// wave; after that only a few numbers change per frame (where the flow is, how visible it is), so it uploads nothing.
import * as THREE from 'three/webgpu';
import { Fn, attribute, uniform, vec2, vec3, vec4, float, mix, max, min, clamp, cameraPosition, normalize, length, exp, floor, fract, positionGeometry, varying, texture, step, select, fwidth } from 'three/tsl';
import { ss, hem } from '../fx/tslutil';
import { hex } from '../fx/palette';
import { KIND, GROW, type Slot } from './plan';
import { GLYPH, CELLS, RANGE } from './glyphs';

const CAP = 768;
/** a sign's quad is this much larger than its cell of the picture: outlines and glow end inside it */
const ROOM = 1.12;
/** by where the rift is: gold, bone, coral. Warm, so nothing here looks like ice, poison or a Prism's light; apart in brightness too */
export const ROAD_COLOUR: Record<string, number> = { West: 0xffae1f, South: 0xf4ecda, East: 0xff6242 };
export const FLYER_COLOUR = 0x86c0ff;
/** a sign is never narrower than this on screen (half width, CSS pixels) */
const MIN_PX = 6;
const CELL: Record<number, number> = { [KIND.ARROW]: GLYPH.ARROW, [KIND.WINGS]: GLYPH.WINGS, [KIND.SHADOW]: GLYPH.BLOB, [KIND.RIFT]: GLYPH.RIFT, [KIND.GATE]: GLYPH.GATE };

/** the roads of a mask in turn, six places long (so one, two or three roads repeat evenly), as base-4 digits; 3 = none */
export function pattern(mask: number): number {
  const list = [0, 1, 2].filter((r) => mask & (1 << r));
  let v = 0;
  for (let k = 5; k >= 0; k--) v = v * 4 + (list.length ? list[k % list.length] : 3);
  return v;
}

export class RouteMesh {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private arr = [0, 1, 2, 3].map(() => new Float32Array(CAP * 4));
  private attrs: THREE.InstancedBufferAttribute[];
  /** flow, in steps (0..12, then it starts again) */
  readonly phase = uniform(0);
  readonly show = uniform(0);
  /** strength of each road, and metres per pixel at one metre */
  readonly gain = uniform(new THREE.Vector4(1, 1, 1, 0.001));
  readonly colours = [0, 1, 2].map(() => uniform(new THREE.Color(1, 1, 1)));

  constructor(glyphs: THREE.Texture) {
    const g = this.geo;
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
    g.setIndex([0, 1, 2, 1, 3, 2]);
    g.instanceCount = 0;
    this.attrs = ['rA', 'rB', 'rD', 'rE'].map((n, i) => { const a = new THREE.InstancedBufferAttribute(this.arr[i], 4); g.setAttribute(n, a); return a; });
    const A = attribute('rA', 'vec4'), B = attribute('rB', 'vec4'), D = attribute('rD', 'vec4'), E = attribute('rE', 'vec4');
    const mat = new THREE.NodeMaterial();
    mat.transparent = true; mat.depthWrite = false; mat.side = THREE.DoubleSide; mat.forceSinglePass = true;
    mat.fog = false; // haze would tint the empty corners of every sign
    mat.blending = THREE.CustomBlending; mat.blendEquation = THREE.AddEquation; mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.OneMinusSrcAlphaFactor;

    const cell = E.x, f = fract(this.phase), px = this.gain.w;
    const isStill = step(GLYPH.RIFT - 0.5, cell).toVar(), upright = step(GLYPH.GATE - 0.5, cell);
    // the same curve as slotAt() in plan.ts
    const len = length(B.xz.sub(A.xz)), f2 = f.mul(f), f3 = f2.mul(f);
    const xz = A.xz.mul(f3.mul(2).sub(f2.mul(3)).add(1)).add(D.xy.mul(len).mul(f3.sub(f2.mul(2)).add(f)))
      .add(B.xz.mul(f2.mul(3).sub(f3.mul(2)))).add(D.zw.mul(len).mul(f3.sub(f2)));
    const p0 = vec3(xz.x, mix(A.y, B.y, f), xz.y).toVar();
    const toCam = cameraPosition.sub(p0).toVar(), dist = length(toCam).toVar();
    // discs with a number stand upright for the viewer, everything else points along the way
    const dir = normalize(mix(mix(D.xy, D.zw, f), toCam.xz.negate(), upright)).toVar();
    const fwd = normalize(vec3(dir.x, B.y.sub(A.y).div(max(len, 0.01)).mul(float(1).sub(isStill)), dir.y));
    const right = vec3(dir.y.negate(), 0, dir.x);
    const size = clamp(dist.mul(px).mul(MIN_PX), E.y, E.y.mul(GROW));
    const q = positionGeometry.xy;
    // a little towards the eye: on screen it stays where it is, but ruts and paving never cut through it
    mat.positionNode = p0.add(right.mul(q.x.mul(size).mul(ROOM))).add(fwd.mul(q.y.mul(size).mul(ROOM))).add(toCam.div(dist).mul(min(float(0.7), dist.mul(0.006).add(0.12))));

    // whose arrow this is: colours travel with the arrows, so the place in the pattern moves back as the flow moves on
    const place = E.z.sub(floor(this.phase).mul(float(1).sub(isStill))), k12 = place.sub(floor(place.div(12)).mul(12)), k = floor(k12.div(2).add(0.01));
    // only every second arrow and wing is drawn: enough to follow a road, and the road stays a road
    const drawn = max(step(2.5, cell), step(k12.sub(k.mul(2)), 0.5));
    const digit = (code: any, at: any) => { const v = floor(code.div(floor(float(4).pow(at).add(0.5))).add(0.0005)); return v.sub(floor(v.div(4)).mul(4)); };
    const next = floor(E.w.div(4096)), here = E.w.sub(next.mul(4096));
    const look = (d: any) => { const s = (i: number) => float(1).sub(step(0.5, d.sub(i).abs()));
      const [c0, c1, c2] = this.colours, w0 = s(0), w1 = s(1), w2 = s(2), w3 = s(3);
      return vec4(c0.mul(w0).add(c1.mul(w1)).add(c2.mul(w2)).add(vec3(...hex(0xf4ecda)).mul(w3)), this.gain.x.mul(w0).add(this.gain.y.mul(w1)).add(this.gain.z.mul(w2)).add(w3)); };
    const col = mix(look(digit(here, k)), look(digit(next, k)), f);
    const isAir = step(0.5, cell).mul(step(cell, 1.5)), isShade = step(1.5, cell).mul(step(cell, 2.5));
    const fade = mix(A.w, B.w, f);
    const vCol = varying(vec4(mix(mix(col.rgb, vec3(...hex(FLYER_COLOUR)), isAir), vec3(0), isShade), col.w.mul(mix(fade, float(1), isStill)).mul(this.show).mul(drawn)));
    const vQ = varying(q.mul(ROOM)), vCell = varying(vec2(cell.sub(floor(cell.div(CELLS)).mul(CELLS)), floor(cell.div(CELLS))));
    const vShade = varying(isShade), vAir = varying(isAir);
    mat.fragmentNode = Fn(() => {
      const uv = vCell.add(vQ.mul(0.5).add(0.5).clamp(0.02, 0.98)).div(CELLS);
      const d = texture(glyphs, uv).r.sub(0.5).mul(2 * RANGE).toVar();
      const w = max(fwidth(vQ.x), fwidth(vQ.y)).mul(0.6).toVar();
      const body = ss(w.negate(), w, d), edge = ss(w.negate(), w, d.add(w.mul(0.8).add(vAir.mul(0.05)).add(0.11)));
      const glow = exp(min(d, 0).mul(9)).mul(ss(-0.45, -0.15, d)).mul(float(1).sub(body)).mul(0.22);
      // brighter at the tip than at the tail: direction reads even in a still picture
      const lit = mix(0.62, 1.12, ss(-0.7, 0.6, vQ.y));
      const a = vCol.w.mul(hem(max(vQ.x.abs(), vQ.y.abs()).div(ROOM)));
      const soft = ss(-0.35, 0.7, d).mul(0.42);
      return select(vShade.greaterThan(0.5), vec4(0, 0, 0, soft.mul(a)),
        vec4(vCol.rgb.mul(body.mul(lit).add(glow)).mul(a), max(body.mul(0.96), edge.mul(vAir.mul(0.2).add(0.72))).mul(a)));
    })();
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false; this.mesh.visible = false;
    this.mesh.renderOrder = 2; // under monsters' marks, tower ghosts and every effect
    this.mesh.name = 'route-guide';
  }

  /** the wave's signs. The only upload there is */
  set(slots: readonly Slot[]): void {
    const [A, B, D, E] = this.arr, n = Math.min(CAP, slots.length);
    for (let i = 0; i < n; i++) {
      const s = slots[i], k = i * 4;
      A[k] = s.ax; A[k + 1] = s.ay; A[k + 2] = s.az; A[k + 3] = s.aa;
      B[k] = s.bx; B[k + 1] = s.by; B[k + 2] = s.bz; B[k + 3] = s.ba;
      D[k] = s.adx; D[k + 1] = s.adz; D[k + 2] = s.bdx; D[k + 3] = s.bdz;
      E[k] = s.kind === KIND.BADGE ? GLYPH.DIGIT + Math.min(9, s.n) : CELL[s.kind]; E[k + 1] = s.size; E[k + 2] = s.j; E[k + 3] = pattern(s.ma) + pattern(s.mb) * 4096;
    }
    this.geo.instanceCount = n;
    for (const a of this.attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
  }
  get count(): number { return this.geo.instanceCount; }
}
