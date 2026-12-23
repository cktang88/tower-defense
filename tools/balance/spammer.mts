// Bots that buy well. The spammer has one gun, the best numbers it can buy, twenty times over (spam-<delivery>-<element>, max,
// max-2, ...; duo-<delivery>-<element>-<element> has two). `smart` and `mix` shop, level and place with the very same care but
// spread it over several kinds of tower: the three best different pairings, or one of each shape. Used by bot.mts.
//   Drafts take the modifier or relic that raises its damage most; gold always goes where it buys the most paper damage:
//   another copy, a level, or one more modifier forged onto a tower whose level opened a slot.
//   Specialisations and Keystones are picked the same way. The spammer never builds a second recipe: that is the point.
import type { Game } from '../../src/game/game';
import * as recipe from '../../src/sim/recipe';
import type { TowerStats } from '../../src/sim/recipe';
import { ALL_DELIVERIES, ALL_ELEMENTS, ALL_MODS, BASE_MOD_SLOTS, ELEMENT_INDEX, type DeliveryId, type ElementId, type ModId, type Recipe } from '../../src/sim/components';
import { SPEC_BY_ID, pendingSpecTier, specsForTier } from '../../src/sim/specs';
import { CORE_BY_ID, CORE_SLOTS, turnRecipe } from '../../src/sim/cores';
import { INERT } from '../../src/sim/inert';
import { evolutionOf } from '../../src/game/run';
import type { Tower } from '../../src/sim/types';

