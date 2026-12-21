// Sim fuzzer: random recipes, placement, levelling, overclock, sell/reforge/graft/mutate mid-wave.
// Checks invariants every few ticks. Usage: node --import tsx tools/fuzz/fuzz.mts [seeds=20] [waves=10] [startSeed=1]
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const { Game } = await import('../../src/game/game');
const { ALL_DELIVERIES, ALL_ELEMENTS, ALL_MODS, ALL_WHEN, ALL_WHAT } = await import('../../src/sim/components');
const { ALL_PART_IDS } = await import('../../src/game/run');
const { mulberry32 } = await import('../../src/sim/rng');
const { MAP_HALF, CHASM_FLOOR } = await import('../../src/sim/map');
const { SPECS, pendingSpecTier } = await import('../../src/sim/specs');
const { CORES } = await import('../../src/sim/cores');
const { ENEMY_TYPES } = await import('../../src/sim/enemies');

const nSeeds = Number(process.argv[2] || 20), nWaves = Number(process.argv[3] || 10), seed0 = Number(process.argv[4] || 1);
const issues = new Map<string, { n: number; ex: string }>();
const report = (k: string, ex: string) => { const e = issues.get(k); if (e) e.n++; else issues.set(k, { n: 1, ex }); };

for (let sd = seed0; sd < seed0 + nSeeds; sd++) {
  const rnd = mulberry32(sd * 99991);
  const g = new Game();
  g.toast = () => {};
  g.newRun(sd + 1, { ascension: Math.floor(rnd() * 4) });
  g.run.unlocked = new Set(ALL_PART_IDS);
  const w = g.world;
  w.gold = 6000;
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
  const randRecipe = () => ({ delivery: pick(ALL_DELIVERIES), element: pick(ALL_ELEMENTS), element2: rnd() < 0.3 ? pick(ALL_ELEMENTS) : undefined, mods: Array.from({ length: Math.floor(rnd() * 5) }, () => pick(ALL_MODS)), when: pick(ALL_WHEN), what: pick(ALL_WHAT) } as any);
  const spots: { x: number; z: number }[] = [];
  for (let x = -90; x <= 90; x += 3) for (let z = -90; z <= 90; z += 3) if (g.canPlace(x, z)) spots.push({ x, z });
  const place = () => { for (let k = 0; k < 20; k++) { const s = pick(spots); if (g.canPlace(s.x, s.z)) { const t = g.placeTower(randRecipe(), s.x, s.z); if (t) return t; } } return null; };
  w.maxLives = w.lives = 100000;
  for (let k = 0; k < 16; k++) { const t = place(); if (t) { t.level = 1 + Math.floor(rnd() * 8); w.recompile(t); } }
  // a few relics
  const { RELICS } = await import('../../src/game/run');
  for (let k = 0; k < 3; k++) { const rel = pick(RELICS); if (!g.run.relics.includes(rel.id)) { g.run.relics.push(rel.id); rel.apply(w); } }
  w.recompileAll();
  const lastS = new Float32Array(20000), lastSerial = new Uint32Array(20000), stuckT = new Float32Array(20000);
  let ticks = 0;
  for (let wave = 0; wave < nWaves && g.run.phase !== 'defeat' && g.run.phase !== 'victory'; wave++) {
    if (g.run.phase === 'draft') g.chooseDraft(0);
    w.gold += 400 + wave * 300;
    if (rnd() < 0.3) g.setGreed(Math.floor(rnd() * 6));
    if (rnd() < 0.5) { const bx = pick(spots); g.placeBarricade(bx.x, bx.z); }
    g.startWave();
    let t = 0;
    while (g.run.phase === 'wave' && t < 600) {
      const before = { gold: w.gold };
      // muzzle-while-disabled check
      const disabledBefore = new Map(w.towers.map((tt) => [tt.id, tt.disabled > 0 || !!tt.wrecked]));
      try { g.update(1 / 20); } catch (e: any) { report('exception: ' + e.message, e.stack.split('\n').slice(0, 4).join(' | ')); break; }
      t += 1 / 20; ticks++;
      const out = w.drain();
      for (const ev of out.events) if (ev.t === 'muzzle' && disabledBefore.get(ev.towerId)) report('muzzle from disabled tower', `tower ${ev.towerId}`);
      // invariants
      let alive = 0;
      for (let i = 0; i < w.eAlive.length; i++) {
        if (!w.eAlive[i]) continue;
        if (i >= w.eCount) report('alive beyond eCount', `i=${i} eCount=${w.eCount}`);
        alive++;
        const fin = Number.isFinite(w.eX[i]) && Number.isFinite(w.eY[i]) && Number.isFinite(w.eZ[i]) && Number.isFinite(w.eHp[i]) && Number.isFinite(w.eVx[i]) && Number.isFinite(w.eVz[i]) && Number.isFinite(w.eS[i]);
        if (!fin) report('NaN enemy', `type=${w.eType[i]} x=${w.eX[i]} hp=${w.eHp[i]} s=${w.eS[i]}`);
        if (Math.abs(w.eX[i]) > MAP_HALF + 1 || Math.abs(w.eZ[i]) > MAP_HALF + 1) report('enemy off map', `type=${w.eType[i]} x=${w.eX[i].toFixed(1)} z=${w.eZ[i].toFixed(1)} air=${w.eAir[i]} path=${w.ePath[i]}`);
        if (w.eY[i] < CHASM_FLOOR) report('alive below chasm floor', `type=${w.eType[i]} y=${w.eY[i].toFixed(1)} air=${w.eAir[i]}`);
        if (w.eHp[i] <= 0 && w.eShield[i] <= 0) report('alive with hp<=0', `type=${w.eType[i]} hp=${w.eHp[i]}`);
        if (lastSerial[i] !== w.eSerial[i]) { lastSerial[i] = w.eSerial[i]; lastS[i] = w.eS[i]; stuckT[i] = 0; }
        else if (w.eS[i] > lastS[i] + 0.3) { lastS[i] = w.eS[i]; stuckT[i] = 0; }
        else if (w.eStun[i] <= 0 && w.eFrozen[i] <= 0 && !w.eAir[i]) {
          stuckT[i] += 1 / 20;
          if (stuckT[i] > 30) { report('stuck enemy >30s', `bridgeDown=${w.bridgeDown.map(b=>b.toFixed(0))} onBridge=${w.bridgeAt(w.eX[i], w.eZ[i])} type=${ENEMY_TYPES[w.eType[i]].kind} path=${w.ePath[i]} s=${w.eS[i].toFixed(1)} x=${w.eX[i].toFixed(1)} z=${w.eZ[i].toFixed(1)} buried=${w.eBuried[i]} barricades=${w.barricades.length} posts=${w.posts.length}`); stuckT[i] = -1e9; }
        }
      }
      if (alive !== w.aliveCount) { report('aliveCount mismatch', `count=${alive} aliveCount=${w.aliveCount}`); (w as any).aliveCount = alive; }
      if (!Number.isFinite(w.gold) || w.gold < 0) report('bad gold', `${w.gold} (before ${before.gold})`);
      if (!Number.isFinite(g.run.mana)) report('bad mana', `${g.run.mana}`);
      if (w.projectiles.length > 6000 + 500) report('projectile pool overflow', `${w.projectiles.length}`);
      if (w.fields.length > 400) report('field overflow', `${w.fields.length}`);
      const fam = w.projectiles.filter((p) => p.active && p.kind === 'familiar').length;
      const fc = (w as any).familiarCount;
      if (fc !== fam) { report('familiarCount drift', `counter=${fc} actual=${fam}`); }
      for (const p of w.projectiles) if (p.active && !(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z))) { report('NaN projectile', `${p.kind} tower ${p.towerId}`); break; }
      for (const tt of w.towers) {
        const s = tt.stats;
        if (![s.damage, s.rate, s.range, s.aoe, s.speed].every(Number.isFinite)) report('NaN tower stats', JSON.stringify(tt.recipe));
        if (!Number.isFinite(tt.heat) || !Number.isFinite(tt.cooldown)) report('NaN tower state', JSON.stringify(tt.recipe));
      }
      // random actions mid-wave
      if (rnd() < 0.01) { const tt = pick(w.towers); if (tt) g.sellTower(tt.id); }
      if (rnd() < 0.01) place();
      if (rnd() < 0.02) { const tt = pick(w.towers); if (tt) g.buyLevel(tt.id); }
      if (rnd() < 0.01) { const tt = pick(w.towers); if (tt) g.toggleOverclock(tt.id); }
      if (rnd() < 0.005) { const tt = pick(w.towers); if (tt) g.reforge(tt.id, randRecipe()); }
      if (rnd() < 0.004 && w.towers.length > 2) { const a = pick(w.towers), b = pick(w.towers); g.graft(a.id, b.id); }
      if (rnd() < 0.003) { const tt = pick(w.towers); if (tt) g.mutate(tt.id); }
      if (rnd() < 0.01) { const tt = pick(w.towers); if (tt) { const tier = pendingSpecTier(tt.level, tt.specs); if (tier >= 0) { const sp = pick(SPECS.filter((s) => s.tier === tier && (!s.delivery || s.delivery === tt.recipe.delivery))); if (sp) g.chooseSpec(tt.id, sp.id); } } }
      if (rnd() < 0.005) { const tt = pick(w.towers); if (tt) { const c = pick(CORES); g.run.cores[c.id] = 1; g.socketCore(tt.id, c.id); } }
      if (rnd() < 0.01) { g.run.mana = 300; const a = pick(g.abilities); const s = pick(spots); g.castAbility(a, s.x, s.z); }
      if (rnd() < 0.003) w.heroShatter();
      if (rnd() < 0.003) w.heroHold();
      if (rnd() < 0.003) { const s = pick(spots); w.commandHero(s.x, s.z); }
      if (rnd() < 0.002) { const wv = g.run.wave; g.callEarly(); if (g.run.wave !== wv) t = 0; }
      if (process.env.COLLAPSE && rnd() < 0.002 && w.bridgeDown.length) w.collapseBridge(Math.floor(rnd() * w.bridgeDown.length));
      if (rnd() < 0.0005 && !w.lastStandUsed) w.lives = Math.ceil(w.maxLives * 0.35);
    }
    if (t >= 600) report('wave timeout', `seed ${sd} wave ${g.run.wave} alive=${w.aliveCount} queue=${w.spawnQueue.length}`);
  }
  console.log(`seed ${sd}: reached wave ${g.run.wave} phase ${g.run.phase} kills ${w.stats.kills} ticks ${ticks}`);
}
console.log('--- issues ---');
for (const [k, v] of issues) console.log(`${k} x${v.n}: ${v.ex}`);
