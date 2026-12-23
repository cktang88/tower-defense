// A steady picture while the camera moves. One sample a pixel makes edges crawl as they pass over the pixel grid. This pass finds
// where each spot of the land was one frame ago (from its depth) and mixes that in, so a few frames add up to smooth edges.
//   - No jitter: with the camera at rest the land's weight falls to nothing and the picture is exactly the drawn one, never soft.
//   - Whatever may have moved by itself (foes, towers: the actor mask, carried in alpha) takes no part when near. From afar a foe
//     walks less than a pixel a frame, and gets a light mix, also at rest: its outline stops crawling and leaves no trail.
//     How light depends on how far foes walk between two pictures: at triple speed or on a large screen they get none.
//   - Towers and walls stand still: from afar they are steadied like the land. Near by they are left alone, as their turrets turn.
//   - What moves on its own without a depth (shots, sparks, smoke, rings: the quick mask) takes no part, nor does the place it left.
//   - The old colour is held within what the neighbours show now, so nothing that is gone can stay behind.
// One full-screen pass of about eight reads of 4 bytes. off() leaves it out without rebuilding anything.
import * as THREE from 'three/webgpu';
import { Fn, If, abs, clamp, float, max, min, mix, rtt, smoothstep, step, texture, uniform, uv, vec2, vec4 } from 'three/tsl';

type N = any;
/** share of the last picture: for land while the camera moves, for far foes */
export const KEEP = { land: 0.72, actor: 0.5, built: 0.9 } as const;
/** the old colour of a tower may differ from its neighbours by this share of their spread: a thin edge that falls between two pixels now is not lost */
const LOOSE = 0.6;
/** foes and towers come into it from this far to that far, along the line of sight to the ground (m) */
const FAR = [85, 115] as const;
/** how fast foes walk (m/s), and by how many pixels a frame their share falls to nothing */
const WALK = 3, STRIDE = 1.5;
/** alpha of the picture: up to here an actor, above it something quick */
export const ACTOR = 0.4;
/** alpha of what is tagged like an actor but stands still: towers, walls, the fortress */
export const BUILT = 0.1;

/** maps (u, v, depth) of this frame to where it was in the last one: x/w, y/w are its u and v. Both run downwards in v */
export function backInTime(now: THREE.Matrix4, was: THREE.Matrix4, gl: boolean, out = new THREE.Matrix4()): THREE.Matrix4 {
  const z = gl ? [2, -1] : [1, 0];
  out.set(2, 0, 0, -1, 0, -2, 0, 1, 0, 0, z[0], z[1], 0, 0, 0, 1);
  out.premultiply(new THREE.Matrix4().copy(now).invert()).premultiply(was);
  return out.premultiply(new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, -0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1));
}

/** how far the camera looks before it meets the ground, m: a flat view looks further than it is high */
const sight = (c: THREE.Camera): number => { const y = Math.max(2, Math.abs(c.position.y)); return Math.min(y * 3, y / Math.max(0.01, Math.abs(c.matrixWorld.elements[9]))); };
const afar = (view: number): number => Math.min(1, Math.max(0, (view - FAR[0]) / (FAR[1] - FAR[0])));

export interface Steady { node: N; update(camera: THREE.PerspectiveCamera, width: number, height: number, passed: number): void; run(on: boolean): void; away(camera: THREE.Camera): number }