const { compileRecipe, recipeCost, refreshDps } = recipe;
/** how many of its own kind stand within a Resonance Crystal's reach of each tower of a packed battery */
const PACK = 7;
/** paper worth of a tower: between its crowd figure and its figure on one foe, because a run asks for both */
export function worth(s: TowerStats, r: Recipe) {
  const n = r.mods.filter((m) => m === 'resonator').length;
  return Math.sqrt(s.dps * s.dpsSingle * s.rampMax) * Math.pow(0.75, n) * (1 + 0.2 * PACK * n) * (1 + 0.1 * PACK * n) * Math.pow(Math.min(s.range, 24) / 15, 0.7);
}
export function statsOf(g: Game, r: Recipe, level: number, specs: string[] = [], cores: string[] = []) {
  const w = g.world, s = compileRecipe(r, level, w.bonuses);
  if (evolutionOf(r)) s.damage *= 1.25;
  for (const id of specs) SPEC_BY_ID[id]?.apply(s);
  for (const id of cores) CORE_BY_ID[id]?.apply?.(s, r);
  for (const id of w.laws) CORE_BY_ID[id]?.apply?.(s, r);
  (recipe as any).settle?.(s);
  refreshDps(s, r.delivery);
  return s;
}
/** best way to fill `slots` for the gold: a beam search over the modifiers owned (repeats allowed, as in the forge) */
export function bestMods(g: Game, d: DeliveryId, e: ElementId, slots: number, own: (m: ModId) => boolean, level = 1, specs: string[] = [], cores: string[] = [], sunk = 0): Recipe {
  const make = (mods: ModId[]): Recipe => ({ delivery: d, element: e, mods: [...mods].sort((a, b) => Number(a === 'split') - Number(b === 'split')), when: 'none', what: 'nova' });
  const score = (r: Recipe) => worth(statsOf(g, r, level, specs, cores), r) / (recipeCost(r) + sunk);
  const pool = ALL_MODS.filter((m) => own(m) && !INERT[m]?.[d]);
  let beam: Recipe[] = [make([])], best = beam[0], top = score(best);
  for (let n = 0; n < slots; n++) {
    const next = new Map<string, [Recipe, number]>();
    for (const b of beam) for (const m of pool) { const r = make([...b.mods, m]), k = [...r.mods].sort().join(); if (!next.has(k)) next.set(k, [r, score(r)]); }
    const order = [...next.values()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    beam = order.map((o) => o[0]);
    if (order.length && order[0][1] > top) [best, top] = order[0];
  }
  return best;
}
/** every delivery x element by paper worth per gold with the given modifiers owned, best first */
export function ranking(g: Game, own: (m: ModId) => boolean = () => true) {
  const out: { d: DeliveryId; e: ElementId; r: Recipe; v: number }[] = [];
  for (const d of ALL_DELIVERIES) if (d !== 'prism') for (const e of ALL_ELEMENTS) { const r = bestMods(g, d, e, BASE_MOD_SLOTS, own); out.push({ d, e, r, v: worth(statsOf(g, r, 1), r) / recipeCost(r) }); }
  return out.sort((a, b) => b.v - a.v);
}

type Kind = { d: DeliveryId; e: ElementId };
type Spot = { x: number; z: number; s: number };
/** one of each shape, each in an element of its own */
const SHAPES: Kind[] = [{ d: 'bolt', e: 'fire' }, { d: 'cannon', e: 'gravity' }, { d: 'arc', e: 'lightning' }, { d: 'nova', e: 'frost' }, { d: 'beam', e: 'arcane' }, { d: 'mine', e: 'poison' }];

export class Spammer {
  kinds: Kind[];
  /** `smart` only: a weapon for one enemy joins the three when something tough is announced and two others stand (tough()) */
  private shops = false;
  private tough() {
    const g = this.g, e = ALL_ELEMENTS.find((x) => x !== 'gold' && g.run.unlocked.has(`element:${x}`) && !this.kinds.some((k) => k.e === x)) ?? this.kinds[0].e;
    if (!this.shops || this.kinds.some((k) => k.d === 'harpoon') || !g.run.unlocked.has('delivery:harpoon') || g.world.towers.length < 3) return;
    if (g.run.plan.groups.some((q) => q.kind === 'boss' || q.kind === 'ogre' || q.kind === 'juggernaut')) this.kinds.push({ d: 'harpoon' as DeliveryId, e });
  }
  constructor(private g: Game, mode: string) {
    const has = (k: Kind) => g.run.unlocked.has(`delivery:${k.d}`) && g.run.unlocked.has(`element:${k.e}`);
    if (mode.startsWith('max')) this.kinds = [ranking(g)[Number(mode.split('-')[1] || 1) - 1]];
    else if (mode === 'smart') { this.shops = true; this.kinds = []; for (const k of ranking(g, (m) => g.run.unlocked.has(`mod:${m}`))) if (has(k) && k.d !== 'harpoon' && this.kinds.length < 3 && !this.kinds.some((o) => o.d === k.d || o.e === k.e)) this.kinds.push(k); }
    else if (mode === 'mix') { // the shapes it owns; a shape whose element is locked takes the first free one that is not
      const els = ALL_ELEMENTS.filter((e) => e !== 'gold' && g.run.unlocked.has(`element:${e}`)); let n = 0;
      this.kinds = SHAPES.filter((k) => g.run.unlocked.has(`delivery:${k.d}`)).map((k) => (has(k) ? k : { d: k.d, e: els[n++ % els.length] }));
    } else { const [, d, ...es] = mode.split('-'); this.kinds = es.map((e) => ({ d: d as DeliveryId, e: e as ElementId })); }
    for (const k of this.kinds) { g.run.unlocked.add(`delivery:${k.d}`); g.run.unlocked.add(`element:${k.e}`); }
  }
  private own = (m: ModId) => this.g.run.unlocked.has(`mod:${m}`);
  private blueprint(k: Kind, own = this.own) { return bestMods(this.g, k.d, k.e, BASE_MOD_SLOTS + this.g.world.bonuses.extraSlots, own); }
  private kindOf(t: { recipe: Recipe }): Kind { return this.kinds.find((k) => k.d === t.recipe.delivery && k.e === t.recipe.element) ?? { d: t.recipe.delivery, e: t.recipe.element }; }
  private perGold(own = this.own) { return this.kinds.reduce((v, k) => { const r = this.blueprint(k, own); return v * (worth(statsOf(this.g, r, 1), r) / recipeCost(r)) ** (1 / this.kinds.length); }, 1); }
  private v(t: { recipe: Recipe; level: number; specs?: string[]; cores?: string[] }, r = t.recipe, level = t.level, specs = t.specs, cores = t.cores) { return worth(statsOf(this.g, r, level, specs, cores), r); }

  draft() {
    const g = this.g, r = g.run, base = this.perGold(), earned = 110 + 34 * r.wave;
    const RELIC: Record<string, number> = { glasscannon: 1.6, bloodmoon: 1.25, whetstone: 1.25, clockwork: 1.2, overgrowth: 1.35, eye: 1.1, leyline: 1.12, midas: 1.2, sunder: this.kinds[0].d === 'bolt' ? 1.15 : 1, conductor: this.kinds[0].d === 'arc' ? 1.25 : 1.05, horizon: 1.02, heartstone: 1.1 };
    const score = (c: any) => {
      if (c.kind === 'part') { const [cat, id] = c.id.split(':'); return cat === 'mod' ? this.perGold((m) => this.own(m) || m === id) / base : 0.9; }
      if (c.kind === 'relic') return RELIC[c.id] ?? 1.01;
      if (c.kind === 'gold') return 1 + (0.25 * c.amount) / earned;
      if (c.kind === 'road') return c.id === 'forge' ? 2 : c.id === 'hollow' ? 1.9 : 1;
      if (c.kind === 'event') return c.id === 'tithe' ? 1.15 : 0.5;
      return 1;
    };
    if (process.env.THRIFTY) while (Math.max(...r.draft!.map(score)) < 1.12 && g.canReroll() && g.rerollCost() <= 50 && g.world.gold > g.rerollCost() * 4) g.reroll();
    let best = 0;
    r.draft!.forEach((c, i) => { if (score(c) > score(r.draft![best])) best = i; });
    g.chooseDraft(best);
  }
  keystone() {
    const g = this.g, offer = g.run.keystoneOffer!;
    const score = (id: string) => this.kinds.reduce((n, k) => n + scoreFor(id, this.blueprint(k)), 0);
    const scoreFor = (id: string, mine: Recipe) => {
      const base = this.v({ recipe: mine, level: 5 });
      const c = CORE_BY_ID[id];
      if (c.kind === 'socket') return c.fits && !c.fits(mine) ? 0 : (this.v({ recipe: mine, level: 5, cores: [id] }) / base - 1) / 4;
      if (turnRecipe(c, mine) !== mine) return -1; // it would remake the one gun
      const s = statsOf(g, mine, 5); c.apply?.(s, mine); refreshDps(s, mine.delivery);
      const w: any = { relics: {}, bonuses: { damageMul: 1, extraSlots: 0, critBonus: 0, extraChain: 0, triggerChanceMul: 1 } }; c.swear?.(w);
      return (worth(s, mine) / base) * w.bonuses.damageMul * (1 + 0.35 * w.bonuses.extraSlots) - 1;
    };
    let best = 0;
    offer.forEach((id, i) => { if (score(id) > score(offer[best])) best = i; });
    g.chooseKeystone(best);
  }
  /** spend the gold; `spotsFor` lists the places that cover most road with that weapon, best first */
  build(spotsFor: (d: DeliveryId) => Spot[]) {
    this.tough(); const g = this.g, w = g.world;
    // THRIFTY=1: up to two smelters in the first waves, on ground far from the roads, and rerolls of a poor hand: so that a rule against them is felt
    if (process.env.THRIFTY) for (let x = -88; x <= 88; x += 4) for (let z = -88; z <= 88; z += 4) if (g.run.wave >= 1 && g.run.wave <= 6 && w.smelters.length < Math.min(2, g.run.wave) && w.towers.length >= 2 && w.gold >= g.smelterCost() + 60 && g.canPlace(x, z) && g.map.paths.every((q) => { for (let k = 0; k < q.pts.length; k += 8) if ((q.pts[k] - x) ** 2 + (q.pts[k + 1] - z) ** 2 < 144) return false; return true; })) if (!g.placeSmelter(x, z)) break;
    const price = (r: Recipe) => ('towerPrice' in g ? g.towerPrice(r) : recipeCost(r)); // older trees have no copy price
    for (const [id, n] of Object.entries(g.run.cores)) for (let c = 0; c < (n as number); c++) {
      const fit = w.towers.filter((t) => (t.cores?.length ?? 0) < CORE_SLOTS && (!CORE_BY_ID[id].fits || CORE_BY_ID[id].fits!(t.recipe)));
      const gain = (t: Tower) => this.v(t, t.recipe, t.level, t.specs, [...(t.cores ?? []), id]) - this.v(t);
      const t = fit.sort((a, b) => gain(b) - gain(a))[0];
      if (t && gain(t) > 0) g.socketCore(t.id, id);
    }
    const slots = (level: number) => BASE_MOD_SLOTS + Math.floor((level - 1) / 2) + w.bonuses.extraSlots;
    const memo = new Map<string, Recipe>(), full = (t: Tower) => {
      const k = [t.recipe.delivery, t.recipe.element, t.level, t.specs, t.cores].join('|');
      if (!memo.has(k)) memo.set(k, bestMods(g, t.recipe.delivery, t.recipe.element, slots(t.level), this.own, t.level, t.specs, t.cores, Math.max(0, g.invested(t) - recipeCost(t.recipe))));
      return memo.get(k)!;
    };
    for (let guard = 0; guard < 200; guard++) {
      for (const t of w.towers) for (let tier; (tier = pendingSpecTier(t.level, t.specs)) >= 0;) {
        const o = specsForTier(tier, t.recipe.delivery).map((s) => s.id), after = (id: string) => this.v(t, t.recipe, t.level, [...(t.specs ?? []), id]);
        g.chooseSpec(t.id, o.sort((a, b) => after(b) - after(a))[0]);
      }
      const deals: { gain: number; cost: number; go(): void }[] = [];
      // with several kinds, each is worth what it adds to its own kind, and one the horde wears gear against is worth less
      const many = this.kinds.length > 1, unit = new Map(this.kinds.map((k) => { const r = this.blueprint(k); return [k, many ? worth(statsOf(g, r, 1), r) : 1] as const; }));
      const weight = (k: Kind) => (many && w.adaptive[ELEMENT_INDEX[k.e]] > 0 ? 0.5 : 1) / (unit.get(k) ?? 1);
      this.kinds.forEach((k, slot) => {
        const bp = this.blueprint(k), spots = spotsFor(k.d), sp = spots.find((s) => g.canPlace(s.x, s.z)); if (!sp) return;
        if (this.shops && k.d === 'harpoon' && w.towers.filter((t) => t.recipe.delivery === 'harpoon').length >= Math.ceil(w.towers.length / 6)) return; // one in six at most
        const mates = many ? 1 / (1 + w.towers.filter((t) => this.kindOf(t) === k).length) : 1;
        deals.push({ gain: worth(statsOf(g, bp, 1), bp) * (sp.s / (spots[0]?.s ?? 1)) * weight(k) * mates, cost: price(bp), go: () => { g.run.blueprints[many ? slot : 0] = bp; g.placeTower(bp, sp.x, sp.z); } });
      });
      for (const t of w.towers) {
        const at = this.v(t), by = weight(this.kindOf(t));
        if (t.level < 10) deals.push({ gain: (this.v(t, t.recipe, t.level + 1) - at) * 1.15 * by, cost: g.levelCost(t), go: () => g.buyLevel(t.id) }); // a level also opens slots and paths
        const f = full(t), up = this.v(t, f) - at;
        if (up > at * 0.05) deals.push({ gain: up * by, cost: 'reforgePrice' in g ? g.reforgePrice(t, f) : Math.max(0, recipeCost(f) - recipeCost(t.recipe)) + 15, go: () => { g.reforge(t.id, f); } });
      }
      deals.sort((a, b) => b.gain / b.cost - a.gain / a.cost);
      const pick = deals.find((x) => x.cost <= w.gold);
      // saves for the better buy, but nobody with two kinds of tower sits on more than a wave's worth of gold
      if (!pick || (pick.gain / pick.cost < 0.4 * (deals[0].gain / deals[0].cost) && !(many && w.gold > 200 + 25 * g.run.wave))) break;
      pick.go();
    }
  }
}
