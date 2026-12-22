// The readability post stack (WebGPU + WebGL2 via TSL):
//
//   scene pass (MRT: output, mask{ink, lit}; one sample)
//     -> Ultra only: GTAO (half res, depth-reconstructed normals) -> denoise (half res)
//     -> HDR composite: AO, road framing, background
//        recession / actor boost, distance haze, actor ink edges
//     -> rollshade "look" (shockwaves, zoom, chroma) + bloom + finish (flash, impact frames, vignette)
//     -> ACES (renderOutput) -> display grade (lift / gamma / gain / S-curve) -> FXAA
//
// When rollshade's post is available we keep its feel effects by rebuilding its pipelines around
// our composite (its scene pass is swapped for ours); otherwise we run our own bloom + vignette.
import * as THREE from 'three/webgpu';
import {
  Fn, float, vec2, vec3, vec4, uv, uniform, mix, max, min, abs, smoothstep, clamp, dot, pow, step,
  pass, mrt, output, rtt, renderOutput, getViewPosition, perspectiveDepthToViewZ, texture, fwidth,
} from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { denoise } from 'three/addons/tsl/display/DenoiseNode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import type { FXSystem } from 'rollshade';
import type { BiomeId, MapData } from '../../sim/map';
import { maskNode, patchFragmentNodeMRT } from './ink';
import { buildRoadTexture, ROAD_TEX_SIZE, ROAD_UV } from './road';
import { GRADES, type GradeStyle } from './grade';

type N = any;

export interface PostQuality {
  aoScale: number; // GTAO resolution scale
  aoSamples: number; // 0: no contact shading, and none of its passes
  bloomScale: number; // size of the largest bloom level against the screen
  fxaa: boolean;
}

export const POST_QUALITY: Record<'high' | 'ultra', PostQuality> = {
  high: { aoScale: 0.5, aoSamples: 0, bloomScale: 0.25, fxaa: true },
  ultra: { aoScale: 0.5, aoSamples: 16, bloomScale: 0.5, fxaa: true },
};

const BLOOM_OPTS = { bloom: 'scene' as const, strength: 0.55, radius: 0.35, threshold: 0.85 };
export { BLOOM_OPTS };

const luma = (c: N) => dot(c, vec3(0.2126, 0.7152, 0.0722));

export class PostStack {
  readonly scenePass: N;
  private pipeline: THREE.RenderPipeline | null = null; // own pipeline (no rollshade)
  private aoNode: N = null;
  private aoBlur: N = null; private aoOn = true;
  private u = {
    projInv: null as N, camWorld: null as N, near: uniform(0.5), far: uniform(900), pixel: uniform(new THREE.Vector2(1 / 1280, 1 / 720)),
    inkPx: uniform(1), fog: uniform(new THREE.Color(0x9a9488)),
    roadOn: uniform(0), roadScale: uniform(ROAD_UV.scale(ROAD_TEX_SIZE)), roadOffset: uniform(ROAD_UV.offset(ROAD_TEX_SIZE)),
    // grade
    lift: uniform(new THREE.Color()), gamma: uniform(1), gain: uniform(new THREE.Vector3(1, 1, 1)), contrast: uniform(0.2),
    bgSat: uniform(0.8), bgGain: uniform(0.9), actorSat: uniform(1.1), actorGain: uniform(1.08),
    roadLift: uniform(0.14), roadShoulder: uniform(0.3), roadLine: uniform(0.55), roadLineColor: uniform(new THREE.Color()),
    hazeNear: uniform(85), hazeFar: uniform(320), haze: uniform(0.4), ao: uniform(0.85),
    vignette: uniform(0),
  };
  private roadTex: THREE.DataTexture;
  private map: MapData | null = null;
  /** live tuning hook (window.app.engine.post.debug) */
  debug = { ink: 1, ao: 1, road: 1, grade: 1 };
  private debugU = { ink: uniform(1), ao: uniform(1), road: uniform(1), grade: uniform(1) };

