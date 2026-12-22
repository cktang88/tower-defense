// The opening, before any parts: which bare tower holds waves 1 to 4 on the starting purse?
// Real waves at real prices; whatever the kit's one tower costs, as many as the money buys, upgrades never bought.
//   node --import tsx tools/balance/opening.mts [seeds] [element]      WAVES=7 HERO=0 without the hero
// Runs at the game's own step (src/game/clock.ts, 1/40 s). Tables published before 22 December used 1/20 s, which
// widened piercing shots and starved guns firing faster than 20 a second: do not compare them with new ones.
import { STEP } from '../../src/game/clock';
import { Game } from '../../src/game/game';
import { recipeCost } from '../../src/sim/recipe';
import { ALL_DELIVERIES, type Recipe } from '../../src/sim/components';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem() {}, removeItem() {} };
const seeds = (process.argv[2] || '2,3,5').split(',').map(Number), element = process.argv[3] || 'fire', WAVES = Number(process.env.WAVES || 4);
console.log(`${'bare ' + element}`.padEnd(18), 'gold  towers after wave 1  lives lost by wave 1..' + WAVES);
for (const d of ALL_DELIVERIES) {
  if (d === 'prism') continue;
  const r = { delivery: d, element, mods: [], when: 'none', what: 'nova' } as unknown as Recipe;
  const lost = new Array(WAVES).fill(0); let n1 = 0;
  for (const seed of seeds) {
    const g = new Game();
    g.newRun(seed, { loadout: { master: 'engineer', pacts: [], keepsakes: [] } });
    g.toast = () => {};
    if (process.env.HERO === '0') g.world.heroEnabled = false;
    const w = g.world; w.maxLives = w.lives = 1e6;
    const spots: { x: number; z: number; s: number }[] = [];
    for (let x = -90; x <= 90; x += 3) for (let z = -90; z <= 90; z += 3) {
      if (!g.canPlace(x, z)) continue;
      let s = 0;
      for (const p of g.map.paths) for (let k = 0; k < p.pts.length; k += 6) { const q = (p.pts[k] - x) ** 2 + (p.pts[k + 1] - z) ** 2; if (q < 144 && q > 16) s++; }
      if (s) spots.push({ x, z, s });
    }
    spots.sort((a, b) => b.s - a.s);
    for (let k = 0; k < WAVES; k++) {
      for (;;) { if (w.gold < recipeCost(r)) break; const s = spots.find((q) => g.canPlace(q.x, q.z)); if (!s) break; const t = w.placeTower(r, s.x, s.z); w.gold -= recipeCost(r); t.hp = t.maxHp = 1e9; }
      if (k === 0) n1 += w.towers.length;
      (g.run as any).draft = null; (g.run as any).keystoneOffer = null; g.run.phase = 'build';
      g.startWave();
      for (let t = 0; g.run.phase === 'wave' && t < 300; t += STEP) g.update(STEP);
      lost[k] += 1e6 - w.lives;
    }
  }
  console.log(d.padEnd(18), String(recipeCost(r)).padStart(4), (n1 / seeds.length).toFixed(1).padStart(8), '            ', lost.map((x) => (x / seeds.length).toFixed(0).padStart(5)).join(' '));
}
process.exit(0);
