// Does the Focus Lens do in a real wave what it does on paper? One tower beside a group, on real roads, against whole waves of a real run:
//   RUNES2=1 PUSHSET='{...}' node --import tsx tools/balance/lens.mts <wave> <map> [names, comma separated] [seed]
// Paper is the damage a second of `jobs.mts boss` (one Juggernaut standing still). For a Lens also: where its time goes, and whom it burns.
import { Game } from '../../src/game/game';
import { PUSH } from '../../src/sim/waves';
import { AFFIX, ENEMY_TYPES } from '../../src/sim/enemies';
import { RUNES } from '../../src/sim/components';
import { BEAM_KEEP, beamRampCap } from '../../src/sim/recipe';
import { goldOf, measure, type Build } from './jobs.mts';
import type { DeliveryId, ElementId, ModId } from '../../src/sim/components';

if (process.env.PUSHSET) Object.assign(PUSH, JSON.parse(process.env.PUSHSET));
if (process.env.COOLS) BEAM_KEEP.cools = Number(process.env.COOLS); // heat lost a second between two ogres; 1e9: every one meets it cold
console.log(`rules: runes ${RUNES.volley ? 'on trial' : 'as on main'}, horde ${PUSH.on ? 'on trial' : 'as on main'}, a Lens loses ${BEAM_KEEP.cools} heat a second between ogres`); // never again a table under the wrong heading
const B = (d: DeliveryId, e: ElementId, mods: ModId[], specs: string[]): Build => ({ r: { delivery: d, element: e, mods, when: 'none', what: 'nova' }, level: 9, specs });
export const SETS: Record<string, Build> = {
  lensA: B('beam', 'arcane', ['accelerate', 'overcharge', 'rapid', 'growing'], ['lens', 'ruin', 'apotheosis']), // what the planner buys
  lensB: B('beam', 'arcane', ['accelerate', 'hex', 'longshot', 'overcharge'], ['lens', 'ruin', 'apotheosis']), // the best on paper
  lensC: B('beam', 'arcane', ['accelerate', 'pierce', 'growing', 'overcharge'], ['lens', 'ruin', 'solarlance']),
  harpoon: B('harpoon', 'arcane', ['overcharge', 'rapid', 'giant', 'longshot'], ['barbs', 'winch', 'whaler']),
  gatling: B('bolt', 'arcane', ['pierce', 'chain', 'rail', 'overcharge'], ['sharpshooter', 'ruin', 'apotheosis']),
  gatlingLong: B('bolt', 'arcane', ['longshot', 'chain', 'rail', 'pierce'], ['sharpshooter', 'ruin', 'apotheosis']),
  gNoRail: B('bolt', 'arcane', ['pierce', 'chain', 'overcharge'], ['sharpshooter', 'ruin', 'apotheosis']),
  gNoChain: B('bolt', 'arcane', ['pierce', 'rail', 'overcharge'], ['sharpshooter', 'ruin', 'apotheosis']),
  gNoPierce: B('bolt', 'arcane', ['chain', 'rail', 'overcharge'], ['sharpshooter', 'ruin', 'apotheosis']),
  gNoOver: B('bolt', 'arcane', ['pierce', 'chain', 'rail'], ['sharpshooter', 'ruin', 'apotheosis']),
  coil: B('arc', 'lightning', ['multishot', 'chain', 'hex', 'rapid'], ['barrage', 'conductor', 'thunderhead']),
  orb: B('cannon', 'fire', ['explosive', 'split', 'overcharge', 'giant'], ['heavyshot', 'clustershell', 'siegebreaker']),
};
const GROUP: Build[] = [SETS.orb, B('arc', 'lightning', ['multishot', 'chain', 'hex', 'rapid'], ['barrage', 'conductor', 'thunderhead']), SETS.orb, B('nova', 'frost', ['rapid', 'lingering', 'hex'], ['widepulse', 'ruin', 'heartquake']), B('arc', 'lightning', ['multishot', 'chain', 'hex', 'rapid'], ['barrage', 'conductor', 'thunderhead'])];
const heavy = (w: any, i: number) => ENEMY_TYPES[w.eType[i]].mass >= 6 || (w.eAffix[i] & AFFIX.champion) !== 0;