  constructor(private renderer: THREE.WebGPURenderer, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera,
    private q: PostQuality, fx: FXSystem | null) {
    const u = this.u;
    u.projInv = uniform(camera.projectionMatrixInverse);
    u.camWorld = uniform(camera.matrixWorld);

    // ---- scene pass with the actor mask
    patchFragmentNodeMRT();
    const P: N = pass(scene, camera);
    const targets: N = mrt({ output, mask: maskNode() });
    targets.setBlendMode('mask', new THREE.BlendMode(THREE.MaterialBlending));
    targets.setClearColor('mask', 0x000000, 0);
    P.setMRT(targets);
    // 8 bytes a pixel instead of 24: packed 11/11/10-bit floats for the picture where the card can draw to them, bytes for the mask
    // (the internal format only: with an RGB texture three writes three channels, and blending wants the fourth)
    const slim = (t: THREE.Texture): void => { if (renderer.hasFeature('rg11b10ufloat-renderable')) (t as N).internalFormat = 'rg11b10ufloat'; };
    slim(P.renderTarget.texture);
    P.getTexture('mask').type = THREE.UnsignedByteType;
    this.scenePass = P;
    const color: N = P.getTextureNode('output');
    const mask: N = P.getTextureNode('mask');
    const depth: N = P.getTextureNode('depth');

    // ---- GTAO + denoise at reduced resolution
    let aoTex: N = null;
    if (q.aoSamples) {
      const aoN: N = ao(depth, null as N, camera);
      aoN.resolutionScale = q.aoScale;
      aoN.samples.value = q.aoSamples;
      aoN.radius.value = 1.6; // metres: unit-to-tower scale contact; camera sits 40-70 m away
      aoN.thickness.value = 2.0;
      aoN.scale.value = 1.15;
      this.aoNode = aoN;
      const aoDen: N = denoise(aoN.getTextureNode(), depth, null as N, camera);
      aoDen.radius.value = 4;
      // switched off, the last result stays bound and its strength is 0: no shader changes
      const run = aoN.updateBefore.bind(aoN);
      aoN.updateBefore = (f: N) => { if (this.aoOn) run(f); };
      aoTex = rtt(aoDen.r, null, null, { resolutionScale: q.aoScale, depthBuffer: false } as N);
    }
    this.aoBlur = aoTex;
    this.roadTex = new THREE.DataTexture(new Uint16Array(ROAD_TEX_SIZE * ROAD_TEX_SIZE * 2), ROAD_TEX_SIZE, ROAD_TEX_SIZE, THREE.RGFormat, THREE.HalfFloatType);
    this.roadTex.needsUpdate = true;
    const road: N = texture(this.roadTex);
    const D = this.debugU;

    // ---- HDR composite
    const composite: N = Fn(() => {
      const st: N = uv();
      const d: N = depth.sample(st).r.toVar();
      const m: N = mask.sample(st).toVar();
      const actor: N = smoothstep(0.02, 0.25, m.r).toVar();
      const c: N = color.sample(st).rgb.toVar();
      const sky: N = step(0.99999, d);

      // contact shading, left off things that glow by themselves (brighter than lit ground gets) and unlit draws
      if (aoTex) {
        const glow: N = smoothstep(0.9, 1.6, max(c.r, max(c.g, c.b)));
        c.mulAssign(mix(float(1), aoTex.sample(st).r, u.ao.mul(m.g).mul(D.ao).mul(sky.oneMinus()).mul(glow.oneMinus())));
      }

      // world position of the pixel
      const vp: N = getViewPosition(st, d, u.projInv).toVar();
      const wp: N = u.camWorld.mul(vec4(vp, 1)).xyz.toVar();
      const dist: N = vp.z.negate();
      const zP: N = dist;

      // ---- road framing: lift the road, darken its shoulder, crisp kerb line (ground pixels only)
      const ruv: N = wp.xz.mul(u.roadScale).add(u.roadOffset);
      const rt: N = road.sample(ruv).toVar();
      const r: N = rt.r;
      const inside: N = step(abs(wp.x), 100).mul(step(abs(wp.z), 100));
      const onGround: N = smoothstep(1.4, 0.4, wp.y.sub(rt.g)).mul(actor.oneMinus()).mul(inside).mul(sky.oneMinus()).mul(u.roadOn).mul(D.road).toVar();
      const o = 2.6 * ROAD_UV.scale(ROAD_TEX_SIZE); // ~2.6 m shoulder probe
      const wide: N = road.sample(ruv.add(vec2(o, 0))).r.add(road.sample(ruv.sub(vec2(o, 0))).r)
        .add(road.sample(ruv.add(vec2(0, o))).r).add(road.sample(ruv.sub(vec2(0, o))).r).mul(0.25);
      const shoulder: N = smoothstep(0.05, 0.6, wide).mul(smoothstep(0.5, 0.15, r));
      const lineW: N = fwidth(r).mul(1.3).add(0.004);
      const line: N = smoothstep(lineW, float(0), abs(r.sub(0.5)));

      // ---- readability grade: world recedes, actors pop, road stays clear
      const lum: N = luma(c);
      const roadKeep: N = r.mul(onGround);
      const sat: N = mix(mix(u.bgSat, float(1), roadKeep.mul(0.75)), u.actorSat, actor);
      const gain: N = mix(u.bgGain, u.actorGain, actor);
      const graded: N = mix(vec3(lum), c, sat).mul(gain).max(vec3(0));
      c.assign(mix(c, graded, D.grade.mul(sky.oneMinus())));
      c.mulAssign(float(1).add(u.roadLift.mul(roadKeep)));
      c.mulAssign(float(1).sub(u.roadShoulder.mul(shoulder).mul(onGround)));
      c.assign(mix(c, u.roadLineColor, u.roadLine.mul(line).mul(onGround)));

      // ---- aerial perspective: far ground loses saturation and contrast toward the fog colour
      const h: N = smoothstep(u.hazeNear, u.hazeFar, dist).mul(u.haze).mul(float(1).sub(actor.mul(0.75))).mul(sky.oneMinus());
      const lum2: N = luma(c);
      c.assign(mix(c, mix(vec3(lum2), u.fog.mul(lum2.mul(0.6).add(0.4)), 0.65), h));

      // ---- ink: dark silhouette on the outside of actors (and where an actor overlaps a farther one)
      const edge: N = float(0).toVar();
      const offs: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
      for (const [ox, oy] of offs) {
        const so: N = st.add(u.pixel.mul(vec2(ox, oy)).mul(u.inkPx));
        const mN: N = mask.sample(so).r;
        const zN: N = perspectiveDepthToViewZ(depth.sample(so).r, u.near, u.far).negate();
        const nearer: N = step(zN, zP.sub(zP.mul(0.008).add(0.12)));
        edge.assign(max(edge, smoothstep(0.02, 0.25, mN).mul(max(actor.oneMinus(), nearer))));
      }
      const inkCol: N = vec3(0.004, 0.0035, 0.005);
      c.assign(mix(c, inkCol, edge.mul(0.82).mul(D.ink)));
      return vec4(c, 1);
    })();
    const hdr: N = rtt(composite, null, null, { type: THREE.HalfFloatType, depthBuffer: false } as N);
    slim(hdr.value);

    // ---- bloom / feel / tonemap / display grade
    const display = (hdrSum: N): N => {
      const toned: N = renderOutput(vec4(hdrSum, 1), renderer.toneMapping, renderer.outputColorSpace);
      return Fn(() => {
        const t: N = clamp(toned.rgb, 0, 1).toVar();
        // lift / gamma / gain (ASC-CDL-like, display space)
        const lifted: N = t.add(u.lift.mul(t.oneMinus().pow(2)));
        const g: N = pow(lifted.mul(u.gain).max(vec3(0)), vec3(float(1).div(u.gamma)));
        // gentle S-curve around mid grey; black floor stays at ~#0A0A0C
        const s: N = g.mul(g).mul(vec3(3).sub(g.mul(2)));
        const outc: N = mix(g, s, u.contrast).toVar();
        // own vignette (rollshade already vignettes in its finish)
        const p: N = uv().sub(0.5);
        outc.mulAssign(float(1).sub(dot(p, p).mul(u.vignette)));
        const res: N = mix(t, outc, D.grade);
        return vec4(res, 1);
      })();
    };
    const finalize = (n: N): N => (q.fxaa ? fxaa(rtt(n, null, null, { type: THREE.UnsignedByteType, depthBuffer: false } as N)) : n);

    const post: N = fx ? (fx as N).post : null;
    if (post && typeof post.chain === 'function' && typeof post.finish === 'function' && post.pipeline) {
      // Rebuild rollshade's pipelines around our composite. It only reads getTextureNode('output').
      const fake = { getTextureNode: () => hdr };
      const ch: N = post.chain(fake, BLOOM_OPTS);
      ch.bloom.setResolutionScale(q.bloomScale);
      post.pipeline.dispose?.(); post.loopPipeline?.dispose?.();
      post.scenePass.dispose?.(); post.loopScenePass?.dispose?.();
      post.bloom = ch.bloom; post.loopSceneBloom = ch.bloom; // post.loopBloom stays as the holder of its settings; it is never drawn
      post.scenePass = P; post.loopScenePass = P;
      const plain = new THREE.RenderPipeline(renderer);
      plain.outputColorTransform = false;
      plain.outputNode = finalize(display(post.finish(ch.compressed.rgb.add(ch.bloom.rgb)).rgb));
      post.pipeline = plain; post.loopPipeline = plain;
      post.setLoopBloom?.(post.loopBase);
    } else {
      const b: N = bloom(hdr, BLOOM_OPTS.strength, BLOOM_OPTS.radius, BLOOM_OPTS.threshold);
      (b as N).setResolutionScale(q.bloomScale);
      this.u.vignette.value = 0.45;
      const pl = new THREE.RenderPipeline(renderer);
      pl.outputColorTransform = false;
      pl.outputNode = finalize(display(hdr.rgb.add(b.rgb)));
      this.pipeline = pl;
    }
    this.setBiome('barrows');
  }

