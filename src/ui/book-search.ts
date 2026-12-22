// Search in the Field Guide: names, the words a player would use, and whole questions, with slips of the finger forgiven.
// The index is made from the pages themselves (name, `ask`, glossary words, text), so nothing is listed twice.
import { TERM } from './glossary';
import { pages, type Page } from './book-pages';
import { alike } from './book-asked';
import { lore, meant } from './book-intents';
import { norm, slips, split, stem } from './book-words';
export { slips, stem };

/** words that say nothing about what is meant */
const EMPTY = new Set('a an the of to in on for my i me it its is are was be do does did how what when where why which who can cant could should would will if then this that there with and or so get got have has had just any some them they their you your we us at by from up out into not no going go about tell explain mean means work works thing things stuff game now im ive theres whats wheres hes shes its really very just please always keep keeps kept still even like want wants wanna need thats lot many much make makes them him her button number'.split(' '));
/** a short question as a set of words: only the smallest ones are dropped, so that 'no damage' is not 'damage' */
const SMALL = new Set('a an the i my me do does did is are was how what why where when which can to of it its this that'.split(' '));
const short = (x: string) => [...new Set(split(x).filter((w) => !SMALL.has(w)).map(stem))].sort().join(' ');
interface Entry { first: Set<string>; p: Page; name: string; nameW: string[]; ask: Set<string>; text: Set<string> }
let taught: unknown = null, index: Entry[] | null = null; let count = new Map<string, number>(), vocab: string[] = [];
const words = (x: string) => split(x).map(stem);
function make(): Entry[] {
  const out = pages().map((p) => { const T = TERM[p.id]; return { p, first: new Set(p.first.split('|').filter(Boolean).map(short)), name: split(p.name).join(' '), nameW: words(p.name), ask: new Set(words(`${p.ask} ${lore.words[p.id] ?? ''} ${T?.words.replace(/\|/g, ' ') ?? ''}`)), text: new Set(words(`${p.kind} ${p.says} ${p.facts.map((f) => f.slice(1).join(' ')).join(' ')} ${p.more.join(' ')} ${p.sect}`)) }; });
  count = new Map();
  for (const e of out) for (const w of new Set([...e.nameW, ...e.ask, ...e.text])) count.set(w, (count.get(w) ?? 0) + 1);
  vocab = [...count.keys()];
  return out;
}
export interface Hit { p: Page; score: number }
/** when they fit as well, rules and tables come before single cards */
const weight = (p: Page) => (/^(relic|ks|evo|pact|keep|oath|event|asc|tale|page|spec|master|affix)/.test(p.id) && p.id.includes(':') ? 0.62 : /^part:|^trait:/.test(p.id) ? 0.8 : 1);
export function search(query: string, known: (p: Page) => boolean = () => true, most = 24, skip = ''): Hit[] {
  if (!index || taught !== lore) { taught = lore; count = new Map(); index = make(); }
  const raw = split(query), phrase = raw.join(' ');
  if (!phrase) return [];
  let ws = raw.filter((w) => !EMPTY.has(w)); if (!ws.length) ws = raw;
  const last = /[\s?!.]$/.test(query) ? '' : raw[raw.length - 1];
  // each word: the words of the book it may stand for, and how sure that is
  const asks = [...new Set(ws)].map((w) => {
    const s = stem(w), may = new Map<string, number>();
    if (count.has(s)) may.set(s, 1);
    for (const v of vocab) if (!may.has(v)) {
      if (w.length > 1 && v.startsWith(w) && (w === last || w.length > 4) || s.length > 3 && v.startsWith(s)) may.set(v, 0.55 + 0.35 * (s.length / v.length));
      else if (!count.has(s) && s.length > 3) { const n = s.length > 6 ? 2 : 1, d = slips(s, v, n); if (d <= n && v[0] === s[0] || d === 1 && v.length > 4) may.set(v, d === 1 ? 0.7 : 0.45); }
    }
    return may;
  }).filter((x) => x.size);
  const mean = meant(query, (s) => count.has(s)), plain = new Map(mean);
  if (raw.length > 1) for (const [id, s] of alike(query, skip)) if (s > 0.2) mean.set(id, (mean.get(id) ?? 0) + 45 * s ** 3);
  if (!asks.length && !mean.size && !index.some((e) => e.first.has(short(query)))) return [];
  const N = index.length, asked = short(query), out: Hit[] = [];
  for (const e of index) {
    if (!known(e.p)) { // a find not made yet: only by the words of its riddle, and never by its name
      const sense = e.p.id.startsWith('foe:') ? plain.get(e.p.id) ?? 0 : 0; if (sense) { out.push({ p: e.p, score: sense * 2.4 }); continue; } // "worm": its shape and its riddle
      const r = new Set(words(e.p.riddle ?? '')); if (ws.length && ws.every((w) => r.has(stem(w)))) out.push({ p: e.p, score: 0.2 }); continue;
    }
    let score = 0, got = 0;
    for (const may of asks) {
      let best = 0;
      for (const [v, sure] of may) {
        const rare = Math.log(1 + N / (count.get(v) ?? 1)), at = e.nameW.includes(v) ? 5.5 / Math.sqrt(e.nameW.length) + 1.5 : e.ask.has(v) ? 4 : e.text.has(v) ? 1 : 0;
        if (at) best = Math.max(best, at * sure * rare);
      }
      if (best) got++; score += best;
    }
    const sense = mean.get(e.p.id) ?? 0, exact = asked && e.first.has(asked);
    if (!got && !sense && !exact) continue;
    score = score * (0.35 + 0.65 * (got / Math.max(1, asks.length))) * weight(e.p) + sense * 2.4 + (exact ? 150 : 0);
    if (e.name === phrase) score += 170; // its own name goes before the obvious word for another page
    else if (e.name.startsWith(phrase)) score += 14 * weight(e.p);
    out.push({ p: e.p, score });
  }
  out.sort((a, b) => b.score - a.score);
  return out.filter((h) => h.score > out[0].score * 0.2).slice(0, most);
}
/** the words of a query, for marking them in a result */
export function marked(text: string, query: string, esc: (x: string) => string): string {
  const raw = split(query).filter((w) => w.length > 1 && !EMPTY.has(w)), ws = raw.map(stem);
  return text.split(/([\p{L}\p{N}’']+)/u).map((x, k) => (k % 2 && (ws.includes(stem(norm(x))) || norm(x).startsWith(raw[raw.length - 1] ?? ' ')) ? `<mark>${esc(x)}</mark>` : esc(x))).join('');
}
