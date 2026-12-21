const store: Record<string,string> = {};
(globalThis as any).localStorage = { getItem:(k:string)=>store[k]??null, setItem:(k:string,v:string)=>{store[k]=v}, removeItem:(k:string)=>{delete store[k]} };
(globalThis as any).performance ??= { now: () => Date.now() };
const { Game } = await import('/home/user/tower-defense/src/game/game');
const { recipeCost } = await import('/home/user/tower-defense/src/sim/recipe');
const seed = Number(process.argv[2] || 1), mode = process.argv[3] || 'naive';
const g = new Game(); g.newRun(seed);
g.toast = () => {};
// candidate spots scored by path coverage
const spots: { x: number; z: number; s: number }[] = [];
for (let x = -90; x <= 90; x += 3) for (let z = -90; z <= 90; z += 3) {
  if (!g.canPlace(x, z)) continue;
  let s = 0;
  for (const p of g.map.paths) for (let k = 0; k < p.pts.length; k += 6) { const d = (p.pts[k]-x)**2 + (p.pts[k+1]-z)**2; if (d < 15*15 && d > 16) s++; }
  if (s > 0) spots.push({ x, z, s });
}
spots.sort((a, b) => b.s - a.s);
const log: string[] = [];
let steps = 0;
while (steps++ < 5e6) {
  const r = g.run;
  if (r.phase === 'victory' || r.phase === 'defeat') break;
  if (r.phase === 'draft') { const d = r.draft!; let i = d.findIndex(c => c.kind === 'relic'); if (i < 0) i = d.findIndex(c => c.kind === 'gold'); g.chooseDraft(Math.max(0, i)); continue; }
  if (r.phase === 'build') {
    // spend
    for (let guard = 0; guard < 50; guard++) {
      const bps = r.blueprints.filter(b => g.recipeUnlocked(b));
      const bp = bps[(g.world.towers.length) % bps.length];
      const cost = recipeCost(bp);
      const lowest = [...g.world.towers].sort((a, b) => a.level - b.level)[0];
      const wantTower = g.world.towers.length < 4 + r.wave * (mode === 'naive' ? 0.6 : 1) || !lowest || g.levelCost(lowest) > cost * 1.5;
      if (wantTower && g.world.gold >= cost) {
        const sp = spots.find(s => g.canPlace(s.x, s.z)); if (!sp) break;
        g.placeTower(bp, sp.x, sp.z);
      } else if (lowest && g.world.gold >= g.levelCost(lowest) && lowest.level < 10) g.buyLevel(lowest.id);
      else break;
    }
    const livesBefore = g.world.lives;
    g.startWave();
    let t = 0;
    while (g.run.phase === 'wave' && t < 900) { g.update(0.05); t += 0.05; }
    const rl=(g.run.relics||[]).join('/');log.push(`${rl} w${g.run.wave} towers=${g.world.towers.length} lvl=${(g.world.towers.reduce((a,t)=>a+t.level,0)/Math.max(1,g.world.towers.length)).toFixed(1)} gold=${Math.round(g.world.gold)} lives ${livesBefore}->${g.world.lives} t=${t.toFixed(0)}s kills=${g.world.stats.kills}`);
    if (t >= 900) { const w=g.world as any; log.push('TIMEOUT queue='+w.spawnQueue.length+' alive='+w.aliveCount); 
      for (let i=0;i<w.eCount;i++) if (w.eAlive[i]) log.push(`  #${i} type=${w.eType[i]} x=${w.eX[i].toFixed(1)} y=${w.eY[i].toFixed(1)} z=${w.eZ[i].toFixed(1)} hp=${w.eHp[i].toFixed(0)}/${w.eMaxHp[i].toFixed(0)} air=${w.eAir[i]} buried=${w.eBuried[i]} path=${w.ePath[i]} s=${w.eS[i].toFixed(1)} stun=${w.eStun[i].toFixed(1)} held=${w.eHeld[i].toFixed(1)} dying=${w.eDying[i]} speed=${w.eSpeed[i].toFixed(2)} vy=${w.eVy[i].toFixed(2)}`);
      break; }
  }
}
console.log(log.join('\n'));
console.log('RESULT', seed, mode, g.run.phase, 'wave', g.run.wave);
