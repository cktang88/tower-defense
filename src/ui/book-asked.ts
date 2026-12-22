// Questions people ask, by the page that answers them. The search compares a new question with these by the words and ideas
// they share, so it need not be asked the same way. The questions are in public/assets/guide/search.json.
import { ideas, lore } from './book-intents';
import { split, stem } from './book-words';

const tokens = (q: string) => {
  const out = new Map<string, number>();
  for (const w of split(q)) { const s = stem(w); if (s) out.set(s, THIN.has(w) ? 0.25 : 1); }
  for (const i of ideas(q, () => true)) if (!BROAD.has(i)) out.set(`@${i}`, IW);
  return out;
};
const THIN = new Set('a an the i im my me is are was be do does did to of in on it its they them that this and or with for at how what why when can you your he his him so just get got one some up out there'.split(' '));
const MIX = 0.5, IW = 0.25;
const BROAD = new Set('what who which do game foe self whom enemy up put round good want seeing first three rightone second some last few'.split(' '));
let from: unknown = null, list: { page: string; q: string; t: Map<string, number> }[] | null = null, rare = new Map<string, number>();
export const askedList = () => Object.entries(lore.asked).flatMap(([page, qs]) => qs.map((q) => ({ page, q })));
function build() {
  list = askedList().map((x) => ({ ...x, t: tokens(x.q) }));
  const n = new Map<string, Set<string>>(); for (const x of list) for (const k of x.t.keys()) n.set(k, (n.get(k) ?? new Set()).add(x.page));
  rare = new Map([...n].map(([k, s]) => [k, Math.log(1 + 90 / s.size)]));
}
/** pages asked for in a like way, 0 to 1. `skip` leaves one example out, for the test. */
export function alike(query: string, skip = ''): Map<string, number> {
  if (from !== lore) { from = lore; build(); }
  const q = tokens(query), out = new Map<string, number>(); if (!q.size) return out;
  const val = (k: string, w: number) => w * (rare.get(k) ?? 3);
  let all = 0; for (const [k, w] of q) all += val(k, w);
  const one = new Map<string, number>(), held = new Map<string, Set<string>>();
  for (const x of list!) {
    if (x.q === skip) continue;
    const h = held.get(x.page) ?? new Set<string>(); held.set(x.page, h);
    let both = 0, own = 0; for (const [k, w] of x.t) { const v = val(k, w); own += v; if (q.has(k)) { both += v; h.add(k); } }
    const s = both / (0.55 * all + 0.45 * own); if (s > (one.get(x.page) ?? 0)) one.set(x.page, s);
  }
  // half for the one most like it, half for how much of the question the page's examples cover together
  for (const [page, h] of held) { let c = 0; for (const k of h) c += val(k, q.get(k)!); if (c) out.set(page, MIX * (one.get(page) ?? 0) + (1 - MIX) * c / all); }
  return out;
}
