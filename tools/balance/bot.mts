// Bot players for balance runs:  node --import tsx tools/balance/bot.mts <seed> <mode> [ascension] [layout]
//   smart   best spots on the map, evolutions, specs, relic-first drafts
//   naive   the same omniscient spots, levelling and relics as smart, but only the six starter blueprints
//   novice  a first run: towers beside whichever road, starter blueprints, random draft cards and upgrades
//   mono-<element>  naive's play and tower shapes, but every tower carries that one element (unlocked if need be);
//           naive itself is the fire/frost/lightning mix to compare with
// Env: HP=1.3 multiplies the horde's hp (how close to the edge was that run?).
const store: Record<string,string> = {};
(globalThis as any).localStorage = { getItem:(k:string)=>store[k]??null, setItem:(k:string,v:string)=>{store[k]=v}, removeItem:(k:string)=>{delete store[k]} };
(globalThis as any).performance ??= { now: () => Date.now() };
const { Game } = await import('../../src/game/game');
const { recipeCost } = await import('../../src/sim/recipe');
const seed = Number(process.argv[2] || 1), mode = process.argv[3] || 'naive';
const asc = Number(process.argv[4] || 0);
// optional 4th arg: map layout index (default: the seed's own layout), e.g. `bot.mts 2 smart 0 5`
const layout = process.argv[5] !== undefined ? Number(process.argv[5]) : undefined;
const g = new Game(); g.newRun(seed, { ascension: asc, layout });
g.toast = () => {};
if (mode.startsWith('mono-')) {
  const el = mode.slice(5) as any;
  g.run.unlocked.add(`element:${el}`);
  for (const b of g.run.blueprints) b.element = el;
}
// candidate spots scored by path coverage
const spots: { x: number; z: number; s: number }[] = [];
for (let x = -90; x <= 90; x += 3) for (let z = -90; z <= 90; z += 3) {
  if (!g.canPlace(x, z)) continue;
  let s = 0;
  for (const p of g.map.paths) for (let k = 0; k < p.pts.length; k += 6) { const d = (p.pts[k]-x)**2 + (p.pts[k+1]-z)**2; if (d < 15*15 && d > 16) s++; }
  if (s > 0) spots.push({ x, z, s });
}
spots.sort((a, b) => b.s - a.s);
const { mulberry32 } = await import('../../src/sim/rng');
const dice = mulberry32(seed * 7717 + 5);
if (mode === 'novice') {
  // near a road (within ~9 m), but no idea which spots cover the most of it
  const near = spots.filter((p) => g.map.paths.some((q) => { for (let k = 0; k < q.pts.length; k += 4) if ((q.pts[k] - p.x) ** 2 + (q.pts[k + 1] - p.z) ** 2 < 81) return true; return false; }));
  for (let i = near.length - 1; i > 0; i--) { const j = Math.floor(dice() * (i + 1)); [near[i], near[j]] = [near[j], near[i]]; }
  spots.splice(0, spots.length, ...near);
}
const HP = Number(process.env.HP || 1);
const log: string[] = [];
let steps = 0;
while (steps++ < 5e6) {
  const r = g.run;
  if (r.phase === 'victory' || r.phase === 'defeat') break;
  if (r.phase === 'build' && (r as any).keystoneOffer) { (g as any).chooseKeystone(0); continue; }
  if (r.phase === 'draft' && mode === 'smart') {
    const d = r.draft!;
    const score = (c: any) => c.kind === 'relic' ? 3 : c.kind === 'part' ? 2.5 : c.kind === 'event' ? (c.id === 'tithe' || c.id === 'bounty' ? 2.8 : 0) : c.kind === 'gold' ? 1 : 0.5;
    let best = 0; d.forEach((c, i) => { if (score(c) > score(d[best])) best = i; });
    g.chooseDraft(best); continue;
  }
  if (r.phase === 'draft' && mode === 'novice') { g.chooseDraft(Math.floor(dice() * r.draft!.length)); continue; }
  if (r.phase === 'draft') { const d = r.draft!; let i = d.findIndex(c => c.kind === 'relic'); if (i < 0) i = d.findIndex(c => c.kind === 'gold'); g.chooseDraft(Math.max(0, i)); continue; }
  if (r.phase === 'build' && mode === 'smart') {
    // upgrade blueprints to the best unlocked evolution recipes
    const evo = [
      { delivery: 'cannon', element: 'fire', mods: ['split', 'split', 'explosive'], when: 'hit', what: 'recast' },
      { delivery: 'bolt', element: 'lightning', mods: ['chain', 'rapid', 'bounce'], when: 'kill', what: 'chain' },
      { delivery: 'bolt', element: 'gravity', mods: ['vortex', 'rapid'], when: 'kill', what: 'singularity' },
      { delivery: 'nova', element: 'frost', mods: ['shatter', 'explosive'], when: 'shatter', what: 'nova' },
      { delivery: 'beam', element: 'arcane', mods: ['orbit', 'multishot'], when: 'crit', what: 'shards' },
      { delivery: 'arc', element: 'lightning', mods: ['multishot', 'chain'], when: 'hit', what: 'chain' },
      { delivery: 'cannon', element: 'fire', mods: ['split', 'multishot', 'explosive'], when: 'none', what: 'nova' },
      { delivery: 'bolt', element: 'fire', mods: ['split', 'rapid', 'explosive'], when: 'kill', what: 'nova' },
    ] as any[];
    let k = 0;
    for (const e of evo) if (g.recipeUnlocked(e) && k < 4) { if (e.mods.length <= 3) r.blueprints[k++] = e; }
    for (const t of g.world.towers) {
      const tier = (await import('../../src/sim/specs')).pendingSpecTier(t.level, t.specs);
      if (tier >= 0) g.chooseSpec(t.id, ['barrage', 'tempest', 'cataclysm'][tier]);
    }
    const top = [...g.world.towers].sort((a, b) => b.level - a.level);
    for (const [id, n] of Object.entries(r.cores)) for (let c = 0; c < (n as number); c++) { const t = top.find((t) => (t.cores?.length ?? 0) < 2); if (t) g.socketCore(t.id, id); }
  }
  if (r.phase === 'build') {
    // spend
    for (let guard = 0; guard < 50; guard++) {
      const bps = r.blueprints.filter(b => g.recipeUnlocked(b));
      const affordable = bps.filter((b) => recipeCost(b) <= g.world.gold).sort((a, b) => recipeCost(b) - recipeCost(a));
      const bp = mode === 'smart' ? (affordable[0] ?? bps[0]) : bps[(g.world.towers.length) % bps.length];
      const cost = recipeCost(bp);
      const lowest = mode === 'novice' ? g.world.towers[Math.floor(dice() * g.world.towers.length)] : [...g.world.towers].sort((a, b) => a.level - b.level)[0];
      const wantTower = g.world.towers.length < 4 + r.wave * 0.6 || !lowest || g.levelCost(lowest) > cost * 1.5;
      if (wantTower && g.world.gold >= cost) {
        const sp = spots.find(s => g.canPlace(s.x, s.z)); if (!sp) break;
        g.placeTower(bp, sp.x, sp.z);
      } else if (lowest && g.world.gold >= g.levelCost(lowest) && lowest.level < 10) g.buyLevel(lowest.id);
      else break;
    }
    const livesBefore = g.world.lives;
    g.startWave();
    if (HP !== 1) { g.world.diff.hp *= HP; }
    let t = 0;
    // tension gauge: the furthest any walker got along its road (1 = at the gate), sampled every 0.5 s
    let reach = 0, tick = 0;
    while (g.run.phase === 'wave' && t < 900) {
      g.update(0.05); t += 0.05;
      if (++tick % 10 === 0) { const w = g.world as any; for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && w.ePath[i] >= 0) reach = Math.max(reach, w.eS[i] / g.map.paths[w.ePath[i]].length); }
    }
    const rl=(g.run.relics||[]).join('/');log.push(`${rl} w${g.run.wave} towers=${g.world.towers.length} lvl=${(g.world.towers.reduce((a,t)=>a+t.level,0)/Math.max(1,g.world.towers.length)).toFixed(1)} gold=${Math.round(g.world.gold)} lives ${livesBefore}->${g.world.lives} max=${g.world.maxLives} leaked=${g.world.stats.leaked} reach=${reach.toFixed(2)} t=${t.toFixed(0)}s kills=${g.world.stats.kills}`);
    if (t >= 900) { const w=g.world as any; log.push('TIMEOUT queue='+w.spawnQueue.length+' alive='+w.aliveCount); 
      for (let i=0;i<w.eCount;i++) if (w.eAlive[i]) log.push(`  #${i} type=${w.eType[i]} x=${w.eX[i].toFixed(1)} y=${w.eY[i].toFixed(1)} z=${w.eZ[i].toFixed(1)} hp=${w.eHp[i].toFixed(0)}/${w.eMaxHp[i].toFixed(0)} air=${w.eAir[i]} buried=${w.eBuried[i]} path=${w.ePath[i]} s=${w.eS[i].toFixed(1)} stun=${w.eStun[i].toFixed(1)} held=${w.eHeld[i].toFixed(1)} dying=${w.eDying[i]} speed=${w.eSpeed[i].toFixed(2)} vy=${w.eVy[i].toFixed(2)}`);
      break; }
  }
}
console.log(log.join('\n'));
console.log('RESULT', seed, mode, `layout=${g.run.layout}`, g.run.phase, 'wave', g.run.wave);
