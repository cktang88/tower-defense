// Plays an opening level the way a sloppy beginner would: towers go on a random spot of the better third of the ground,
// the new tool is used plainly. `tool: false`: the same gold and waves, and the tool never touched.
import { Game } from '../../src/game/game';
import { STEP } from '../../src/game/clock';
import { LEVELS, type LevelDef } from '../../src/game/levels';
import { powerOpen } from '../../src/game/stages';
import { ENEMY_INDEX } from '../../src/sim/enemies';
import { mulberry32 } from '../../src/sim/rng';
import { FORTRESS } from '../../src/sim/map';
import { pendingSpecTier } from '../../src/sim/specs';

/** what the level teaches: without it the bot leaves these alone */
export const TOOL: Record<string, string> = { light: 'upgrade', wings: 'lightning', shelf: 'barricade', hand: 'frost', tide: 'modifier', lean: 'smelter', winter: 'frost', fronts: 'militia', drop: 'gravity', warlord: 'meteorstorm' };
const RUNE = (process.env.RUNE ?? 'multishot') as 'multishot';
const BOSS = ENEMY_INDEX.boss;
export interface Result { win: boolean; lives: number; share: number; seconds: number; after: number[]; note: string }

export function playLevel(l: LevelDef, dice0: number, o: { tool: boolean; hp?: number; help?: number; /** only these towers, as 'cannon:fire' */ rack?: string[]; /** steps it never uses */ no?: string[] } = { tool: true }): Result {
  const g = new Game(); g.newRun(1, { level: l.id, help: o.help ?? 0 });
  const r = g.run, w = g.world, dice = mulberry32(dice0 * 7717 + 5), not = o.tool ? '' : TOOL[l.id], no = o.no ?? [];
  if (not === 'frost' && l.stands) w.removeTower(w.towers[0].id);
  const can = (id: string) => r.steps.includes(id as never) && not !== id && !no.includes(id) && !(not === 'frost' && id === 'zero') && !(not === 'gravity' && id === 'singularity');
  const pts = g.map.paths.map((p) => p.pts);
  if (o.hp) { const plan = g.planFor.bind(g); g.planFor = (n: number, s: number, x = 0) => { const p = plan(n, s, x); p.hpMul *= o.hp!; return p; }; r.plan = g.planFor(1, 1); }
  // building ground for the wave that comes, best first by metres of its roads in reach; a flyer's road is the straight line to the gate
  const all: { x: number; z: number }[] = l.sites ? l.sites.map(([x, z]) => ({ x, z })) : [];
  if (!l.sites) for (let x = -88; x <= 88; x += 4) for (let z = -88; z <= 88; z += 4) if (g.canPlace(x, z)) all.push({ x, z });
  const spot = (flyers: boolean) => {
    const lines = r.plan.lanes.filter((q) => (flyers ? q.fliers : q.bodies - q.fliers) > 0).map((q) => { const road = pts[q.path]; if (!flyers) return road; const out: number[] = []; for (let k = 0; k <= 200; k++) out.push(road[0] * (1 - k / 200), road[1] + (FORTRESS.z - road[1]) * (k / 200)); return out; });
    const free = all.filter((q) => g.canPlace(q.x, q.z)).map((q) => ({ ...q, s: lines.reduce((n, road) => { for (let k = 0; k < road.length; k += 4) if ((q.x - road[k]) ** 2 + (q.z - road[k + 1]) ** 2 < 196) n++; return n; }, 0) })).sort((q, u) => u.s - q.s);
    const n = l.sites ? free.length : Math.ceil(free.filter((q) => q.s > 0).length * 0.35);
    return n ? free[Math.floor(dice() * n)] : undefined;
  };
  /** the stretch of road p most towers see */
  const seen = (p: number, share = 0.85) => { const q = pts[p], m = q.length / 2; let best = -1, at = 0; for (let k = Math.floor(m * 0.15); k < m * 0.9; k += 2) { let s = (0.001 * k) / m; for (const t of w.towers) if ((t.x - q[k * 2]) ** 2 + (t.z - q[k * 2 + 1]) ** 2 < (t.stats.range * share) ** 2) s++; if (s > best) { best = s; at = k; } } return { n: best, x: q[at * 2], z: q[at * 2 + 1] }; };
  const weakest = () => pts.map((_, p) => ({ p, n: seen(p).n })).sort((a, b) => a.n - b.n)[0].p;
  let built = 0, casts = 0;
  const mine = o.rack ?? (l.id === 'winter' ? ['cannon:lightning'] : l.id === 'warlord' ? ['cannon:fire', 'bolt:lightning'] : null);
  const rack = () => r.blueprints.filter((b) => (mine ? mine.includes(`${b.delivery}:${b.element}`) : b.delivery !== 'prism') && !(b.delivery === 'prism' && w.towers.filter((t) => t.recipe.delivery === 'prism').length >= 1) && b.element !== not && !(l.id === 'drop' && not !== 'gravity' && b.element !== 'gravity' && r.wave >= 0 && can('gravity')));
  if (l.forge && can('lightning')) r.blueprints.push({ delivery: 'bolt', element: 'lightning', mods: [], when: 'none', what: 'nova' });
  const spots0 = () => [...all].sort((a, b) => far(b) - far(a)), far = (q: { x: number; z: number }) => Math.min(...pts.map((p) => { let d = 1e9; for (let k = 0; k < p.length; k += 6) d = Math.min(d, Math.hypot(p[k] - q.x, p[k + 1] - q.z)); return d; }));
  const spend = () => {
    if (can('modifier') && l.id === 'tide') { for (const b of r.blueprints) if (!b.mods.length) b.mods = [RUNE]; for (const t of w.towers) if (!t.recipe.mods.length) g.reforge(t.id, { ...t.recipe, mods: [RUNE] }); }
    if (can('golem') && powerOpen(g, 'hero')) { const q = pts[weakest()], k = Math.floor((q.length / 2) * 0.8); if (Math.hypot(w.hero.px - q[k * 2], w.hero.pz - q[k * 2 + 1]) > 6) w.commandHero(q[k * 2], q[k * 2 + 1]); }
    if (can('smelter') && l.id === 'lean' && r.wave < 2 && w.smelters.length < 2 && w.gold >= g.smelterCost()) { const q = spots0().find((s) => g.canPlace(s.x, s.z)); if (q) g.placeSmelter(q.x, q.z); }
    if (can('militia') && powerOpen(g, 'post')) for (let c = 0; c < 3 && w.posts.length < 3 && w.gold >= g.postCost(); c++) { const q = pts[weakest()], m = q.length / 2; let ok = false; for (let k = Math.floor(m * (0.8 - 0.1 * w.posts.length)); k > m * 0.3 && !ok; k -= 2) ok = w.canPost(q[k * 2], q[k * 2 + 1]) && g.placePost(q[k * 2], q[k * 2 + 1]); if (!ok) break; }
    if (can('barricade') && w.towers.length >= 2) for (let c = 0; c < 4 && w.barricades.length < 4 && w.gold >= g.barricadeCost(); c++) {
      let best: { x: number; z: number; s: number } | null = null;
      for (const q of pts) for (let k = Math.floor((q.length / 2) * 0.15); k < (q.length / 2) * 0.92; k += 2) { const x = q[k * 2], z = q[k * 2 + 1]; let s = 0; for (const t of w.towers) if ((t.x - x) ** 2 + (t.z - z) ** 2 < (t.stats.range * 0.8) ** 2) s++; if (s > 0 && w.canBarricade(x, z) && (!best || s > best.s)) best = { x, z, s }; }
      if (!best || !g.placeBarricade(best.x, best.z)) break;
    }
    if (l.crystal && can('prism') && w.gold >= 120) { const b = r.blueprints.find((q) => q.delivery === 'prism'); if (b && g.canPlace(...l.crystal)) g.placeTower(b, ...l.crystal); }
    for (let n = 0; n < 40; n++) {
      for (const t of w.towers) { const k = pendingSpecTier(t.level, t.specs); if (k >= 0 && can('spec')) g.chooseSpec(t.id, (['barrage', 'tempest', 'cataclysm'] as const)[k]); }
      const list = rack(), wet = can('lightning') && r.plan.lanes.some((q) => q.fliers > 0) ? list.find((q) => q.element === 'lightning') : undefined, b = wet ?? list[built % list.length], cap = l.sites ? l.sites.length + (l.stands?.length ?? 0) + (l.crystal ? 1 : 0) : 2 + r.wave;
      if (w.towers.length < cap && w.gold >= g.towerPrice(b)) { const s = spot(b.element === 'lightning' && r.plan.lanes.some((q) => q.fliers > 0)); if (s && g.placeTower(b, s.x, s.z)) { built++; continue; } }
      const up = [...w.towers].sort((a, c) => a.level - c.level)[0];
      if (can('upgrade') && up && w.towers.length >= Math.min(cap, 2) && up.level < 10 && w.gold >= g.levelCost(up)) { g.buyLevel(up.id); continue; }
      break;
    }
  };
  const after: number[] = []; let t = 0, left = 0;
  while (r.phase === 'build') {
    if (not === 'golem' && !process.env.IDLE) w.heroEnabled = false; // IDLE=1: he is there, but nobody sends him
    spend(); g.startWave(); let tick = 0;
    while ((r.phase as string) === 'wave' && t < 900) {
      g.runSteps(1, STEP); t += STEP; tick += STEP;
      if (tick < 1) continue; tick = 0;
      for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && w.eType[i] === BOSS) left = w.eHp[i] / w.eMaxHp[i];
      if (can('golem') && can('slam') && w.hero.engaged > 4) { w.heroShatter(); casts++; }
      if (Math.floor(t) % 4 === 0) spend();
      for (const a of g.abilities) { if (!can(a.id) || r.mana < a.cost) continue; let best = { m: 0, x: 0, z: 0 }; for (let i = 0; i < w.eCount; i += 3) { if (!w.eAlive[i]) continue; const m = w.near(w.eX[i], w.eZ[i], a.radius).length; if (m > best.m) best = { m, x: w.eX[i], z: w.eZ[i] }; } if (a.id === 'meteorstorm') { best.m = 0; for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && w.eType[i] === BOSS && Math.hypot(w.eX[i], w.eZ[i] + 78) < 45) best = { m: 99, x: w.eX[i], z: w.eZ[i] }; }
        if (best.m >= 10) { g.castAbility(a, best.x, best.z); casts++; } }
    }
    after.push(Math.max(0, Math.round(w.lives)));
    if (t >= 900) break;
  }
  return { win: r.phase === 'victory', lives: Math.max(0, w.lives), share: Math.max(0, w.lives) / l.hearts, seconds: Math.round(t), after, note: `${process.env.COMBOS ? JSON.stringify(w.led.waves.map((q) => q.combos?.map((c) => [c[0], c[1], Math.round(c[2])]))) : ''}${left ? `boss ${Math.round(left * 100)}% ` : ''}${w.towers.map((q) => q.recipe.delivery[0] + q.recipe.element[0] + q.level).join(' ')} walls ${w.barricades.length} casts ${casts} gold ${Math.round(w.gold)}` };
}
export { LEVELS };
