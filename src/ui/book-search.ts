// Search in the Field Guide: names, the words a player would use, and whole questions, with slips of the finger forgiven.
// The index is made from the pages themselves (name, `ask`, glossary words, text), so nothing is listed twice.
import { TERM } from './glossary';
import { pages, type Page } from './book-pages';

/** words that say nothing about what is meant */
const EMPTY = new Set('a an the of to in on for my i me it its is are was be do does did how what when where why which who can cant could should would will if then this that there with and or so get got have has had just any some them they their you your we us at by from up out into not no going go about tell explain mean means work works thing things stuff game now'.split(' '));
const norm = (x: string) => x.toLowerCase().replace(/[’']/g, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const split = (x: string) => norm(x).match(/[\p{L}\p{N}]+/gu) ?? [];
/** one form for slow, slows, slowed, slowing; armor and armour */
export const stem = (w: string) => { let x = w.replace(/our$/, 'or').replace(/our(s|ed)$/, 'or'); if (x.length > 4) x = x.replace(/(ies)$/, 'y').replace(/(ing|ed|es|s)$/, (e, _g, k) => (k >= 3 ? '' : e)); if (x.length > 4 && /([bdfgklmnprt])\1$/.test(x) && !/(ll|ss)$/.test(x)) x = x.slice(0, -1); return x.length > 3 ? x.replace(/e$/, '') : x; };
/** one or two slips: a letter wrong, missing, too many, or two swapped */
export function slips(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let p2: number[] = [], p = Array.from({ length: b.length + 1 }, (_, k) => k);
  for (let i = 1; i <= a.length; i++) {
    const c = [i]; let least = i;
    for (let j = 1; j <= b.length; j++) { let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1); c.push(v); least = Math.min(least, v); }
    if (least > most) return most + 1;
    p2 = p; p = c;
  }
  return p[b.length];
}
/** a short question as a set of words: only the smallest ones are dropped, so that 'no damage' is not 'damage' */
const SMALL = new Set('a an the i my me do does did is are was how what why where when which can to of it its this that'.split(' '));
const short = (x: string) => [...new Set(split(x).filter((w) => !SMALL.has(w)).map(stem))].sort().join(' ');
interface Entry { first: Set<string>; p: Page; name: string; nameW: string[]; ask: Set<string>; text: Set<string> }
let index: Entry[] | null = null; let count = new Map<string, number>(), vocab: string[] = [];
const words = (x: string) => split(x).map(stem);
function make(): Entry[] {
  const out = pages().map((p) => { const T = TERM[p.id]; return { p, first: new Set(p.first.split('|').filter(Boolean).map(short)), name: split(p.name).join(' '), nameW: words(p.name), ask: new Set(words(`${p.ask} ${T?.words.replace(/\|/g, ' ') ?? ''}`)), text: new Set(words(`${p.kind} ${p.says} ${p.facts.map((f) => f.slice(1).join(' ')).join(' ')} ${p.more.join(' ')} ${p.sect}`)) }; });
  count = new Map();
  for (const e of out) for (const w of new Set([...e.nameW, ...e.ask, ...e.text])) count.set(w, (count.get(w) ?? 0) + 1);
  vocab = [...count.keys()];
  return out;
}
export interface Hit { p: Page; score: number }
/** when they fit as well, rules and tables come before single cards */
const weight = (p: Page) => (/^(relic|ks|evo|pact|keep|oath|event|asc|tale|page|spec|master|affix)/.test(p.id) && p.id.includes(':') ? 0.62 : /^part:|^trait:/.test(p.id) ? 0.8 : 1);
export function search(query: string, known: (p: Page) => boolean = () => true, most = 24): Hit[] {
  index ??= make();
  const raw = split(query), phrase = raw.join(' ');
  if (!phrase) return [];
  let ws = raw.filter((w) => !EMPTY.has(w)); if (!ws.length) ws = raw;
  const last = /[\s?!.]$/.test(query) ? '' : raw[raw.length - 1];
  // each word: the words of the book it may stand for, and how sure that is
  const asks = [...new Set(ws)].map((w) => {
    const s = stem(w), may = new Map<string, number>();
    if (count.has(s)) may.set(s, 1);
    for (const v of vocab) if (!may.has(v)) {
      if (w.length > 1 && v.startsWith(w) && (w === last || w.length > 3) || s.length > 3 && v.startsWith(s)) may.set(v, 0.55 + 0.35 * (s.length / v.length));
      else if (!count.has(s) && s.length > 3) { const n = s.length > 6 ? 2 : 1, d = slips(s, v, n); if (d <= n && v[0] === s[0] || d === 1 && v.length > 4) may.set(v, d === 1 ? 0.7 : 0.45); }
    }
    return may;
  }).filter((x) => x.size);
  if (!asks.length && !index.some((e) => e.first.has(short(query)))) return [];
  const N = index.length, asked = short(query), out: Hit[] = [];
  for (const e of index) {
    if (!known(e.p)) { // a find not made yet: only by the words of its riddle, and never by its name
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
    if (asked && e.first.has(asked)) score += 40; else if (!got) continue;
    score *= (0.35 + 0.65 * (got / Math.max(1, asks.length))) * weight(e.p);
    if (e.name === phrase) score += 60; else if (e.name.startsWith(phrase)) score += 14 * weight(e.p);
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
