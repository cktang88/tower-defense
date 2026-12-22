// rollshade ships 46 moves, its standing loops and its status effects in one file of 500 kB. The game casts seven of the moves
// (CastSpell in src/render/fx/index.ts) in seven elements. vite.config.ts runs this over the library at build time, and what no
// table names any more is then left out of the download: 117 kB compressed become about 60. Nothing changes in what is drawn.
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

export function trimRollshade(src) {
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
  return s;
}