  /** the map (road mask + heights) and the current biome grade */
  setWorld(map: MapData, biome: BiomeId): void {
    if (map !== this.map) {
      this.map = map;
      buildRoadTexture(map, this.roadTex);
      this.u.roadOn.value = 1;
    }
    this.setBiome(biome);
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
    u.roadLift.value = s.roadLift; u.roadShoulder.value = s.roadShoulder; u.roadLine.value = s.roadLine;
    u.roadLineColor.value.setHex(s.roadLineColor);
    u.hazeNear.value = s.hazeNear; u.hazeFar.value = s.hazeFar; u.haze.value = s.haze; u.ao.value = s.ao;
  }

  /** per-frame uniforms; call right before rendering */
  prepare(): void {
    const u = this.u, cam = this.camera;
    u.near.value = cam.near; u.far.value = cam.far;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    u.pixel.value.set(1 / Math.max(1, size.x), 1 / Math.max(1, size.y));
    u.inkPx.value = Math.min(2.2, Math.max(1, size.y / 820));
    const f = this.scene.fog as THREE.FogExp2 | null;
    if (f && (f as N).color) u.fog.value.copy(f.color);
    const D = this.debugU, d = this.debug;
    D.ink.value = d.ink; D.ao.value = this.aoOn ? d.ao : 0; D.road.value = d.road; D.grade.value = d.grade;
  }

  /** render (only used when rollshade's post is not driving the frame) */
  render(): void {
    this.prepare();
    this.pipeline?.render();
  }

  /** contact shading on or off, without rebuilding anything */
  setAO(on: boolean): void { this.aoOn = on; if (this.aoBlur) this.aoBlur.autoUpdate = on; }

  get ownsFrame(): boolean { return this.pipeline !== null; }

  get ao(): N { return this.aoNode; }
}