/** where the measured tower stands: `near` 5 to 5.5 m from the middle of the road, as close as one can build, `alone` 13 m from every other tower, `far` 11 m from the road and more */
export interface Stand { place?: 'near' | 'alone' | 'far'; /** a second tower beside it */ mate?: Build; /** the others without paths, so that only the measured one changes */ plain?: boolean; /** just here, and turned this way */ at?: { x: number; z: number; way?: number } }
export function play(name: string | Build, wave: number, layout: number, seed: number, group = 1, how: Stand = {}) {
  const g = new Game(); g.toast = () => {}; g.newRun(seed, { layout, startWave: wave } as object);
  const w = g.world as any, b = typeof name === 'string' ? SETS[name] : name, m = g.map; w.lives = w.maxLives = 1e9; w.gold = 0;
  const cover = (x: number, z: number, r: number) => { let n = 0, near = 99; for (const p of m.paths) { const k0 = p.pts.length / 2; for (let k = Math.floor(k0 * 0.3); k < k0 * 0.97; k += 2) { const d = Math.hypot(p.pts[k * 2] - x, p.pts[k * 2 + 1] - z); near = Math.min(near, d); if (d < r) n++; } } return { n, near }; };
  const spots: { x: number; z: number; n: number; near: number }[] = [];
  for (let x = -80; x <= 80; x += how.place === 'near' ? 1 : 4) for (let z = -80; z <= 80; z += how.place === 'near' ? 1 : 4) if (g.canPlace(x, z)) { const c = cover(x, z, 15); if (c.near >= 0 && c.n) spots.push({ x, z, n: c.n, near: c.near }); }
  spots.sort((p, q) => q.n - p.n || p.x - q.x || p.z - q.z);
  const put = (o: Build, least = 6, most = 99, gap = 3.5) => { const at = spots.find((s) => s.near >= least && s.near <= most && g.canPlace(s.x, s.z) && w.towers.every((t: any) => Math.hypot(t.x - s.x, t.z - s.z) > gap)); if (!at) throw new Error('no place'); const t = w.placeTower(o.r, at.x, at.z); t.level = o.level; t.specs = o.specs; w.recompile(t); return t; };
  const own0 = how.at && w.placeTower(b.r, how.at.x, how.at.z); if (own0) { own0.level = b.level; own0.specs = b.specs; if (how.at!.way !== undefined) own0.way = how.at!.way; w.recompile(own0); }
  const t = own0 || put(b, how.place === 'near' ? 0 : how.place === 'far' ? 11 : 6, how.place === 'near' ? 5.5 : 99); if (how.mate) put(how.mate);
  const lone = (s: { x: number; z: number }) => how.place !== 'alone' || Math.hypot(t.x - s.x, t.z - s.z) > 13; for (let i = spots.length - 1; i >= 0; i--) if (!lone(spots[i])) spots.splice(i, 1);
  for (let k = 0; k < group; k++) GROUP.forEach((o) => put(how.plain ? { ...o, specs: [] } : o)); // the one measured has the best place
  g.startWave();
  const out = { fell: 0, total: 0, heavy: 0, boss: 0, asked: 0, all: 0, allHeavy: 0, allBoss: 0, heavyHp: 0 }, kinds: Record<string, number> = {};
  const L = { full: 0, heat: 0, after: 0, ward: 0, ice: 0, hv: 0, sec: 0 }, T = { on: 0, idle: 0, small: 0, heavyNear: 0, ramp: 0, full: 0, turn: 0, holds: [] as number[], wasted: 0, ward: 0, switches: 0, dead: 0 }, own = { main: false };
  const hurt = w.hurt.bind(w);
  w.hurt = (i: number, amount: number, el: string, id: number, ...rest: unknown[]) => {
    if (!w.eAlive[i]) return hurt(i, amount, el, id, ...rest);
    const hv = heavy(w, i), kind = ENEMY_TYPES[w.eType[i]].kind, sh = w.eShield[i], hp = w.eHp[i], ice = w.eStatue[i], got = Math.min(Math.max(0, hp), hurt(i, amount, el, id, ...rest) as number); // what it really took: hurt() hands back overkill as well
    if (id === t.id && hv && b.r.delivery === 'beam' && i === t.beamTarget && rest[1] === 0) { // the beam itself on a heavy: from the full heat down to the wound
      L.full += (amount * (1 + cap * k)) / (1 + t.beamRamp * k); L.heat += amount; L.hv += got; L.sec += 1 / 30; if (ice) L.ice += amount; else L.ward += Math.max(0, sh - (w.eAlive[i] ? w.eShield[i] : 0)) / 3; if (got >= hp) L.after += Math.max(0, amount - hp); }
    out.all += got; if (hv) out.allHeavy += got; if (kind === 'boss' || kind === 'juggernaut') out.allBoss += got;
    if (id === t.id) { out.total += got; if (hv) out.heavy += got; if (kind === 'boss' || kind === 'juggernaut') out.boss += got; kinds[kind] = (kinds[kind] ?? 0) + got; if (got >= hp) T.wasted += Math.max(0, amount - hp); if (sh > 0) T.ward += Math.min(sh, amount); }
    return got;
  };
  // whoever is thrown into the gorge has lost all he had left
  const kill = w.kill.bind(w), mine = w.led.row(t.id);
  w.kill = (i: number, el: string, id: number, x: number, fell?: boolean, by?: number, ...rest: unknown[]) => {
    if (fell === true && w.eAlive[i] && w.eHp[i] > 0) { const got = w.eHp[i], hv = heavy(w, i); out.all += got; if (hv) out.allHeavy += got; if (by === mine) { out.total += got; out.fell += got; if (hv) out.heavy += got; } }
    return kill(i, el, id, x, fell, by, ...rest);
  };
  const cap = b.r.delivery === 'beam' ? beamRampCap(t.stats.accel) : 1, k = t.stats.growing > 1 ? 1.5 : 1;
  let held = -1, ser = -1, since = 0; const dt = 1 / 30;
  let time = 0;
  for (; time < 200 && (w.spawnQueue.length || w.aliveCount); time += dt) {
    w.lives = 1e9; w.tick(dt); w.drain();
    if (t.wrecked || !w.towers.includes(t)) { T.dead += dt; continue; }
    const range = w.effectiveRange(t); let any = false, big = false;
    for (let i = 0; i < w.eCount && !(any && big); i++) if (w.eAlive[i] && !w.eBuried[i] && (w.eX[i] - t.x) ** 2 + (w.eZ[i] - t.z) ** 2 < range * range && !w.unseen(i, t)) { any = true; if (heavy(w, i)) big = true; }
    if (!any) { T.idle += dt; } else {
      T.on += dt; if (big) T.heavyNear += dt;
      if (b.r.delivery === 'beam') {
        const i = t.beamTarget; if (i >= 0 && big && !heavy(w, i)) T.small += dt;
        T.ramp += (1 + t.beamRamp * k) / (1 + cap * k) * dt; if (t.beamRamp > cap * 0.95) T.full += dt;
      }
    }
    if (b.r.delivery === 'beam') { const i = t.beamTarget, s = i >= 0 ? w.eSerial[i] : -1; if (i !== held || s !== ser) { if (held >= 0) { T.holds.push(time - since); T.switches++; } held = i; ser = s; since = time; } }
  }
  return { ledger: t.damageDealt as number, L, name, gold: goldOf(b), out, kinds, T, time };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const wave = Number(process.argv[2]), layouts = process.argv[3].split(',').map(Number), names = (process.argv[4] || Object.keys(SETS).join()).split(','), seed = Number(process.argv[5] || 3), pc = (a: number, b: number) => ((100 * a) / Math.max(1e-9, b)).toFixed(0) + '%';
  for (const layout of layouts) for (const n of names) {
    const r = play(n, wave, layout, seed), g = r.gold / 1000, act = r.time - r.T.dead, o = r.out;
    const Q = r.L, tree = n.startsWith('lens') ? ` | on heavies, of full heat: heat leaves ${pc(Q.heat, Q.full)}, ice takes ${pc(Q.ice, Q.full)}, wards ${pc(Q.ward, Q.ward + Q.hv)}, kill ${pc(Q.after, Q.full)}, arrives ${pc(Q.hv, Q.full)}; ${(Q.hv / Math.max(0.1, r.T.heavyNear) / g).toFixed(0)} a second per 1000g while near` : '';
    const holds = r.T.holds.sort((a, b) => a - b), mid = holds[holds.length >> 1] ?? 0;
    console.log(`w${wave} map ${layout} ${n.padEnd(11)} gold ${r.gold} | dmg/s per 1000g: all ${(o.total / act / g).toFixed(0)} heavy ${(o.heavy / act / g).toFixed(0)} boss ${(o.boss / act / g).toFixed(0)} | share of all damage ${pc(o.total, o.all)}, of heavies' ${pc(o.heavy, o.allHeavy)}, of bosses' ${pc(o.boss, o.allBoss)}` + (n.startsWith('lens') ? ` | in reach ${pc(r.T.on, act)}, heavy in reach ${pc(r.T.heavyNear, act)}, of that on a small one ${pc(r.T.small, r.T.heavyNear)} | mean heat ${pc(r.T.ramp, r.T.on)}, full ${pc(r.T.full, r.T.on)} | holds ${holds.length}, median ${mid.toFixed(1)} s, longest ${(holds.at(-1) ?? 0).toFixed(1)} s | wasted ${pc(r.T.wasted, o.total + r.T.wasted)} wards ${pc(r.T.ward, o.total)}` : '') + ` ${tree} | lost ${r.T.dead.toFixed(0)} of ${r.time.toFixed(0)} s | ${Object.entries(r.kinds).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${pc(v, o.total)}`).join(' ')}`);
  }
  if (process.env.PAPER) for (const n of names) { const b = SETS[n]; console.log('PAPER', n, 'boss per 1000g', ((measure(b, 'boss', 25, 5) * 1000) / goldOf(b)).toFixed(0), 'swarm', ((measure(b, 'swarm', 12, 4) * 1000) / goldOf(b)).toFixed(0)); }
}
