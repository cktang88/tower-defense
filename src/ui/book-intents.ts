// What a beginner means, for the Field Guide's search: their own words for things ("gun", "the big guy", "wont"), and pairs of
// ideas that together say what they want ("red" + "ball" is the Heart). Slips are forgiven here as well as in the pages' words.
import { slips, split, stem } from './book-words';

export interface Lore { idea: Record<string, string>; words: Record<string, string>; means: [rule: string, page: string, much: number][]; asked: Record<string, string[]> }
/** public/assets/guide/search.json, fetched when the guide first opens (book.ts): until then the search knows only the pages' own words */
export let lore: Lore = { idea: {}, words: {}, means: [], asked: {} };
let FORM = new Map<string, string[]>(), LONG: string[] = [];
export function teach(l: Lore) {
  lore = l; FORM = new Map();
  for (const [idea, xs] of Object.entries(l.idea)) for (const w of xs.split(' ')) FORM.set(w, [...(FORM.get(w) ?? []), idea]);
  LONG = [...FORM.keys()].filter((w) => w.length > 3);
}
/** the ideas in a question */
export function ideas(query: string, knownWord: (stemmed: string) => boolean): Set<string> {
  const out = new Set<string>();
  for (const w of split(query)) {
    let hit = FORM.get(w);
    if (!hit && w.length > 3 && !knownWord(stem(w))) { let best = 2; for (const v of LONG) { const d = slips(w, v, 1); if (d < best && (v[0] === w[0] || d === 1 && w.length > 4)) { best = d; hit = FORM.get(v); } } }
    for (const i of hit ?? []) out.add(i);
  }
  return out;
}
/** how much each page is meant by the question */
export function meant(query: string, knownWord: (stemmed: string) => boolean): Map<string, number> {
  const has = ideas(query, knownWord), out = new Map<string, number>();
  for (const [rule, page, much] of lore.means) {
    const [all, none = ''] = rule.split(' - ');
    if (all.split(' ').every((i) => has.has(i)) && !none.split(' ').some((i) => has.has(i))) out.set(page, (out.get(page) ?? 0) + much);
  }
  return out;
}
