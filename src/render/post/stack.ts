// The readability post stack (WebGPU + WebGL2 via TSL):
//
//   scene pass (MRT: output, mask{ink, lit}; one sample)
//     -> Ultra only: contact shading from the depth picture, at half size (contact.ts)
//     -> bloom (from a quarter of the resolution down)
//     -> one pass: shockwaves and chroma while they last, AO, background recession / actor boost, distance haze, ink
//        edges, bloom, flash, vignette, ACES, display grade (lift / gamma / gain / S-curve) -> 8 bits
//     -> one pass that mixes in the last picture while the camera moves (steady.ts)
//     -> FXAA
//
// rollshade's feel effects keep running: its post object holds their uniforms, and its pipelines are swapped for ours.
import * as THREE from 'three/webgpu';
import {
  Fn, If, texture, float, vec2, vec3, vec4, uv, uniform, mix, max, min, smoothstep, clamp, dot, pow, step, length, normalize, exp, abs, select,
  pass, mrt, output, rtt, renderOutput, perspectiveDepthToViewZ
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import type { FXSystem } from 'rollshade';
import type { BiomeId, MapData } from '../../sim/map';
import { INK, maskBlend, maskNode, patchFragmentNodeMRT } from './ink';
import { contact, type Contact } from './contact';
import { ACTOR, BUILT, steady, type Steady } from './steady';
import { GRADES, type GradeStyle } from './grade';
import { shine, type LampField } from '../lamps';
import { air, type Air } from './air';
import { atHour, hourOf, lookingDown, opened, type Hour } from '../environment/hours';
import { painted } from './film';
import { BIOMES } from '../environment/biomes';
import { sunDirection } from '../environment/sky';

type N = any;

export interface PostQuality {
  aoScale: number; // size of the contact shading's pictures
  aoSamples: number; // 0: no contact shading, and none of its passes
  bloomScale: number; // size of the largest bloom level against the screen
}

export const POST_QUALITY: Record<'high' | 'ultra', PostQuality> = {
  high: { aoScale: 0.25, aoSamples: 16, bloomScale: 0.25 },
  ultra: { aoScale: 0.5, aoSamples: 16, bloomScale: 0.5 },
};

const BLOOM_OPTS = { bloom: 'scene' as const, strength: 0.55, radius: 0.35, threshold: 0.85 };
export { BLOOM_OPTS };
/** at an hour of the paintings: only what shines by itself, and wider */
/** the ceiling for large bright places; small lights, fires and beams keep their heart and their whole halo.
 *  reach: how far about a place is looked for light, in picture heights; from, full: the share of it that must shine; lamp: what a pixel
 *  of a large place counts for in the glow; haze: the most the glow adds there; firm: how firmly it is held; lit: what is dimmer stays; top: how bright it gets (luminance) */
const GLARE = { reach: 0.09, from: 0.3, full: 0.6, lamp: 2.5, haze: 0.6, firm: 0.6, lit: 0.65, top: 0.8 };
/** foes: their skins and the flames over them keep their drawing however many stand in the light. from, to: where their brightness begins to
 *  be held and what it never passes (after the hour's exposure); shines: so bright only a light can be; glow: what a skin gives to the glow; halo: how much of the glow lies over them */
const FOE = { from: 0.4, to: 0.8, shines: 4, glow: 0.1, halo: 0.45 };
/** 1 for an eye, a torch or a flame (deep in colour, or very bright), 0 for a skin however sunlit; v: how bright it is after the exposure */
const shining = (c: N, v: N): N => max(smoothstep(FOE.shines * 0.6, FOE.shines, v), smoothstep(0.8, 1.4, v).mul(smoothstep(0.15, 0.35, min(min(c.r, c.g), c.b).div(max(max(c.r, c.g), c.b).max(1e-4))).oneMinus()));
const HOUR_GLOW = { strength: 0.8, radius: 0.6, threshold: 1.1 };

const luma = (c: N) => dot(c, vec3(0.2126, 0.7152, 0.0722));

export class PostStack {
  readonly scenePass: N;
  private pipeline: THREE.RenderPipeline | null = null; // own pipeline (no rollshade)
  private feel: N = null; // rollshade's post, whose clocks we read
  private near: Contact | null = null; private still!: Steady; private canSteady = true; private aoOn = 1; private big: N; private glareEvery = 1; private seen = 0; private air: Air = air(); private glow: N; private hour: Hour | null = null; private lift: [number, number] | null = null;
  private u = {
    near: uniform(0.5), far: uniform(900), pixel: uniform(new THREE.Vector2(1 / 1280, 1 / 720)),
    inkPx: uniform(1), inkFar: uniform(0), fog: uniform(new THREE.Color(0x9a9488)),
    // grade
    lift: uniform(new THREE.Color()), gamma: uniform(1), gain: uniform(new THREE.Vector3(1, 1, 1)), contrast: uniform(0.2),
    bgSat: uniform(0.8), bgGain: uniform(0.9), actorSat: uniform(1.1), actorGain: uniform(1.08),
    hazeNear: uniform(85), hazeFar: uniform(320), haze: uniform(0.4), ao: uniform(0.85),
    waves: uniform(0), film: uniform(1), expo: uniform(0.6),
  };
  /** live tuning hook (window.app.engine.post.debug) */
  debug = { ink: 1, ao: 1, grade: 1, ceiling: 1 };
  private debugU = { ink: uniform(1), ao: uniform(1), grade: uniform(1), ceiling: uniform(1) };

  constructor(private renderer: THREE.WebGPURenderer, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera,
    private q: PostQuality, fx: FXSystem | null) {
    const u = this.u;

    // ---- scene pass with the actor mask
    patchFragmentNodeMRT();
    const P: N = pass(scene, camera);
    const targets: N = mrt({ output, mask: maskNode() });
    targets.setBlendMode('mask', maskBlend());
    targets.setClearColor('mask', 0x000000, 0);
    P.setMRT(targets);
    // 8 bytes a pixel instead of 24: packed 11/11/10-bit floats for the picture where the card can draw to them, bytes for the mask
    // (the internal format only: with an RGB texture three writes three channels, and blending wants the fourth)
    const slim = (t: THREE.Texture): void => { if (renderer.hasFeature('rg11b10ufloat-renderable')) (t as N).internalFormat = 'rg11b10ufloat'; };
    slim(P.renderTarget.texture);
    const mk: N = P.getTexture('mask'); mk.type = THREE.UnsignedByteType; mk.internalFormat = null; // it starts as a copy of the picture's
    this.scenePass = P;
    const color: N = P.getTextureNode('output');
    const mask: N = P.getTextureNode('mask');
    const depth: N = P.getTextureNode('depth');

    const D = this.debugU;

    // ---- one full-screen pass from the scene to the finished picture, and one more to smooth its edges.
    // rollshade's own post keeps the clocks of its shockwaves, flashes and so on; only its passes are replaced.
    const feel: N = (fx as N)?.post, X: N = feel?.waveU ? feel : {
      waveU: null, zoomAmount: uniform(0), zoomCenter: uniform(new THREE.Vector2(0.5, 0.5)), chroma: uniform(0), frameMode: uniform(0),
      flashAmount: uniform(0), flashColor: uniform(new THREE.Color(1, 1, 1)), vignette: uniform(0.45),
    };
    // Many lights on one place add up past what a pixel can hold: it becomes infinite, then no number at all as soon as something
    // multiplies it by 0, and the glow's blur carries that over the screen: a black flash for one frame. So whoever reads the scene reads it held.
    // (what is no number comes out of min and max as the other one: dark for the glow, so it spreads nothing, and white in the picture, for it was too much light)
    const held = (c: N): N => min(max(c, vec3(0)), vec3(1000)), white = (c: N): N => max(min(c, vec3(1000)), vec3(0));
    // 0..1, how much a large bright place this is: counted at 24 spots about, so a lamp, however bright, is none
    const big: N = this.big = rtt(Fn(() => {
      const n: N = float(0).toVar(), wide = u.pixel.x.div(u.pixel.y);
      for (let k = 0; k < 24; k++) { const a = k * 2.4, d = GLARE.reach * Math.sqrt((k + 0.5) / 24), c: N = color.sample(uv().add(vec2(wide.mul(Math.cos(a) * d), Math.sin(a) * d))).level(0).rgb.max(0).min(1000); n.addAssign(smoothstep(1.2, 2, max(max(c.r, c.g), c.b))); }
      return vec4(smoothstep(GLARE.from, GLARE.full, n.div(24)).mul(this.debugU.ceiling), 0, 0, 1);
    })(), 128, 72, { depthBuffer: false } as N);
    const glow: N = this.glow = bloom(color, BLOOM_OPTS.strength, BLOOM_OPTS.radius, BLOOM_OPTS.threshold);
    glow.setResolutionScale(q.bloomScale);
    // the glow's first picture is a quarter of the size: all sixteen pixels under each of its own are read. three reads the middle
    // four, so the halo of a small lamp flared and went out as the camera crept
    glow.highPassFn = ({ input, threshold, smoothWidth }: N): N => Fn(() => {
      const large: N = big.sample(uv()).level(0).r.toVar(), sum: N = vec3(0).toVar(), step4 = 0.25 / q.bloomScale;
      for (const [ox, oy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const c: N = held(input.sample(uv().add(u.pixel.mul(vec2(ox * step4, oy * step4)))).level(0).rgb).toVar();
        c.mulAssign(mix(float(1), min(float(GLARE.lamp).div(max(max(c.r, c.g), max(c.b, 1e-4))), 1), large)); // a large heart of 50 laid a veil over the whole screen
        const foe: N = smoothstep(0.93, 0.98, mask.sample(uv().add(u.pixel.mul(vec2(ox * step4, oy * step4)))).level(0).r); // sunlit skins of a whole crowd laid a pale veil over it
        c.mulAssign(mix(float(1), mix(float(FOE.glow), 1, shining(c, max(max(c.r, c.g), c.b).mul(u.expo))), foe));
        sum.addAssign(c.mul(smoothstep(threshold, threshold.add(smoothWidth), dot(c, vec3(0.2126, 0.7152, 0.0722)))));
      }
      return vec4(sum.mul(0.25), 1);
    })();
    const broad: N = texture(glow._renderTargetsVertical[3].texture);
    const read = (t: N, at: N): N => t.sample(at).level(0); // allowed inside branches, and there are no smaller levels anyway
    // (three writes a depth read with a level wrongly for WebGL2, where a plain one is allowed)
    const gl = !!(renderer.backend as N).isWebGLBackend, readDepth = (at: N): N => (gl ? depth.sample(at) : read(depth, at)).r;
    const near = this.near = q.aoSamples ? contact(readDepth, q.aoScale) : null; // contact shading
    const curve = renderer.toneMapping, space = renderer.outputColorSpace; // read now: both are switched off while the passes are built
    const picture: N = Fn(() => {
      const st: N = uv().toVar();
      // every branch here is on a uniform: what is not happening is not worked out
      if (X.waveU) If(u.waves.greaterThan(0), () => { // shockwaves bend the picture
        const off: N = vec2(0).toVar();
        for (let i = 0; i < X.waveData.length; i++) {
          const w: N = X.waveU.element(i), dv: N = st.sub(w.xy).mul(vec2(X.aspect, 1)), x: N = length(dv).sub(w.z).div(max(w.z.mul(0.35), 0.01));
          off.addAssign(normalize(dv.add(1e-5)).mul(exp(x.mul(x).negate())).mul(w.w).div(vec2(X.aspect, 1)));
        }
        st.subAssign(off);
      });
      const c: N = white(read(color, st).rgb).toVar(), d: N = readDepth(st).toVar(), m: N = read(mask, st).toVar();
      // X.zoomAmount (the library's blur towards a blow) is left out on purpose: it made the whole battle soft on every heavy hit
      If(X.chroma.greaterThan(0.003), () => { // 0.002 is its resting value
        const ca: N = st.sub(0.5).mul(min(X.chroma, 0.003)); // at most about 2 pixels, at the very side
        c.assign(white(vec3(read(color, st.add(ca)).r, c.g, read(color, st.sub(ca)).b)));
      });
      const actor: N = smoothstep(0.02, 0.25, m.r).toVar(), land: N = step(d, 0.99999).toVar();

      // contact shading, left off things that glow by themselves (brighter than lit ground gets) and unlit draws
      if (near) If(D.ao.greaterThan(0), () => {
        const bright: N = smoothstep(0.9, 1.6, max(c.r, max(c.g, c.b)));
        c.mulAssign(mix(float(1), near.at(st, perspectiveDepthToViewZ(d, u.near, u.far).negate()), u.ao.mul(m.g).mul(D.ao).mul(land).mul(bright.oneMinus())));
      });

      // ---- readability grade: world recedes, actors pop
      c.assign(mix(c, mix(vec3(luma(c)), c, mix(u.bgSat, u.actorSat, actor)).mul(mix(u.bgGain, u.actorGain, actor)).max(vec3(0)), D.grade.mul(land)));

      // ---- aerial perspective: far ground loses saturation and contrast toward the fog colour
      const dist: N = perspectiveDepthToViewZ(d, u.near, u.far).negate().toVar();
      const h: N = smoothstep(u.hazeNear, u.hazeFar, dist).mul(u.haze).mul(float(1).sub(actor.mul(0.75))).mul(land), l2: N = luma(c);
      c.assign(mix(c, mix(vec3(l2), u.fog.mul(l2.mul(0.6).add(0.4)), 0.65), h.mul(this.air.on.oneMinus())));
      If(this.air.on.greaterThan(0), () => { /* fire and shots leave no depth: the mist of what lies behind them would wash them out */ c.assign(this.air.over(c, st, d, max(actor.mul(0.45), m.b))); });

      // ---- ink: dark silhouette on the outside of actors (and where an actor overlaps a farther one)
      const who: N = m.r.toVar(); // whose pixel, its outline counted in
      const taps: { at: N; m: N }[] = [[1, 0.4], [-0.4, 1], [-1, -0.4], [0.4, -1]].map(([ox, oy]) => {
        const at: N = st.add(u.pixel.mul(vec2(ox, oy)).mul(u.inkPx)).toVar();
        const ink: N = read(mask, at).r.toVar(); who.assign(max(who, ink));
        return { at, m: smoothstep(0.02, 0.25, ink).toVar() };
      });
      If(taps[0].m.add(taps[1].m).add(taps[2].m).add(taps[3].m).greaterThan(0.01), () => {
        const edge: N = float(0).toVar(), sum: N = float(0).toVar(), far: N = dist.sub(dist.mul(0.008).add(0.12)).toVar();
        for (const t of taps) { const e: N = t.m.mul(max(actor.oneMinus(), step(perspectiveDepthToViewZ(readDepth(t.at), u.near, u.far).negate(), far))).toVar(); edge.assign(max(edge, e)); sum.addAssign(e); }
        // from afar a line of full strength flips whole pixels on and off as the camera creeps: there it is as dark as the share of it that falls in the pixel
        edge.assign(mix(edge, min(sum.mul(0.42), 1), u.inkFar));
        c.assign(mix(c, vec3(0.004, 0.0035, 0.005), edge.mul(0.82).mul(D.ink)));
      });

      // ---- glow, very bright things held back so they keep their colour, flashes, darker corners
      const top: N = max(max(c.r, c.g), c.b), over: N = max(top.sub(1.6), 0);
      c.mulAssign(select(top.greaterThan(1.6), float(1.6).add(over.div(over.div(1.6).add(1))).div(max(top, 1e-4)), float(1)));
      const foe: N = smoothstep(0.93, 0.98, m.r).toVar(), large: N = read(big, st).r.toVar(), halo: N = glow.rgb.mul(mix(float(1), float(FOE.halo), foe)).toVar();
      { const v: N = max(max(c.r, c.g), c.b).mul(u.expo).toVar(), w: N = max(v.sub(FOE.from), 0), held: N = min(v, FOE.from).add(w.div(w.div(FOE.to - FOE.from).add(1)));
        c.mulAssign(mix(float(1), held.div(v.max(1e-4)), foe.mul(shining(c, v).oneMinus()))); }
      c.addAssign(halo.div(max(halo.r, max(halo.g, halo.b)).div(GLARE.haze).mul(large).add(1))); // the library's flash of the whole screen (X.flashAmount) is left out on purpose
      // one ceiling for all light together: a large bright place is held back and takes the colour of the light round it.
      // `wide` is the light some metres about, from the glow's own small pictures
      const wide: N = read(broad, st).rgb.toVar(), much: N = max(wide.r, max(wide.g, wide.b)).toVar(), high: N = max(c.r, max(c.g, c.b)).toVar();
      const hold: N = large.mul(GLARE.firm).mul(smoothstep(GLARE.lit, GLARE.lit * 2, high.mul(u.expo))).toVar();
      const hue: N = mix(c.div(high.max(1e-4)), wide.div(much.max(1e-4)), 0.6), two: N = hue.mul(hue), heat: N = top.mul(u.expo).toVar(); heat.divAssign(heat.add(3)); // its heart stays paler and brighter than its skin
      const deep: N = mix(two.mul(hue), two, heat).mul(high).toVar(); // squared and cubed: deeper in its colour
      c.assign(mix(c, deep.mul(min(heat.mul(GLARE.top).div(luma(deep).mul(u.expo).max(1e-4)), 1)), hold));
      If(X.frameMode.greaterThan(0), () => { // two frames of negative on the heaviest blow
        const neg: N = vec3(1).sub(clamp(c, 0, 1)).mul(1.4), mono: N = vec3(smoothstep(0.25, 0.4, dot(c, vec3(0.299, 0.587, 0.114)))).mul(2.2);
        c.assign(mix(neg, mono, step(1.5, float(X.frameMode))));
      });
      const p: N = st.sub(0.5);
      c.mulAssign(float(1).sub(dot(p, p).mul(X.vignette)));

      // ---- tone curve, then lift / gamma / gain (ASC-CDL-like, display space)
      const t: N = clamp(renderOutput(vec4(c, 1), curve, space).rgb, 0, 1).toVar();
      // at an hour of the paintings: their film curve, colour by colour, so that amber stays amber where three's turns it pale
      If(this.air.on.greaterThan(0), () => {
        const y: N = painted(c.mul(u.film)).toVar();
        t.assign(select(y.lessThan(0.0031308), y.mul(12.92), pow(y.max(1e-6), vec3(1 / 2.4)).mul(1.055).sub(0.055)));
      });
      const g: N = pow(t.add(u.lift.mul(t.oneMinus().pow(2))).mul(u.gain).max(vec3(0)), vec3(float(1).div(u.gamma))).toVar();
      // gentle S-curve around mid grey; black floor stays at ~#0A0A0C
      return vec4((mix as N)(t, (mix as N)(g, g.mul(g).mul(vec3(3).sub(g.mul(2))), u.contrast), D.grade), max(select(abs(who.sub(INK.structure)).lessThan(0.05), float(BUILT), actor.mul(ACTOR)), m.b));
    })();
    const pl = new THREE.RenderPipeline(renderer);
    pl.outputColorTransform = false;
    // without a blend of its own for the mask, shots and smoke can't say where they are and would smear: then no steady pass
    const B = renderer.backend as N; this.canSteady = gl ? !!B.drawBuffersIndexedExt : !B.compatibilityMode;
    this.still = steady(rtt(picture, null, null, { type: THREE.UnsignedByteType, depthBuffer: false } as N), readDepth, gl);
    pl.outputNode = vec4((fxaa(this.still.node) as N).rgb, 1);
    if (!this.canSteady) this.still.run(false);
    if (feel?.pipeline) {
      feel.pipeline.dispose?.(); feel.loopPipeline?.dispose?.();
      feel.scenePass.dispose?.(); feel.loopScenePass?.dispose?.();
      feel.bloom = glow; feel.loopSceneBloom = glow; // feel.loopBloom stays as the holder of its settings; it is never drawn
      feel.scenePass = P; feel.loopScenePass = P;
      feel.pipeline = pl; feel.loopPipeline = pl;
      feel.setLoopBloom?.(feel.loopBase);
      this.feel = feel;
    } else this.pipeline = pl;
    this.setBiome('barrows');
  }

  setWorld(map: MapData, biome: BiomeId): void {
    this.setBiome(biome);
    const h = hourOf(biome, map.layout), S = atHour(BIOMES[biome], h); this.air.set(h, sunDirection(S)); this.air.lit((this.scene.getObjectByName('lamp-field') as LampField | undefined) ?? null); this.hour = h;
    const g = this.glow, o = h ? HOUR_GLOW : BLOOM_OPTS; g.strength.value = o.strength; g.radius.value = o.radius; g.threshold.value = o.threshold;
    if (h) { const u = this.u; u.lift.value.setRGB(0.004, 0.008, 0.012, THREE.LinearSRGBColorSpace); u.gain.value.set(1.02, 1, 0.96); u.gamma.value = 1; u.contrast.value = 0.05; u.bgSat.value = 1.06; u.bgGain.value = 1; u.actorSat.value = 1.08; this.lift = [1.12, biome === 'barrows' ? 1.5 : 1.75]; } else this.lift = null;
  }

  setBiome(biome: BiomeId): void {
    const s: GradeStyle = GRADES[biome] ?? GRADES.barrows;
    const u = this.u;
    // lift is applied in display space: use the sRGB components of the shadow tint, normalised
    const sh = new THREE.Color().setHex(s.shadow, THREE.SRGBColorSpace);
    const srgb = { r: 0, g: 0, b: 0 }; sh.getRGB(srgb, THREE.SRGBColorSpace);
    const mx = Math.max(srgb.r, srgb.g, srgb.b, 1e-3);
    u.lift.value.setRGB((srgb.r / mx) * s.lift, (srgb.g / mx) * s.lift, (srgb.b / mx) * s.lift, THREE.LinearSRGBColorSpace);
    u.gamma.value = s.gamma; u.gain.value.set(...s.gain); u.contrast.value = s.contrast;
    u.bgSat.value = s.bgSat; u.bgGain.value = s.bgGain; u.actorSat.value = s.actorSat; u.actorGain.value = s.actorGain;
    u.hazeNear.value = s.hazeNear; u.hazeFar.value = s.hazeFar; u.haze.value = s.haze; u.ao.value = s.ao;
  }

  /** what a foe's light is multiplied with before the film curve; 0 in the plain light, without an hour */
  get foeExposure(): number { return this.lift ? this.u.film.value * this.u.actorGain.value : 0; }

  /** per-frame uniforms; call right before rendering */
  prepare(): void {
    if (this.big) { this.big.autoUpdate = this.glareEvery <= 1; if (++this.seen % this.glareEvery === 0) this.big.textureNeedsUpdate = true; }
    const u = this.u, cam = this.camera;
    u.near.value = cam.near; u.far.value = cam.far;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    u.pixel.value.set(1 / Math.max(1, size.x), 1 / Math.max(1, size.y));
    this.near?.update(cam, size.x, size.y); this.still.update(cam, size.x, size.y, this.passed); this.air.update(cam);
    const from = lookingDown(cam.matrixWorld.elements[9]); shine.value = this.hour ? 1.5 + 1.3 * (1 - from) : 1;
    if (this.hour) u.film.value = opened(this.hour, from); u.expo.value = this.hour ? u.film.value : 0.6; // three's curve has that in it
    if (this.lift) u.actorGain.value = this.lift[0] + (this.lift[1] - this.lift[0]) * from; // level, foes stand half in shade as they would; from above they must be read
    u.inkFar.value = this.still.away(cam);
    u.inkPx.value = Math.min(2.2, Math.max(1, size.y / 820));
    u.waves.value = this.feel?.waveData.some((v: THREE.Vector4) => v.w !== 0) ? 1 : 0;
    const f = this.scene.fog as THREE.FogExp2 | null;
    if (f && (f as N).color) u.fog.value.copy(f.color);
    const D = this.debugU, d = this.debug;
    D.ink.value = d.ink; D.ao.value = d.ao * this.aoOn; D.grade.value = d.grade; D.ceiling.value = d.ceiling;
  }

  /** render (only used when rollshade's post is not driving the frame) */
  render(): void {
    this.prepare();
    this.pipeline?.render();
  }

  /** contact shading on or off, without rebuilding anything */
  setAO(on: boolean | number): void { this.aoOn = +on; this.near?.run(this.aoOn > 0); }
  /** look for large bright places only every so many frames */
  setGlare(every: number): void { this.glareEvery = every; }

  /** the mix with the last picture that keeps edges from crawling (steady.ts), on or off without rebuilding anything */
  setSteady(on: boolean): void { this.still.run(on && this.canSteady); }
  /** game seconds since the last picture */
  passed = 0;

  get ownsFrame(): boolean { return this.pipeline !== null; }
}
