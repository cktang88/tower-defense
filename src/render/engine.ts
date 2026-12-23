// Renderer, scene, camera and post. Every render module receives an `Engine`.
import * as THREE from 'three/webgpu';
import * as rollshade from 'rollshade';

import { flags } from '../flags';
import { health } from './health';
import { breathe } from '../load/loader';
import { solidShadows } from './shadowcut';
import { freeVaos } from './vaos';
import { lessUpdates } from './lessupdates';
import { PostStack, POST_QUALITY, BLOOM_OPTS } from './post/stack';
import type { BiomeId, MapData } from '../sim/map';

/** the library's noise picture, in slices (tools/rollshade-trim.mjs; an untrimmed library, as in development, painted it already) */
export function* paintNoise(): Generator<void, void> { yield* (rollshade as unknown as { paintNoise?: () => Generator<void, void> }).paintNoise?.() ?? []; }

export type Quality = 'low' | 'high' | 'ultra';

export interface Engine {
  renderer: THREE.WebGPURenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  fx: rollshade.FXSystem | null; // rollshade (null in ?fast=1)
  /** readability post stack: AO, ink, road framing, grade, haze (null in ?fast=1 / ?post=0) */
  post: PostStack | null;
  quality: Quality;
  /** ?perf=1 and the browser can time the graphics card */
  gpuTimer: boolean;
  /** world time in seconds, advanced by the game loop (paused when the game is paused) */
  time: { value: number };
  /** tell post about the battlefield (road mask) and the biome (grade); call on world build and act change */
  setWorld(map: MapData, biome: BiomeId): void;
  render(): void;
  resize(): void;
  /** draw at this share of the full resolution (the interface is not affected) */
  setScale(s: number): void;
  /** more parts ?bench=1 can switch off: a name, and a function that switches it off and returns the way back */
  benchSwitches?: [string, () => () => void][];
  /** is there anything to gain from a smaller scale? (it stops at 0.7 pixels per CSS pixel) */
  canShrink(): boolean;
}

/** Most pixels drawn: a 4K screen at full resolution is four times the work of 1080p for a difference nobody sees in play. */
const MAX_PIXELS: Record<Quality, number> = { low: 2.1e6, high: 2.1e6, ultra: 8.4e6 };

/** fewest pixels per CSS pixel */
const MIN_RATIO = 0.7;

export async function createEngine(container: HTMLElement, wanted: string = 'high'): Promise<Engine> {
  // three builds of the picture; the settings menu's finer steps move within them (perf/quality.ts)
  const quality: Quality = flags.fast || health.lowest ? 'low' : flags.quality === 'low' ? 'low' : wanted === 'ultra' ? 'ultra' : 'high';
  // no multisampling: four samples in every target cost more memory traffic than anything else in the frame, and contact
  // shading cannot read a multisampled depth. Edges are smoothed by the last post pass; Ultra also draws up to 2x2 pixels.
  const renderer = new THREE.WebGPURenderer({ antialias: false, forceWebGL: flags.webgl || health.webgl, trackTimestamp: flags.perf, powerPreference: 'high-performance' });
  let scale = 1;
  /** the sharpest picture this build draws: at least one pixel per CSS pixel, unless the window is larger than about 1440p */
  const full = () => {
    const area = innerWidth * innerHeight, cap = quality === 'ultra' ? 2 : quality === 'high' ? 1.5 : 1;
    return Math.min(devicePixelRatio, cap, Math.max(Math.sqrt(MAX_PIXELS[quality] / area), Math.min(1, Math.sqrt(4e6 / area))));
  };
  /** the governor's last rungs go below one pixel per CSS pixel; the browser smooths the enlarged picture */
  const ratio = () => Math.max(Math.min(MIN_RATIO, full()), full() * scale);
  renderer.setPixelRatio(ratio());
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = quality !== 'low' && !flags.noshadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  solidShadows(renderer);
  container.appendChild(renderer.domElement);
  health.attach(renderer);
  await renderer.init();
  freeVaos(renderer); lessUpdates(renderer as unknown as { _nodes?: unknown });
  health.ready(renderer);

  await breathe(); // starting the card, the effects and the picture passes: three waits instead of one
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.5, 900);
  camera.position.set(0, 90, 40);
  camera.lookAt(0, 0, -10);

  let fx: rollshade.FXSystem | null = null;
  if (!flags.fast && !flags.nofx) {
    fx = new rollshade.FXSystem({ scene, camera, renderer, post: { ...BLOOM_OPTS }, feel: true });
  }

  await breathe();
  let post: PostStack | null = null;
  if (quality !== 'low' && new URLSearchParams(location.search).get('post') !== '0') {
    try {
      post = new PostStack(renderer, scene, camera, POST_QUALITY[quality === 'ultra' ? 'ultra' : 'high'], fx);
    } catch (e) {
      console.warn('[post] readability stack disabled:', e);
      post = null;
    }
  }

  if (fx && !post) fx.photosensitive = true; // the library draws the picture then, and with it a flash of the whole screen: kept faint
  if (post) health.usePlainShading = () => { post!.setAO(false); post!.setAO = () => {}; }; // no contact shading, and the settings can't bring it back

  let drawnAt = 0;
  const engine: Engine = {
    renderer, scene, camera, fx, post, quality, gpuTimer: flags.perf && renderer.hasFeature('timestamp-query'),
    time: { value: 0 },
    setWorld(map, biome) { post?.setWorld(map, biome); },
    render() {
      if (post) { post.passed = Math.max(0, engine.time.value - drawnAt); drawnAt = engine.time.value; }
      // everything stands where it will for this frame: worked out here once, not again for the shadows and every pass
      scene.updateMatrixWorld(); scene.matrixWorldAutoUpdate = false;
      try {
        if (post && post.ownsFrame) { post.render(); return; }
        post?.prepare();
        if (fx) fx.render();
        else renderer.render(scene, camera);
      } finally { scene.matrixWorldAutoUpdate = true; }
    },
    canShrink: () => full() > MIN_RATIO * 1.05,
    setScale(s) { scale = s; renderer.setPixelRatio(ratio()); },
    resize() {
      renderer.setPixelRatio(ratio());
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(innerWidth, innerHeight);
    },
  };
  // ---- parts of the picture ?bench=1 can leave out
  const swap = (f: () => void) => (): (() => void) => { const was = engine.render; engine.render = f; return () => { engine.render = was; }; };
  const nothing = new THREE.Scene();
  const hide = (names: RegExp) => (): (() => void) => { const was: [THREE.Object3D, number][] = []; scene.traverse((o) => { if (names.test(o.name)) o.traverse((x) => { was.push([x, x.layers.mask]); x.layers.mask = 0; }); }); return () => { for (const [o, m] of was) o.layers.mask = m; }; };
  engine.benchSwitches = [
    ['everything (empty frame: the floor)', swap(() => renderer.render(nothing, camera))],
    ['the whole scene (post only)', () => { const p = post?.scenePass; if (!p) return () => {}; p.scene = nothing; return () => { p.scene = scene; }; }],
    ['sky', hide(/^sky$/)], ['far mountains', hide(/^terrain-skirt$/)], ['gorge mist and lava', hide(/^(lava|abyss-mist|mist-sheets|gorge-mist|embers)$/)],
    ['fortress', hide(/^fortress$/)], ['bridges', hide(/^bridges$/)], ['grass', hide(/^(grass|tufts)/)],
  ];
  addEventListener('resize', () => engine.resize());
  return engine;
}
