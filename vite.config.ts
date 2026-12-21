import { defineConfig, type Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

// Inline lygia's `#include "…"` directives so GLSL chunks can be imported as strings:
//   import snoise from 'lygia/generative/snoise.glsl';
function lygiaInclude(): Plugin {
  const expand = (file: string, seen: Set<string>): string => {
    if (seen.has(file)) return '';
    seen.add(file);
    const src = readFileSync(file, 'utf8');
    return src.replace(/^\s*#include\s+"([^"]+)"/gm, (_m, rel) => expand(resolve(dirname(file), rel), seen));
  };
  return {
    name: 'lygia-include',
    enforce: 'pre',
    load(id) {
      if (!id.endsWith('.glsl')) return null;
      return `export default ${JSON.stringify(expand(id, new Set()))};`;
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [lygiaInclude()],
  server: { host: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
});
