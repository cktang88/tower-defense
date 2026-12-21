// Renderer, scene, camera and post. Every render module receives an `Engine`.
import * as THREE from 'three/webgpu';
import { FXSystem } from 'rollshade';
import { flags } from '../flags';

export type Quality = 'low' | 'high' | 'ultra';

export interface Engine {
  renderer: THREE.WebGPURenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  fx: FXSystem | null; // rollshade (null in ?fast=1)
  quality: Quality;
  /** world time in seconds, advanced by the game loop (paused when the game is paused) */
  time: { value: number };
  render(): void;
  resize(): void;
}

export async function createEngine(container: HTMLElement): Promise<Engine> {
  const quality: Quality = flags.fast ? 'low' : (flags.quality as Quality) || 'high';
  const renderer = new THREE.WebGPURenderer({ antialias: quality !== 'low', forceWebGL: flags.webgl, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, quality === 'ultra' ? 2 : quality === 'high' ? 1.5 : 1));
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
    fx = new FXSystem({
      scene, camera, renderer,
      post: { bloom: 'scene', strength: 0.55, radius: 0.35, threshold: 0.62 },
      feel: true,
    });
  }

  const engine: Engine = {
    renderer, scene, camera, fx, quality,
    time: { value: 0 },
    render() {
      if (fx) fx.render();
      else renderer.render(scene, camera);
    },
    resize() {
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(innerWidth, innerHeight);
    },
  };
  addEventListener('resize', () => engine.resize());
  return engine;
}
