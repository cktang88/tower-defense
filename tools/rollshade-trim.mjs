// rollshade ships 46 moves, its standing loops and its status effects in one file of 500 kB. The game casts seven of the moves
// (CastSpell in src/render/fx/index.ts) in seven elements. vite.config.ts runs this over the library at build time, and what no
// table names any more is then left out of the download: 117 kB compressed become about 60. What runs standing loops and status effects goes with them.
// Nothing changes in what is drawn.
// It throws when the file no longer looks as expected (an update of the library), so nothing is cut by accident.
export const MOVES = ['meteor', 'nova', 'beam', 'tornado', 'storm', 'explosion', 'pillar'];
export const ELEMENTS = ['fire', 'ice', 'thunder', 'light', 'dark', 'poison', 'arcane'];

/** the entries of a top-level `var NAME = {` ... `};` that `keep` allows */
function only(src, name, keep) {
  const from = src.indexOf(`\nvar ${name} = {\n`), end = src.indexOf('\n};', from);
  if (from < 0 || end < 0) throw new Error(`rollshade-trim: no table ${name}`);
  const start = from + `\nvar ${name} = {\n`.length, out = [], seen = new Set(), dropped = [];
  let on = false;
  for (const line of src.slice(start, end).split('\n')) {
    const m = /^\t(\w+)(?:: ?(.*?))?,?(?:\s*\{)?$/.exec(line);
    if (m && !line.startsWith('\t\t')) { on = keep.includes(m[1]); if (on) seen.add(m[1]); else dropped.push(/^[\w$]+$/.test(m[2] ?? '') ? m[2] : m[1]); }
    if (on) out.push(line);
  }
  const lost = keep.filter((k) => !seen.has(k));
  if (lost.length) throw new Error(`rollshade-trim: ${name} has no ${lost.join(', ')}`);
  return { src: src.slice(0, start) + out.join('\n') + src.slice(end), dropped };
}

export function trimRollshade(src) { return noiseInSlices(leaveOut(src)); }

export function leaveOut(src) {
  let r = only(src, 'RECIPES', MOVES); const gone = r.dropped; let s = r.src;
  if (gone.length < 30) throw new Error('rollshade-trim: fewer moves than expected');
  // a move's settings are hung on its function, which would keep the function alive
  for (const f of gone) {
    const from = s.indexOf(`\n${f}.defaults = {\n`); if (from < 0) continue;
    s = s.slice(0, from) + s.slice(s.indexOf('\n};', from) + 3);
  }
  s = only(s, 'RANGES', MOVES).src;
  for (const t of ['ELEMENT_FX', 'WEATHER']) s = only(s, t, ELEMENTS).src;
  for (const t of ['STATUSES', 'FIXTURES', 'MOVES']) s = only(s, t, []).src;
  // with no status and no standing loop left in the tables, asking for one can only fail: what would run them goes too
  const none = (what) => `\t\tthrow new Error('rollshade: ${what} are left out of this build (tools/rollshade-trim.mjs)');`;
  s = method(s, 'loop(name, at, options = {})', none('loops')); s = method(s, 'status(target, name, options = {})', none('status effects'));
  s = method(s, 'async prewarmStatus(', none('status effects'));
  const runs = '\n\tstatuses = new StatusManager(this);\n';
  if (!s.includes(runs)) throw new Error('rollshade-trim: no status manager');
  s = s.replace(runs, '\n\tstatuses = { count: 0, update() {}, clear() {}, of: () => [] };\n');
  return s;
}

/** the one method whose line starts with `head`, given another body */
function method(src, head, body) {
  const from = src.indexOf(`\n\t${head}`), open = src.indexOf('{\n', from), end = src.indexOf('\n\t}\n', from);
  if (from < 0 || end < open || src.indexOf(`\n\t${head}`, end) >= 0) throw new Error(`rollshade-trim: no single method ${head}`);
  return src.slice(0, open + 2) + body + src.slice(end);
}

// The library draws its noise picture while the code starts, in one piece. Here the slope at each corner is worked out once instead of 4 times
// a pixel, and paintNoise() paints it in slices behind the loading screen (src/load/steps.ts). The picture is the same.
export function noiseInSlices(s) {
  const slopes = '\treturn (x, y) => {\n\t\tlet h = Math.imul(x * 374761393';
  if (s.split(slopes).length !== 2) throw new Error('rollshade-trim: no lattice');
  s = s.replace(slopes, `\tconst had = [], at = (x, y) => had[y * 4096 + x] ??= work(x, y);\n\tconst work = ${slopes.slice(8)}`);
  const tail = '\t\treturn [Math.cos(a), Math.sin(a)];\n\t};\n';
  if (s.split(tail).length !== 2) throw new Error('rollshade-trim: no lattice');
  s = s.replace(tail, `${tail}\treturn at;\n`);
  const from = s.indexOf('\nfunction noiseTexture() {'), open = s.indexOf('\tfor (let y = 0;', from), end = s.indexOf('\tconst tex = ', from), rows = 'for (let y = 0; y < SIZE; y++) for';
  if (from < 0 || open < 0 || end < open || !s.includes('\nvar shared$1 = null;')) throw new Error('rollshade-trim: no noise picture');
  s = `${s.slice(0, open)}\tnoisePainter = function* () {\n${s.slice(open, end).replaceAll(rows, 'for (let y = 0; y < SIZE; y++, y % 16 || (yield)) for')}\t};\n${s.slice(end)}`;
  s += '\nvar noisePainter;\nexport function* paintNoise() { if (!noisePainter) return; const p = noisePainter; noisePainter = null; yield* p(); shared$1.needsUpdate = true; }\n';
  return s;
}
