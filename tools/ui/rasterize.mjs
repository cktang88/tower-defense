// Rasterise SVG files to PNG with resvg (no browser). Used by tools/ui/bake.py.
//   node tools/ui/rasterize.mjs manifest.json
// manifest: [{ "in": "a.svg", "out": "a.png", "w": 128, "h": 128 }]
// @resvg/resvg-js is not a project dependency: install it anywhere and point RESVG_DIR at that folder
// (e.g. `npm i --prefix /tmp/rv @resvg/resvg-js` then RESVG_DIR=/tmp/rv).
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const base = process.env.RESVG_DIR ? join(process.env.RESVG_DIR, 'package.json') : import.meta.url;
const { Resvg } = createRequire(base)('@resvg/resvg-js');
const jobs = JSON.parse(readFileSync(process.argv[2], 'utf8'));
for (const j of jobs) {
  const r = new Resvg(readFileSync(j.in), { fitTo: { mode: 'width', value: j.w }, background: 'rgba(0,0,0,0)' });
  writeFileSync(j.out, r.render().asPng());
}
