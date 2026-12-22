import { defineConfig, type Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { execSync } from 'node:child_process';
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

// The loading screen counts the game's code as it downloads: the page is told each file's size (src/boot.ts, window.__code).
const CODE_LIMIT_KB = 945; // 860, then 875 for the opening levels, 920, 935 for the maps with two storeys, and 945 for the war calls (their 17 kB worker comes later and is not counted); room for a few more features, so that one line too many cannot stop the site from deploying
function codeSizes(): Plugin {
  return {
    name: 'code-sizes',
    enforce: 'post',
    generateBundle(_o, bundle) {
      const html = bundle['index.html'];
      if (html?.type !== 'asset') return;
      // the first download must not creep up: this fails the build. Raise it on purpose only (docs/design/loading.md)
      const wire = Object.values(bundle).filter((f) => f.type === 'chunk' || f.fileName.endsWith('.css')).reduce((a, f) => a + gzipSync(f.type === 'chunk' ? f.code : f.source).length, 0);
      if (wire > CODE_LIMIT_KB * 1024 && !process.argv.includes('--minify')) this.error(`code and styles are ${(wire / 1024).toFixed(0)} kB compressed, over the ${CODE_LIMIT_KB} kB limit`);
      const files = Object.values(bundle).filter((f) => f.type === 'chunk' && !f.isEntry).map((f) => [`./${f.fileName}`, Buffer.byteLength((f as { code: string }).code)]);
      html.source = String(html.source).replace('</head>', `  <script>window.__code=${JSON.stringify(files)}</script>\n  </head>`);
    },
  };
}

// the page knows its own build, and version.json tells it whether a newer one is out (src/build.ts)
const commit = (() => { try { return execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim(); } catch { return 'unknown'; } })();
const BUILD = { commit, time: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC' };
const versionFile = (): Plugin => ({ name: 'version-file', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify(BUILD) }); } });

export default defineConfig(({ command }) => ({
  base: './',
  define: command === 'build' ? { __BUILD__: JSON.stringify(BUILD) } : {},
  plugins: [lygiaInclude(), codeSizes(), versionFile()],
  server: { host: true },
  build: {
    target: 'es2022', chunkSizeWarningLimit: 2000,
    // three on its own: returning players keep it in their cache when only the game has changed
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/]three/ }] } } },
  },
}));
