import { defineConfig, type Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { execSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { trimGltf } from './tools/gltf-trim.mjs';
import { trimRollshade } from './tools/rollshade-trim.mjs';
import { trimThree } from './tools/three-trim.mjs';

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

/** leaves rollshade's unused spells out of the download */
const rollshadeTrim = (): Plugin => ({ name: 'rollshade-trim', apply: 'build', transform: (code, id) => (/rollshade[\\/]index\.js$/.test(id.split('?')[0]) ? { code: trimRollshade(code), map: null } : null) });
/** and three's model loader without the extensions no model of ours uses (tools/gltf-trim.mjs) */
const gltfTrim = (): Plugin => ({ name: 'gltf-trim', apply: 'build', transform: (code, id) => (/loaders[\\/]GLTFLoader\.js$/.test(id.split('?')[0]) ? { code: trimGltf(code), map: null } : null) });
/** and three's renderer without its headset support (tools/three-trim.mjs) */
const threeTrim = (): Plugin => ({ name: 'three-trim', apply: 'build', transform: (code, id) => (/three[\\/]build[\\/]three\.webgpu\.js$/.test(id.split('?')[0]) ? { code: trimThree(code), map: null } : null) });

// The loading screen counts the game's code as it downloads: the page is told each file's size (src/boot.ts, window.__code).
// Over the goal the build only warns (on GitHub as a note on the run): a few kB too many must never hold back a fix. Far over it, something went into the first download by mistake, and the build stops.
const CODE_GOAL_KB = 945, CODE_STOP_KB = 1050;
function codeSizes(): Plugin {
  return {
    name: 'code-sizes',
    enforce: 'post',
    generateBundle(_o, bundle) {
      const html = bundle['index.html'];
      if (html?.type !== 'asset') return;
      // the first download must not creep up (docs/design/loading.md)
      // what the title waits for: the first script, the game it starts (src/boot.ts), and all those two import directly.
      // Parts fetched later with import() (the Field Guide, the speed test) are not in it
      const chunks = Object.values(bundle).filter((f) => f.type === 'chunk'), first = new Set<string>(), css = new Set<string>();
      const take = (name: string) => { const c = chunks.find((f) => f.fileName === name); if (!c || first.has(name)) return; first.add(name); c.imports.forEach(take); (c as { viteMetadata?: { importedCss: Set<string> } }).viteMetadata?.importedCss.forEach((x) => css.add(x)); };
      for (const c of chunks) if (c.isEntry) { take(c.fileName); c.dynamicImports.forEach(take); }
      const wire = Object.values(bundle).filter((f) => first.has(f.fileName) || css.has(f.fileName)).reduce((a, f) => a + gzipSync(f.type === 'chunk' ? f.code : f.source).length, 0);
      const said = `code and styles are ${(wire / 1024).toFixed(0)} kB compressed`;
      console.log(said);
      if (wire > CODE_STOP_KB * 1024 && !process.argv.includes('--minify')) this.error(`${said}, over the ${CODE_STOP_KB} kB stop`);
      if (wire > CODE_GOAL_KB * 1024) console.log(`${process.env.GITHUB_ACTIONS ? '::warning::' : ''}${said}, over the goal of ${CODE_GOAL_KB} kB`);
      const files = Object.values(bundle).filter((f) => f.type === 'chunk' && !f.isEntry && first.has(f.fileName)).map((f) => [`./${f.fileName}`, Buffer.byteLength((f as { code: string }).code)]);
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
  plugins: [lygiaInclude(), rollshadeTrim(), gltfTrim(), threeTrim(), codeSizes(), versionFile()],
  server: { host: true },
  build: {
    target: 'es2022', chunkSizeWarningLimit: 2000,
    // three on its own: returning players keep it in their cache when only the game has changed
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/]three/ }] } } },
  },
}));
