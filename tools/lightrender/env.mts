// Headless WebGPU for three.js in plain Node: Dawn (npm `webgpu`) + SwiftShader Vulkan from the
// pre-installed Playwright Chromium. No browser, ~0.5 s and ~200 MB per frame. See CLAUDE.md.
import { create, globals } from 'webgpu';
import fs from 'node:fs';

const ICD_CANDIDATES = [
  process.env.VK_ICD_FILENAMES,
  '/opt/pw-browsers/chromium-1243/chrome-linux64/vk_swiftshader_icd.json',
  '/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/vk_swiftshader_icd.json',
];
/** Must run before `webgpu` creates its instance: point Vulkan at SwiftShader when no GPU driver exists. */
export function pickIcd() {
  if (process.env.VK_ICD_FILENAMES && fs.existsSync(process.env.VK_ICD_FILENAMES)) return;
  for (const p of ICD_CANDIDATES) if (p && fs.existsSync(p)) { process.env.VK_ICD_FILENAMES = p; return; }
  const found = fs.existsSync('/opt/pw-browsers') ? fs.readdirSync('/opt/pw-browsers', { recursive: true }).map(String).find((f) => f.endsWith('vk_swiftshader_icd.json')) : undefined;
  if (found) process.env.VK_ICD_FILENAMES = `/opt/pw-browsers/${found}`;
}

export function fakeCanvas(w = 1, h = 1) {
  return { width: w, height: h, style: {}, addEventListener() {}, removeEventListener() {}, getContext: () => null, getRootNode() { return this; } } as unknown as HTMLCanvasElement;
}

let ready = false;
/** Install the browser-ish globals three/webgpu needs. Call once before importing three. */
export function installGlobals() {
  if (ready) return; ready = true;
  pickIcd();
  Object.assign(globalThis, globals);
  const gpu = create([]);
  const g = globalThis as any;
  Object.defineProperty(g, 'navigator', { value: { gpu, userAgent: 'node', hardwareConcurrency: 4 }, configurable: true });
  g.self = g; g.window = g;
  g.requestAnimationFrame = (f: (t: number) => void) => setTimeout(() => f(performance.now()), 16);
  g.cancelAnimationFrame = clearTimeout;
  g.document = { createElementNS: () => fakeCanvas(), createElement: () => fakeCanvas(), body: { appendChild() {} } };
  g.innerWidth = 1280; g.innerHeight = 720; g.devicePixelRatio = 1;
  g.addEventListener = () => {}; g.removeEventListener = () => {};
}
