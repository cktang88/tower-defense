// The film curve of the battle paintings for the graphics card (its numbers: environment/hours.ts, film()).
import * as THREE from 'three/webgpu';
import { max } from 'three/tsl';

type N = any;
/** linear light with the exposure in it -> linear picture */
export const painted = (c: N): N => { const x: N = max(c, 0).toVar(); return x.mul(x.mul(2.51).add(0.03)).div(x.mul(x.mul(2.43).add(0.59)).add(0.14)).clamp(0, 1); };
/** the same for a renderer without the last pass (Low), in place of three's own curve. Its exposure is set by the sky (sky.ts) */
export function useFilm(r: THREE.WebGPURenderer): void {
  const lib = (r as N).library;
  if (!lib?.addToneMapping) return;
  if (!lib.getToneMappingFunction(THREE.CustomToneMapping)) lib.addToneMapping((c: N, exposure: N) => painted(c.mul(exposure)), THREE.CustomToneMapping);
  r.toneMapping = THREE.CustomToneMapping;
}
