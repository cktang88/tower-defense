// Readable text, checked from the stylesheets alone: the palette's pairs, the smallest letters, and every rule that sets
// both its letters and what they lie on. Text over pictures needs pixels: tools/ui/contrast.cjs. Rules: docs/design/ui.md
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
const DIR = new URL('../src/ui/', import.meta.url), files = readdirSync(DIR).filter((f) => f.endsWith('.css'));
const css = Object.fromEntries(files.map((f) => [f, readFileSync(new URL(f, DIR), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')]));
const root = css['style.css'].match(/:root \{([\s\S]*?)\n\}/)![1], V: Record<string, string> = Object.fromEntries([...root.matchAll(/--([\w-]+): (#[0-9a-f]{3,8});/g)].map((m) => [m[1], m[2]]));
const rgb = (h: string) => { h = h.slice(1); if (h.length < 6) h = [...h].map((c) => c + c).join(''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
const lum = (h: string) => rgb(h).map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const solid = (v?: string) => { const m = v?.trim().match(/^(#[0-9a-f]{3}|#[0-9a-f]{6}|var\(--([\w-]+)\))( !important)?$/); return m ? (m[2] ? V[m[2]] : m[1]) : undefined; };
const rules = files.flatMap((f) => [...css[f].matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ f, sel: m[1].trim(), body: Object.fromEntries(m[2].split(';').map((d) => { const i = d.indexOf(':'); return [d.slice(0, i).trim(), d.slice(i + 1).trim()]; })) as Record<string, string> })));
const size = (b: Record<string, string>) => Number((b['font-size'] ?? b.font ?? '').match(/(\d+(?:\.\d+)?)px/)?.[1] ?? 0);

test('every word colour of the palette reads on every dark surface, and ink on paper', () => {
  for (const w of ['txt', 'txt2', 'gold-hi', 'fel', 'bad', 'warn', 'goldel', 'rune', 'dis', 'r0', 'r1', 'r2', 'r3']) for (const s of ['ink', 'slab', 'panel']) assert.ok(contrast(V[w], V[s]) >= 4.5, `--${w} on --${s}: ${contrast(V[w], V[s]).toFixed(1)}`);
  for (const w of ['inkbrown', 'ink2']) assert.ok(contrast(V[w], V.paper) >= 4.5, w);
  assert.ok(contrast(V.edge, V.panel) >= 3, 'the edge of a control');
});
test('no letters under 13 px', () => {
  assert.deepEqual(rules.filter((r) => size(r.body) > 0 && size(r.body) < 13).map((r) => `${r.f} ${r.sel}: ${size(r.body)}px`), []);
});
test('a rule that sets letters and what they lie on makes them readable', () => {
  let n = 0;
  const bad = rules.flatMap((r) => { const c = solid(r.body.color), b = solid(r.body['background-color'] ?? r.body.background); if (!c || !b) return []; n++; const k = contrast(c, b); return k < (size(r.body) >= 24 ? 3 : 4.5) ? [`${r.f} ${r.sel}: ${k.toFixed(1)}`] : []; });
  assert.ok(n > 15, `only ${n} rules looked at`); assert.deepEqual(bad, []);
});