/** `input`: an rtt() of the finished picture, alpha: actor * ACTOR, BUILT, or more where something quick is */
export function steady(input: N, readDepth: (at: N) => N, gl: boolean): Steady {
  const back = uniform(new THREE.Matrix4()), dot1 = uniform(new THREE.Vector2(1, 1)), land = uniform(0), actor = uniform(0), built = uniform(0);
  const make = (): THREE.RenderTarget => { const t = new THREE.RenderTarget(1, 1, { type: THREE.UnsignedByteType, depthBuffer: false }); t.texture.name = 'steady'; return t; };
  const old: N = texture(make().texture);
  const node: N = rtt(Fn(() => {
    const st: N = uv().toVar(), read = (t: N, at: N): N => t.sample(at).level(0), c: N = read(input, st).toVar(), out: N = c.rgb.toVar();
    If(max(land, actor).greaterThan(0.001), () => {
      const p: N = (back as N).mul(vec4(st, readDepth(st), 1)).toVar(), at: N = p.xy.div(p.w).toVar();
      const h: N = read(old, at).toVar(), lo: N = c.rgb.toVar(), hi: N = c.rgb.toVar();
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const s: N = read(input, st.add(vec2(x, y).mul(dot1))).rgb.toVar(); lo.assign(min(lo, s)); hi.assign(max(hi, s)); }
      const still: N = smoothstep(BUILT * 0.3, BUILT * 0.7, min(c.a, h.a)).mul(smoothstep(BUILT * 1.3, BUILT * 2, max(c.a, h.a)).oneMinus()).mul(built.greaterThan(0).select(LOOSE, 0)).toVar(), room: N = hi.sub(lo).mul(still).toVar();
      const inside: N = step(max(abs(at.x.sub(0.5)), abs(at.y.sub(0.5))), 0.5);
      const most: N = max(c.a, h.a).toVar();
      out.assign(mix(out, clamp(h.rgb, lo.sub(room), hi.add(room)), (mix as N)((mix as N)(land, built, smoothstep(BUILT * 0.3, BUILT * 0.7, most)), actor, smoothstep(BUILT * 1.3, BUILT * 2, most)).mul(inside).mul(smoothstep(ACTOR, 0.9, most).oneMinus())));
    });
    return vec4(out, c.a);
  })(), null, null, { type: THREE.UnsignedByteType, depthBuffer: false } as N);
  const targets = [node.renderTarget as THREE.RenderTarget, make()], draw = node.updateBefore.bind(node);
  let on = true, k = 0, fresh = 2; const now = new THREE.Matrix4(), was = new THREE.Matrix4(), v = new THREE.Vector4();
  node.updateReference = () => node; // three asks by texture whether a pass was drawn in this frame, and ours changes
  node.updateBefore = (frame: N) => {
    if (!on) { input.updateBefore(frame); node.renderTarget = input.renderTarget; fresh = 2; return; } // the texture read is always the target's
    k = 1 - k; old.value = targets[1 - k].texture; node.renderTarget = targets[k]; draw(frame);
  };
  return {
    node,
    run(b) { on = b; }, away: (c) => afar(sight(c)),
    update(camera, width, height, passed) {
      if (targets[k].width !== width || targets[k].height !== height) fresh = 2;
      dot1.value.set(1 / Math.max(1, width), 1 / Math.max(1, height));
      camera.updateMatrixWorld(); was.copy(now); now.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      if (fresh > 0) { fresh--; was.copy(now); land.value = actor.value = built.value = 0; backInTime(now, was, gl, back.value); return; }
      backInTime(now, was, gl, back.value);
      // how far the land goes in this frame, in pixels, at the middle of the picture and at a side
      let px = 0; const e = camera.projectionMatrix.elements, far = Math.max(2, Math.abs(camera.position.y));
      for (const [x, y] of [[0.5, 0.5], [0.1, 0.8]]) { const d = -e[10] + e[14] / far; v.set(x, y, gl ? d * 0.5 + 0.5 : d, 1).applyMatrix4(back.value); px = Math.max(px, Math.hypot((v.x / v.w - x) * width, (v.y / v.w - y) * height)); }
      const jump = px > height * 0.25, slow = Math.min(1, Math.max(0.35, 1.2 - px / 10)); // a cut, not a move; in a fast pan nobody sees an edge crawl, and less of the old keeps it crisp
      land.value = jump ? 0 : Math.max(land.value * 0.75, KEEP.land * slow * Math.min(1, px / 0.08)); if (land.value < 0.02) land.value = 0;
      const view = sight(camera), away = afar(view);
      built.value = land.value * away * (KEEP.built / KEEP.land);
      const walk = WALK * passed * height * e[5] / 2 / view; // pixels
      actor.value = jump ? 0 : KEEP.actor * slow * away * Math.min(1, Math.max(0, 1.5 - 1.5 * walk / STRIDE));
    },
  };
}
