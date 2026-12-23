// A new player's first hour, minute by minute: what is there for the first time, from the empty save to the end of the first siege.
//   node --import tsx tools/balance/hour.mts [seed]      a sloppy beginner plays the four levels and the siege; a break counts as BREAK=20 s
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const { Game } = await import('../../src/game/game');
const { LEVELS, SIEGE_AFTER, winLevel } = await import('../../src/game/levels');
const { STEPS, enrol } = await import('../../src/game/stages');
const { ENEMY_TYPES } = await import('../../src/sim/enemies');
const { STEP } = await import('../../src/game/clock');
const { playLevel } = await import('./levelbot.mts');
const { mulberry32 } = await import('../../src/sim/rng');
const seed = Number(process.argv[2] || 1), BREAK = Number(process.env.BREAK || 20), dice = mulberry32(seed * 31 + 7);
let min = 1; // the title and the first look
const met = new Set<string>(), rows: [number, string, string[]][] = [];
const say = (where: string, xs: string[]) => { const fresh = [...new Set(xs)].filter((x) => !met.has(x)); fresh.forEach((x) => met.add(x)); rows.push([min, where, fresh]); };
const foe = (k: string) => `enemy ${ENEMY_TYPES.find((e) => e.kind === k)?.name ?? k}`;
for (const l of LEVELS.slice(0, SIEGE_AFTER)) {
  const res = playLevel(l, seed);
  l.waves.forEach((w, k) => { say(`${l.name} ${k + 1}`, [...(k ? [] : l.rack.map((r) => `tower ${r.delivery} ${r.element}`)), ...(k ? [] : l.open.map((s) => `tool ${STEPS[s].name}`)), ...(w.gives ?? []).map((s) => `tool ${STEPS[s].name}`), ...w.foes.map((f) => foe(f[0]))]); min += (BREAK + res.seconds / l.waves.length) / 60; });
  say(`${l.name} won`, l.gives.map((s) => `tool ${STEPS[s].name}`)); min += 0.5;
}
const g = new Game(); enrol(g.meta, false); for (const l of LEVELS.slice(0, SIEGE_AFTER)) winLevel(g.meta, l, 12);
g.newRun(seed); g.toast = () => {}; const w = g.world, r = g.run;
const spots: { x: number; z: number; s: number; p: number[] }[] = [];
for (let x = -90; x <= 90; x += 3) for (let z = -90; z <= 90; z += 3) { if (!g.canPlace(x, z)) continue; const p = g.map.paths.map((q) => { let s = 0; for (let k = 0; k < q.pts.length; k += 6) { const d = (q.pts[k] - x) ** 2 + (q.pts[k + 1] - z) ** 2; if (d < 169 && d > 16) s++; } return s; }); const s = p.reduce((a, b) => a + b, 0); if (s) spots.push({ x, z, s, p }); }
spots.sort((a, b) => b.s - a.s);
let guard = 0, said: string[];
const now = () => [...new Set([...(prog().steps as string[]).map((s) => `tool ${STEPS[s as never]?.name ?? s}`), ...r.blueprints.map((b) => `tower ${b.delivery} ${b.element}`)])];
const prog = () => (g.meta as any).prog ?? Object.values(g.meta).find((v: any) => v?.steps);
while (guard++ < 400 && r.phase !== 'victory' && r.phase !== 'defeat') {
  if (r.phase === 'draft') { const d = r.draft!; say(`reward after ${r.wave}`, ['screen Reward cards', ...d.map((c) => `card kind ${c.kind}`)]); min += 0.3; g.chooseDraft(Math.floor(dice() * d.length)); continue; }
  if ((r as any).keystoneOffer) { say(`keystone after ${r.wave}`, ['screen Keystone choice']); min += 0.3; g.chooseKeystone(0); continue; }
  if ((r as any).crossroads) { say(`crossroads after ${r.wave}`, ['screen Crossroads']); min += 0.3; }
  if (r.phase === 'build') {
    const live = r.plan.lanes.filter((q) => q.bodies > 0).map((q) => q.path);
    for (let k = 0; k < 40; k++) {
      const bps = r.blueprints.filter((b) => g.recipeUnlocked(b) && b.delivery !== 'prism' && b.delivery !== 'harpoon'), bp = bps[w.towers.length % bps.length], low = [...w.towers].sort((a, b) => a.level - b.level)[0];
      if ((w.towers.length < 4 + r.wave * 0.6 || !low) && w.gold >= g.towerPrice(bp)) { const at = spots.filter((s) => live.some((p) => s.p[p] > 0)).find((s) => g.canPlace(s.x, s.z)); if (!at) break; g.placeTower(bp, at.x, at.z); }
      else if (low && low.level < 10 && w.gold >= g.levelCost(low)) g.buyLevel(low.id); else break;
    }
    const n = r.wave + 1, plan = r.plan; said = now();
    say(`siege wave ${n}`, [...said, ...plan.groups.map((q) => foe(q.kind))]);
    g.startWave(); min += BREAK / 60; let t = 0; const from = min; const lines = new Set<string>();
    while (r.phase === 'wave' && t < 900) { g.update(STEP); t += STEP; w.drain(); const f = (g as any).first; if (f && !lines.has(f.id)) { lines.add(f.id); min = from + t / 60; say(`  in wave ${n}`, [`line ${f.id}`]); } }
    min = from + t / 60;
  } else break;
}
say(`siege over: ${r.phase} in wave ${r.wave}`, now());
let last = 0;
for (const [m, where, xs] of rows) if (xs.length) { if (m - last > 5) console.log(`       ${(m - last).toFixed(1)} minutes with nothing new`); last = m; console.log(`${m.toFixed(1).padStart(5)}  ${where.padEnd(24)} ${xs.length > 2 ? '!!' : '  '} ${xs.join(', ')}`); }
