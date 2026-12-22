// Renderer, scene, camera and post. Every render module receives an `Engine`.
import * as THREE from 'three/webgpu';
import { FXSystem } from 'rollshade';
import { flags } from '../flags';
import { PostStack, POST_QUALITY, BLOOM_OPTS } from './post/stack';
import type { BiomeId, MapData } from '../sim/map';

export type Quality = 'low' | 'high' | 'ultra';

export interface Engine {
  renderer: THREE.WebGPURenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  fx: FXSystem | null; // rollshade (null in ?fast=1)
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
  /** is there anything to gain from a smaller scale? (it stops at one pixel per CSS pixel) */
  canShrink(): boolean;
}

/** Most pixels drawn: a 4K screen at full resolution is four times the work of 1080p for a difference nobody sees in play. */
const MAX_PIXELS: Record<Quality, number> = { low: 2.1e6, high: 3.7e6, ultra: 8.4e6 };

export async function createEngine(container: HTMLElement, wanted: string = 'high'): Promise<Engine> {
  // three builds of the picture; the settings menu's finer steps move within them (perf/quality.ts)
  const quality: Quality = flags.fast ? 'low' : flags.quality === 'low' ? 'low' : wanted === 'ultra' ? 'ultra' : 'high';
  const renderer = new THREE.WebGPURenderer({ antialias: quality !== 'low', forceWebGL: flags.webgl, trackTimestamp: flags.perf, powerPreference: 'high-performance' });
  let scale = 1;
  // never under one pixel per CSS pixel: thin far things shimmer below that
  const ratio = () => Math.max(Math.min(1, devicePixelRatio), Math.min(devicePixelRatio, quality === 'ultra' ? 2 : quality === 'high' ? 1.5 : 1, Math.sqrt(MAX_PIXELS[quality] / (innerWidth * innerHeight))) * scale);
  renderer.setPixelRatio(ratio());
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = quality !== 'low' && !flags.noshadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);
  await renderer.init();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.5, 900);
  camera.position.set(0, 90, 40);
  camera.lookAt(0, 0, -10);

  let fx: FXSystem | null = null;
  if (!flags.fast && !flags.nofx) {
    fx = new FXSystem({ scene, camera, renderer, post: { ...BLOOM_OPTS }, feel: true });
  }

  let post: PostStack | null = null;
  if (quality !== 'low' && new URLSearchParams(location.search).get('post') !== '0') {
    try {
      post = new PostStack(renderer, scene, camera, POST_QUALITY[quality === 'ultra' ? 'ultra' : 'high'], fx);
    } catch (e) {
      console.warn('[post] readability stack disabled:', e);
      post = null;
    }
  }

  const engine: Engine = {
    renderer, scene, camera, fx, post, quality, gpuTimer: flags.perf && renderer.hasFeature('timestamp-query'),
    time: { value: 0 },
    setWorld(map, biome) { post?.setWorld(map, biome); },
    render() {
      if (post && post.ownsFrame) { post.render(); return; }
      post?.prepare();
      if (fx) fx.render();
      else renderer.render(scene, camera);
    },
    canShrink: () => Math.min(devicePixelRatio, quality === 'ultra' ? 2 : 1.5) > 1.05,
    setScale(s) { scale = s; renderer.setPixelRatio(ratio()); },
    resize() {
      renderer.setPixelRatio(ratio());
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(innerWidth, innerHeight);
    },
  };
  addEventListener('resize', () => engine.resize());
  return engine;
}
