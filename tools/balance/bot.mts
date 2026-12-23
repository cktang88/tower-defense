// Bot players for balance runs:  node --import tsx tools/balance/bot.mts <seed> <mode> [danger] [layout]
// THE RULE. Two kinds of runs, never mixed:
//   Competent: `synergy-<plan>`, all plans of PLANS in synergy.mts. The only runs that set difficulty, enemy health, prices and
//     pacing. At least six seeds before any claim about who wins. Aim at Danger 0: a good plan wins about 60 to 75%, no plan
//     over 85%, at least four win often, and good combinations go clearly further than good shopping without them (`smart`).
//   Meant to be bad: `synergy-<plan>` of BAD, `spam-...`, `duo-...`, `max`, BAN. They only have to show that they do
//     not last, and why. No number in the game is set by them.
// Whole batches are played by GitHub: change tools/balance/job.json on main (.github/workflows/balance.yml, job.mjs).
//   smart   a good shopper without a plan: the three best different pairings it owns, by paper damage. For comparison only.
//   naive   the best spots, but only the six starter blueprints, no paths and no Keystones worth the name
//   novice  only to see that a first run is friendly: towers beside whichever road, starter blueprints, random draft cards and upgrades
//   mix     a varied player: one tower of each shape it owns, bought and placed with smart's care
//   mono-<element>  naive's play and tower shapes, but every tower carries that one element (unlocked if need be);
//           naive itself is the fire/frost/lightning mix to compare with
//   spam-<delivery>-<element>  one recipe, the best damage it can own, again and again (tools/balance/spammer.mts)
//   duo-<delivery>-<element>-<element>  the same weapon in two elements
//   max, max-2, ...  the same with the pairing that has the best (second best, ...) paper damage per gold
// Env: STRATA=1 switches the Corpse Strata prototype on; PILES=manage torches the hill the undead would raise most from,
// and blows any hill just before it bursts
// Env: HP=1.3 multiplies the horde's hp, SPEED its pace, COUNT its bodies, HEAVIES its ogres, juggernauts and champions (how close to the edge was that run?).
//      BOSS=2 doubles the health of the bosses; a boss wave's line says how far along its road the toughest enemy fell.
//      SANDBAG=3 throws every third wave (a fifth of the lives) to keep Menace down; it should never do better.
//      GIVE=mod:longshot unlocks parts from the start (Longshot + Lance Tip is smart's first choice once it has it).
//      PLACE=bridge builds batteries at the bridges instead of on the best-covered ground.
//      KINDS=arc/lightning,cannon/gravity,beam/arcane with smart: these towers and no others (all crowd weapons against a mix).
//      HARD=cold,dim plays with just these hardships of the Danger ladder (src/game/danger.ts), whatever the step. LIVES=1000 adds lives, so that a bad run goes on and
//      LIVES LOST can be compared (tools/balance/hardships.mts does both).
//      BAN=mod:explosive takes parts away for the whole run (what does this build lean on?).
const store: Record<string,string> = {};
(globalThis as any).localStorage = { getItem:(k:string)=>store[k]??null, setItem:(k:string,v:string)=>{store[k]=v}, removeItem:(k:string)=>{delete store[k]} };
(globalThis as any).performance ??= { now: () => Date.now() };
const { Game } = await import('../../src/game/game');
const { LANE_THEMES } = await import('../../src/sim/waves');
const { PUSH } = await import('../../src/sim/waves'); // trial runs of wave changes: PUSHES=<size> companies, ACTHP=1.2,1.3,1.2 health by act
if (process.env.PUSHES) { PUSH.on = process.env.PUSHES !== '0'; PUSH.size = Number(process.env.PUSHES); }
if (process.env.PUSHSET) Object.assign(PUSH, JSON.parse(process.env.PUSHSET)); // several of them at once
if (process.env.SCOUTS) PUSH.scouts = true; // a few of a kind that gathers, two waves ahead
if (process.env.SPREAD) PUSH.spread = true; // no kind arrives as one block
if (process.env.SECOND) (await import('../../src/game/run')).CARDS.second = true; // a rune card brings a second rune
if (process.env.ACTHP) PUSH.hp = process.env.ACTHP.split(',').map(Number);
const { STEP } = await import('../../src/game/clock'); // the game's own step: at 1/20 s runs came out easier than real play
const price = (r: any): number => g.towerPrice(r);
const seed = Number(process.argv[2] || 1), mode = process.argv[3] || 'naive';
const asc = Number(process.argv[4] || 0);
// optional 4th arg: map layout index (default: the seed's own layout), e.g. `bot.mts 2 smart 0 5`
const layout = process.argv[5] !== undefined ? Number(process.argv[5]) : undefined;
const SAVE = process.env.SAVE, fs = await import('node:fs'); // SAVE=<file>: this player's save, read before the siege and written after it (career.mts)
if (SAVE && fs.existsSync(SAVE)) Object.assign(store, JSON.parse(fs.readFileSync(SAVE, 'utf8')));
const g = new Game();
if (process.env.FRESH) { (await import('../../src/game/stages')).enrol(g.meta, false); const { LEVELS, SIEGE_AFTER, winLevel } = await import('../../src/game/levels'); for (const l of LEVELS.slice(0, SIEGE_AFTER)) winLevel(g.meta, l, 12); } // FRESH=1: a first siege after the four battles before it, tools opening one at a time (use with novice)
for (const part of (process.env.BOUGHT || '').split(',').filter(Boolean)) g.meta.unlocked.push(part); // BOUGHT=mod:giant,mod:hex: runes this player has bought in the Foundry
g.newRun(seed, { danger: asc, ascension: asc, layout, ...(process.env.HARD !== undefined && { hard: process.env.HARD.split(',').filter(Boolean) }) } as object); // ascension: for the older versions of the game this bot also plays
g.toast = () => {};
if (process.env.LIVES) { g.world.maxLives += Number(process.env.LIVES); g.world.lives += Number(process.env.LIVES); }
if (process.env.STRATA) g.world.strata.on = true;
for (const part of (process.env.GIVE || '').split(',').filter(Boolean)) g.run.unlocked.add(part);
for (const part of (process.env.BAN || '').split(',').filter(Boolean)) { g.run.unlocked.delete(part); g.run.banned.push(part); }
if (mode.startsWith('mono-')) {
  const el = mode.slice(5) as any;
  g.run.unlocked.add(`element:${el}`);
  for (const b of g.run.blueprints) b.element = el;
}
const { Spammer } = await import('./spammer.mts');
const { Planner, PLANS, BAD } = mode.startsWith('synergy-') ? await import('./synergy.mts') : ({} as typeof import('./synergy.mts')); // only when needed: this bot also plays older versions of the game (job.mjs, _at)
const plan = mode.startsWith('synergy-') ? new Planner(g, [...PLANS, ...BAD].find((p) => p.id === mode.slice(8))!) : null;
const spam = plan ?? (/^(spam-|duo-|max|smart$|mix$)/.test(mode) ? new Spammer(g, mode) : null);
// DUMP=<name> keeps the save of every wave (<name>-15.json); FROM=<file> goes on from one, so a late act can be tried alone
const { readFileSync, writeFileSync } = await import('node:fs');
if (process.env.FROM) { const s = JSON.parse(readFileSync(process.env.FROM, 'utf8')); Object.assign(store, s.store); if (!g.loadSave()) throw new Error('that save does not load'); if (spam && s.kinds) (spam as any).kinds = s.kinds; }
if (spam instanceof Spammer && process.env.KINDS) { spam.kinds = process.env.KINDS.split(',').map((k) => ({ d: k.split('/')[0], e: k.split('/')[1] })) as typeof spam.kinds; for (const k of spam.kinds) { g.run.unlocked.add(`delivery:${k.d}`); g.run.unlocked.add(`element:${k.e}`); } }
if (spam instanceof Spammer) console.log('KINDS', spam.kinds.map((k) => `${k.d}/${k.e}`).join(' '));
// candidate spots scored by path coverage
const { DELIVERIES } = await import('../../src/sim/components');
type Spot = { x: number; z: number; s: number };
const byReach = new Map<number, Spot[]>();
const spotsFor = (reach: number) => {
  if (!byReach.has(reach)) {
    const out: Spot[] = [];
    for (let x = -90; x <= 90; x += 3) for (let z = -90; z <= 90; z += 3) {
      if (!g.canPlace(x, z)) continue;
      let s = 0;
      for (const p of g.map.paths) for (let k = 0; k < p.pts.length; k += 6) { const d = (p.pts[k]-x)**2 + (p.pts[k+1]-z)**2; if (d < reach * reach && d > 16) s++; }
      if (s > 0) out.push({ x, z, s });
    }
    byReach.set(reach, out.sort((a, b) => b.s - a.s));
  }
  return byReach.get(reach)!;
};
const spots = spotsFor(15);
const { mulberry32 } = await import('../../src/sim/rng');
const dice = mulberry32(seed * 7717 + 5);
if (mode === 'novice') {
  // near a road (within ~9 m), but no idea which spots cover the most of it
  const near = spots.filter((p) => g.map.paths.some((q) => { for (let k = 0; k < q.pts.length; k += 4) if ((q.pts[k] - p.x) ** 2 + (q.pts[k + 1] - p.z) ** 2 < 81) return true; return false; }));
  for (let i = near.length - 1; i > 0; i--) { const j = Math.floor(dice() * (i + 1)); [near[i], near[j]] = [near[j], near[i]]; }
  spots.splice(0, spots.length, ...near);
}
if (process.env.PLACE === 'bridge' && g.map.bridges.length) {
  // batteries at the bridges, where a blast throws foes into the gorge: closest spots first, bridge by bridge
  const d = (p: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(p.x - b.x, p.z - b.z);
  const near = g.map.bridges.map((b) => spots.filter((p) => d(p, b) < 20).sort((p, q) => d(p, b) - d(q, b)));
  const mixed: typeof spots = [];
  for (let k = 0; k < Math.max(...near.map((a) => a.length)); k++) for (const a of near) if (a[k] && !mixed.includes(a[k])) mixed.push(a[k]);
  spots.splice(0, spots.length, ...mixed, ...spots.filter((p) => !mixed.includes(p)));
}
/** beside a road the arrows run along: even a novice sees those (a first siege opens its roads one after another) */
const onRoute = (s: { x: number; z: number }) => g.run.plan.lanes.some((l) => { const q = g.map.paths[l.path].pts; if (l.bodies > l.fliers) for (let k = 0; k < q.length; k += 4) if ((q[k] - s.x) ** 2 + (q[k + 1] - s.z) ** 2 < 81) return true; return false; });
const HP = Number(process.env.HP || 1), SPEED = Number(process.env.SPEED || 1), COUNT = Number(process.env.COUNT || 1), HEAVIES = Number(process.env.HEAVIES || 1), BOSS = Number(process.env.BOSS || 1), LORD = Number(process.env.LORD || 1); // LORD: only the boss of wave 14
if (COUNT !== 1 || HEAVIES !== 1 || BOSS !== 1 || LORD !== 1) {
  const planFor = g.planFor.bind(g);
  g.planFor = (...a: Parameters<typeof planFor>) => {
    const p = planFor(...a);
    for (const q of p.groups) if (q.hpMul) q.hpMul *= BOSS * (p.number === 14 ? LORD : 1); else if (q.kind !== 'boss') { const big = q.kind === 'ogre' || q.kind === 'juggernaut' || (q.affix & 1) !== 0, k = big ? HEAVIES : COUNT, n = Math.round(q.count * k); q.interval *= q.count / Math.max(1, n); q.count = n; }
    p.total = p.groups.reduce((x, q) => x + q.count, 0);
    return p;
  };
}
const log: string[] = []; let called = 0;
// lives lost per enemy kind, this wave and over the run
const { ELEMENT_INDEX } = await import('../../src/sim/components');
const { ENEMY_TYPES } = await import('../../src/sim/enemies');
let lost: Record<string, number> = {};
const lostAll: Record<string, number> = {};
{
  const w = g.world as any, leak = w.leak.bind(w);
  w.leak = (i: number) => { const k = ENEMY_TYPES[w.eType[i]].kind, b = w.lives; leak(i); lost[k] = (lost[k] ?? 0) + b - w.lives; lostAll[k] = (lostAll[k] ?? 0) + b - w.lives; };
}
/** up to three barricades across the road the most towers see, once there is gold to spare */
function walls() {
  const w = g.world, r = g.run, lane = r.plan.lanes.find((q) => q.main)?.path ?? 0, pts = g.map.paths[lane].pts, n = pts.length / 2;
  const at: { x: number; z: number; s: number }[] = [];
  for (let k = Math.floor(n * 0.2); k < n * 0.9; k += 2) { const x = pts[k * 2], z = pts[k * 2 + 1]; at.push({ x, z, s: w.towers.filter((t) => { const q = Math.hypot(t.x - x, t.z - z); return q > 7 && q < w.effectiveRange(t); }).length }); }
  at.sort((a, b) => b.s - a.s);
  for (const p of at.slice(0, 40)) { if (w.barricades.length >= 3 || g.barricadeCost() * 6 > w.gold) break; g.placeBarricade(p.x, p.z); }
}
/** a power on the thickest crowd, once the mana is there and the crowd is worth it or already near the gate */
function cast() {
  const w = g.world as any, r = g.run;
  for (const a of g.abilities) {
    if (r.mana < a.cost) continue;
    let best = { m: 0, x: 0, z: 0 };
    for (let i = 0; i < w.eCount; i += 5) if (w.eAlive[i] && w.ePath[i] >= 0) { const far = w.eS[i] / g.map.paths[w.ePath[i]].length; if (far < 0.45) continue; const m = w.near(w.eX[i], w.eZ[i], a.radius).length * (far > 0.8 ? 3 : 1); if (m > best.m) best = { m, x: w.eX[i], z: w.eZ[i] }; }
    if (best.m >= 40) { g.castAbility(a, best.x, best.z); return; }
  }
}
const mids: string[] = []; if (SAVE) { const own = (): string[] => { const p = (g.meta as any).prog; return [...p.parts, ...p.keystones, ...p.masters, ...p.rules]; }, had = new Set(own()), done = g.update.bind(g); g.update = (dt: number) => { const n = g.run.phase; done(dt); if (n === 'wave' && g.run.phase !== 'wave' && !g.run.recap) for (const k of own()) if (!had.has(k)) { had.add(k); mids.push(`${k} (after wave ${g.run.wave})`); } }; }
let steps = 0;
const heavies = plan ? (await import('./heavies.mts')).watchHeavies(g.world) : null; // what brings down Warlords and Juggernauts
const from = g.run.wave;
while (steps++ < 5e6) {
  const r = g.run;
  if (process.env.WAVES && r.phase !== 'wave' && r.wave >= from + Number(process.env.WAVES)) break; // so many waves and no more
  if (r.phase === 'victory' || r.phase === 'defeat') break;
  if (spam && r.phase === 'build' && r.keystoneOffer) { spam.keystone(); continue; }
  if (spam && r.phase === 'draft') { spam.draft(); continue; }
  if (r.phase === 'build' && (r as any).keystoneOffer) { (g as any).chooseKeystone(0); continue; }
  if (r.phase === 'draft' && mode === 'novice') { g.chooseDraft(Math.floor(dice() * r.draft!.length)); continue; }
  if (r.phase === 'draft') { const d = r.draft!; let i = d.findIndex(c => c.kind === 'relic'); if (i < 0) i = d.findIndex(c => c.kind === 'gold'); g.chooseDraft(Math.max(0, i)); continue; }
  if (r.phase === 'build') {
    // spend
    if (spam) spam.build((d) => spotsFor(Math.min(15, DELIVERIES[d].range * 0.9)));
    for (let guard = 0; guard < 50 && !spam; guard++) {
      // a Prism only bends other towers' shots, and no bot draws routes: as a first buy it is a run with no guns
      const bps = r.blueprints.filter(b => g.recipeUnlocked(b) && b.delivery !== 'prism');
      const affordable = bps.filter((b) => price(b) <= g.world.gold).sort((a, b) => price(b) - price(a));
      const bp = bps[(g.world.towers.length) % bps.length];
      const cost = price(bp);
      const lowest = mode === 'novice' ? g.world.towers[Math.floor(dice() * g.world.towers.length)] : [...g.world.towers].sort((a, b) => a.level - b.level)[0];
      const wantTower = g.world.towers.length < 4 + r.wave * 0.6 || !lowest || g.levelCost(lowest) > cost * 1.5;
      if (wantTower && g.world.gold >= cost) {
        const sp = (mode === 'novice' ? spots.find((s) => onRoute(s) && g.canPlace(s.x, s.z)) : undefined) ?? spots.find(s => g.canPlace(s.x, s.z)); if (!sp) break;
        g.placeTower(bp, sp.x, sp.z);
      } else if (lowest && g.world.gold >= g.levelCost(lowest) && lowest.level < 10) g.buyLevel(lowest.id);
      else break;
    }
    let livesBefore = g.world.lives; lost = {};
    if (process.env.PILES === 'manage') { // the torch goes to the undead road whose hill would raise the most
      const S = g.world.strata, n = (h: { path: number }) => { const l = g.run.plan.lanes[h.path]; return l && l.theme && LANE_THEMES[l.theme].cls === 'undead' ? S.willRaise(h.path, g.nextWaveNumber, l.bodies - l.fliers) * 100 : 0; };
      const h = S.hills().sort((a, b) => n(b) + b.h - n(a) - a.h)[0]; if (h && n(h) > 0) S.torch(h.path);
    }
    const tools = !!plan || mode === 'smart' || !!process.env.TOOLS; // a careful player uses the walls and powers too
    if (tools) walls();
    g.startWave();
    if (process.env.DUMP) writeFileSync(`${process.env.DUMP}-${r.wave}.json`, JSON.stringify({ store, kinds: (spam as any)?.kinds }));
    g.world.diff.hp *= HP; g.world.diff.speed *= SPEED;
    let t = 0;
    let sulk = !!process.env.SANDBAG && g.run.wave > 7 && g.run.wave % Number(process.env.SANDBAG) === 0 && !g.run.plan.boss;
    // tension gauge: the furthest any walker got along its road (1 = at the gate), sampled every 0.5 s
    let bossAt = -1, bossHp = 0, bossMax = 0; // how far the boss of a boss wave got before it fell
    let peak = 0;
    let reach = 0, tick = 0, arrived = 0, last = 0, who = ''; // when the last enemy had come, when the last ones began to run, and who was in it
    while (g.run.phase === 'wave' && t < 900) {
      // SANDBAG: hold fire until the wave has cost a fifth of the Heart, to talk the Menace down
      if (sulk) { const lost = livesBefore - g.world.lives >= g.world.maxLives * 0.2 || t > 200; for (const w of g.world.towers) w.disabled = lost ? 0 : 1; if (lost) sulk = false; }
      if (tools && tick % 40 === 0) cast();
      // EARLY=always calls the next wave as soon as the last enemy has arrived, EARLY=turn once a tenth of them is left and no cards are owed, so every
      // second wave ends in a break; what it owns is spent first
      if (plan && process.env.EARLY && tick % 40 === 0 && g.canCallEarly()) { peak = Math.max(peak, g.world.aliveCount); if (process.env.EARLY === 'always' || (!g.run.owed.length && g.world.aliveCount <= peak * 0.1)) {
        const w = g.world, L = Object.entries(lost);
        log.push(` w${g.run.wave} towers=${w.towers.length} lvl=${(w.towers.reduce((a, q) => a + q.level, 0) / Math.max(1, w.towers.length)).toFixed(1)} gold=${Math.round(w.gold)} lives ${livesBefore}->${w.lives} max=${w.maxLives} menace=${g.run.menace} reach=${reach.toFixed(2)} t=${t.toFixed(0)}s called${L.length ? ' LOST ' + L.map(([k, v]) => `${k}:${v}`).join(' ') : ''}`);
        plan.build(); g.callEarly(); called++; peak = 0; t = 0; reach = 0; arrived = 0; last = 0; livesBefore = w.lives; lost = {};
      } }
      g.update(STEP); t += STEP;
      if (process.env.PILES === 'manage') for (const d of g.world.strata.dams) if (d.held >= 5 && d.t > d.hold * 0.85) { const h = g.world.strata.hills(d.path).find((q) => q.k0 <= d.k && q.k1 >= d.k); if (h) g.world.strata.blow(h); break; }
      g.world.drain(); // nobody draws here: undrained events of a whole run were ~700 MB
      if (!arrived && !(g.world as any).spawnQueue.length) arrived = t;
      if (!last && g.world.run > 0) { last = t; const w = g.world as any, c: Record<string, number> = {}; for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) { const k = ENEMY_TYPES[w.eType[i]].kind; c[k] = (c[k] ?? 0) + 1; } who = Object.entries(c).map(([k, n]) => `${k}:${n}`).join(','); }
      if (process.env.TAIL && tick % 400 === 0) { // every 10 s: who is left, how far along, and what holds them
        const w = g.world as any, k: Record<string, number> = {}; let n = 0, far = 0, ice = 0, stun = 0, air = 0, chill = 0, wall = 0, still = 0;
        for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) { n++; const id = ENEMY_TYPES[w.eType[i]].kind; k[id] = (k[id] ?? 0) + 1; if (w.ePath[i] >= 0) far += w.eS[i] / g.map.paths[w.ePath[i]].length; ice += Number(w.eFrozen[i] > 0); stun += Number(w.eStun[i] > 0); air += Number(w.eAir[i] > 0); chill += w.eChill[i]; still += Number(Math.hypot(w.eVx[i], w.eVz[i]) < 0.8); wall += Number(w.barricades.some((b: any) => (b.x - w.eX[i]) ** 2 + (b.z - w.eZ[i]) ** 2 < 25)); }
        if (n) console.log(`  w${g.run.wave} ${t.toFixed(0)}s n=${n} run=${w.run.toFixed(2)} along=${(far / n).toFixed(2)} still=${still} frozen=${ice} stunned=${stun} flying=${air} chill=${(chill / n).toFixed(1)} atwall=${wall} walls=${w.barricades.length} ${JSON.stringify(k)}`);
      }
      if (++tick % 20 === 0) { const w = g.world as any; for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && w.ePath[i] >= 0) { reach = Math.max(reach, w.eS[i] / g.map.paths[w.ePath[i]].length); if (g.run.plan.boss && w.eMaxHp[i] >= bossMax) { bossMax = w.eMaxHp[i]; bossAt = w.eS[i] / g.map.paths[w.ePath[i]].length; bossHp = w.eHp[i]; } } }
    }
    if (heavies) { // how far each kind got, in % of its way: kind:how many:mean:through the gate
      const L = g.world.led as any, k = L.waves.at(-1)?.wave === g.run.wave ? L.waves.at(-1).kinds : L.fates();
      console.log(`KINDS ${g.run.wave} ${(k ?? []).map((q: number[]) => `${ENEMY_TYPES[q[0]].kind}:${q[1]}:${q[2]}:${q[3]}`).join(' ')}`);
    }
    const rl=(g.run.relics||[]).join('/');log.push(`${rl} w${g.run.wave} towers=${g.world.towers.length} lvl=${(g.world.towers.reduce((a,t)=>a+t.level,0)/Math.max(1,g.world.towers.length)).toFixed(1)} gold=${Math.round(g.world.gold)} lives ${livesBefore}->${g.world.lives} max=${g.world.maxLives} menace=${g.run.menace} leaked=${g.world.stats.leaked} ${bossMax ? `BOSS ${Math.round(bossMax)} fell at ${bossAt.toFixed(2)} (${Math.round(bossHp)} left) ` : ''}reach=${reach.toFixed(2)} t=${t.toFixed(0)}s arrived=${arrived.toFixed(0)} last=${last.toFixed(0)}(${who}) kills=${g.world.stats.kills}${Object.keys(lost).length ? ' LOST ' + Object.entries(lost).map(([k, v]) => `${k}:${v}`).join(' ') : ''}`);
    if (process.env.TELL) {
      const w = g.world, L = Object.entries(lost).sort((a, b) => b[1] - a[1]);
      console.log(`TELL Owns after wave ${g.run.wave}: ${[...g.run.unlocked].filter((k) => k.startsWith('mod:')).map((k) => k.slice(4)).join(',')}`);
      console.log(`TELL --- Wave ${g.run.wave} (${Math.round(t)} s): ${Math.max(0, w.lives)} of ${w.maxLives} lives left${L.length ? `, lost to ${L.map(([k, v]) => `${k} ${v}`).join(', ')}` : ', none lost'}; the front came ${Math.round(100 * Math.min(1, reach))}% of the way. ${Math.round(w.gold)} gold. Towers: ${[...w.towers].sort((a, b) => b.damageDealt - a.damageDealt).map((q) => `${q.recipe.element} ${q.recipe.delivery} ${q.level}`).join(', ')}.`);
      const n = g.run.plan; console.log(`TELL Sees wave ${n.number} coming: ${Object.entries(n.groups.reduce((o: Record<string, number>, q) => ({ ...o, [q.kind]: (o[q.kind] ?? 0) + q.count }), {})).sort((a, b) => b[1] - a[1]).map(([k, c]) => `${c} ${k}`).join(', ')}.`);
    }
    if (process.env.WHY && log.length) console.log(log.splice(0).join('\n'));
    if (t >= 900) { const w=g.world as any; log.push('TIMEOUT queue='+w.spawnQueue.length+' alive='+w.aliveCount); 
      for (let i=0;i<w.eCount;i++) if (w.eAlive[i]) log.push(`  #${i} type=${w.eType[i]} x=${w.eX[i].toFixed(1)} y=${w.eY[i].toFixed(1)} z=${w.eZ[i].toFixed(1)} hp=${w.eHp[i].toFixed(0)}/${w.eMaxHp[i].toFixed(0)} air=${w.eAir[i]} buried=${w.eBuried[i]} path=${w.ePath[i]} s=${w.eS[i].toFixed(1)} stun=${w.eStun[i].toFixed(1)} held=${w.eHeld[i].toFixed(1)} dying=${w.eDying[i]} speed=${w.eSpeed[i].toFixed(2)} vy=${w.eVy[i].toFixed(2)}`);
      break; }
  }
}
console.log(log.join('\n'));
{ // where the damage came from: element shares, abyss falls, and the towers that did it
  const w = g.world, tot = Object.values(w.stats.damageByElement).reduce((x, y) => x + y, 0) || 1;
  console.log('LIVES LOST', Object.entries(lostAll).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k}:${v}`).join(' ') || 'none');
  console.log('DAMAGE', Object.entries(w.stats.damageByElement).sort((x, y) => y[1] - x[1]).map(([e, v]) => `${e} ${((100 * v) / tot).toFixed(0)}%`).join(' '), `fell=${w.stats.fellToDeath}/${w.stats.kills}`, `shatters=${w.stats.shatters}`, `triggers=${w.stats.triggers}`, `biggest=${Math.round(w.stats.biggestHit)}`, `drafts=${g.run.relics.join('/')}`);
  const by = new Map<string, [number, number]>();
  for (const t of w.towers) { const k = `${t.recipe.delivery}/${t.recipe.element}[${t.recipe.mods.join(',')}]${t.recipe.when !== 'none' ? `${t.recipe.when}>${t.recipe.what}` : ''}`; const v = by.get(k) ?? [0, 0]; v[0]++; v[1] += (t as any).damageDealt ?? 0; by.set(k, v); }
  for (const [k, [n, d]] of [...by].sort((x, y) => y[1][1] - x[1][1])) console.log('TOWERS', n, k, ((100 * d) / tot).toFixed(0) + '%');
}
if (process.env.STRATA) console.log('STRATA', `bursts=${g.world.strata.bursts} surged=${g.world.strata.surged} biggest=${g.world.strata.biggest} raised=${g.world.strata.raisedN} torched=${g.world.strata.torched} blown=${g.world.strata.blown} (${g.world.strata.blownHits} hit)`);
{ // what a table wants: gold spent, and the three towers that did most
  const w = g.world; let gold = 0; for (const t of w.towers) gold += g.invested(t); const all = w.towers.reduce((n, t) => n + t.damageDealt, 0) || 1;
  console.log('ROW', mode, `seed=${seed} layout=${g.run.layout} asc=${asc} ${g.run.phase === 'victory' ? 'won' : `lost ${g.run.wave}`} lives=${Math.max(0, w.lives)}/${w.maxLives} spent=${gold} idle=${Math.round(w.gold)} towers=${w.towers.length}`, [...w.towers].sort((a, b) => b.damageDealt - a.damageDealt).slice(0, 3).map((t) => `${t.recipe.delivery}/${t.recipe.element}${t.level}[${t.recipe.mods.join(',')}] ${((100 * t.damageDealt) / all).toFixed(0)}%`).join(' + '));
}
if (heavies) console.log(heavies().join('\n'));
if (called) console.log('EARLY', called);
console.log('OWNED', [...g.run.unlocked].filter((k) => k.startsWith('mod:') && !g.run.banned.includes(k)).map((k) => k.slice(4)).join(' '));
console.log('BUILDS', JSON.stringify(g.world.towers.map((t) => ({ d: t.recipe.delivery, e: t.recipe.element, m: t.recipe.mods, t: t.recipe.when === 'none' ? '' : `${t.recipe.when}>${t.recipe.what}`, s: t.specs ?? [], c: t.cores ?? [], l: t.level, dmg: Math.round(t.damageDealt) }))));
{ // what the Goals count, and the Essence of the run
  const d = (g as any).tally(g.run.phase === 'victory'); console.log('GOALS', `gold=${Math.round(d.gold)} damage=${(d.damage / 1e6).toFixed(1)}M keystones=${d.keystones} kills=${d.kills} champions=${d.champions} shatters=${d.shatters} bent=${d.refractions} fell=${d.fell} combos=${d.combos} militia=${d.melee} essence=${g.run.essence}`);
}
if (SAVE) console.log('RECAP', JSON.stringify({ gains: (g.run as any).recap?.gains, mid: mids }));
if (SAVE) fs.writeFileSync(SAVE, JSON.stringify(store));
console.log('RESULT', seed, mode, `layout=${g.run.layout}`, g.run.phase, 'wave', g.run.wave);
