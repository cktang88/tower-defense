// Build time only: three's GLTFLoader carries twenty extensions, and our models use one. A class nobody registers falls out of
// the download. tests/gltf-trim.test.ts looks through every model in public/, so a new model that needs more says so.
export const KEPT = ['KHR_texture_transform', 'KHR_mesh_quantization'];

/** the loader's source without the extensions our files never use; throws if three changes how it is written */
export function trimGltf(src) {
  let n = 0;
  const s = src
    .replace(/\t\tthis\.register\( function \( parser \) \{\s*return new GLTF\w+\( parser(?:, EXTENSIONS\.\w+)? \);\s*\} \);\n/g, () => (n++, ''))
    .replace(/\t+case EXTENSIONS\.(?:KHR_MATERIALS_UNLIT|KHR_DRACO_MESH_COMPRESSION):\n[^\n]*\n\t+break;\n/g, () => (n++, ''));
  if (n < 18 || /this\.register\( function/.test(s)) throw new Error(`gltf-trim: three's GLTFLoader is written differently now (${n} found)`);
  return s;
}
