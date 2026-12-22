// What the golem is worth: one real wave against a fixed set of towers, without him, left alone, and played by hand.
//   node --import tsx tools/balance/golem.mts [waves] [seeds] [modes]      e.g. 3,10,17 1,2,3 off,alone,active
// Env: HP=1.5 multiplies the horde's health (pick it so that some enemies get through without him), HELEM=fire one element.
// Lives lost are counted against an endless Heart, so the last lives never cut a run short.
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem() {}, removeItem() {} };
import { STEP } from '../../src/game/clock';
import { Game } from '../../src/game/game';
import { drive } from './golem-hands';
const waves = (process.argv[2] || '3,10,17').split(',').map(Number), seeds = (process.argv[3] || '1,2,3').split(',').map(Number);
const modes = (process.argv[4] || 'off,alone,active').split(','), HP = (process.env.HP || '1').split(',').map(Number);
const kit = [['bolt', 'fire'], ['cannon', 'frost'], ['arc', 'lightning'], ['cannon', 'fire'], ['bolt', 'lightning']];
waves.forEach((n, wi) => {
  for (const mode of modes) {
    const row = { lost: 0, kills: 0, his: 0, dmg: 0, hisDmg: 0, deaths: 0, held: 0, saved: 0, secs: 0, air: 0, walk: 0, busy: 0 };
    for (const seed of seeds) {
      const g = new Game(); g.newRun(seed, { ascension: 0, loadout: { master: 'engineer', pacts: [], keepsakes: [] } } as any); g.toast = () => {};
      const w = g.world as any; w.heroEnabled = mode !== 'off'; w.maxLives = w.lives = 1e6; w.lastStandUsed = true;
      const spots: { x: number; z: number; s: number }[] = [];
      for (let x = -90; x <= 90; x += 3) for (let z = -90; z <= 90; z += 3) {
        if (!g.canPlace(x, z)) continue;
        let s = 0;
        for (const p of g.map.paths) for (let k = 0; k < p.pts.length; k += 6) { const q = (p.pts[k] - x) ** 2 + (p.pts[k + 1] - z) ** 2; if (q < 225 && q > 16) s++; }
        if (s) spots.push({ x, z, s });
      }
      spots.sort((a, b) => b.s - a.s);
      for (let k = 0; k < Math.round(2 + n * 0.6); k++) {
        const s = spots.find((q) => g.canPlace(q.x, q.z)); if (!s) break;
        const [delivery, element] = kit[k % kit.length];
        const t = w.placeTower({ delivery, element: process.env.HELEM || element, mods: [], when: 'none', what: 'nova' }, s.x, s.z);
        t.level = Math.min(10, 1 + Math.floor(n / 4)); w.recompile(t);
      }
      w.time = n * 70; g.run.wave = n - 1; g.run.phase = 'build'; (g.run as any).plan = g.planFor(n);
      if (w.hero.level !== undefined) for (let l = 1; l < Math.min(10, Math.round(n / 2.5)); l++) { w.hero.level++; w.hero.maxHp *= 1.25; w.hero.hp = w.hero.maxHp; } // about what a full run gives
      const h0 = w.hero.run?.kills ?? w.hero.kills;
      const hurt = w.hurt.bind(w); // his own damage is the arcane damage of tower 0
      w.hurt = (i: number, a: number, el: string, id: number, ...r: any[]) => { const b = w.eHp[i], k = hurt(i, a, el, id, ...r); if (id === 0) row.hisDmg += Math.max(0, b - Math.max(0, w.eHp[i])); return k; };
      const leak = w.leak.bind(w); w.leak = (i: number) => { const b = w.lives, fly = w.ePath[i] < 0; if (process.env.TRACE) console.log(`  t=${g.world.time.toFixed(1)} leak type ${w.eType[i]} affix ${w.eAffix[i]} hp ${(w.eHp[i] / w.eMaxHp[i]).toFixed(2)} speed ${w.eSpeed[i].toFixed(1)} road ${w.ePath[i]}; golem at ${w.hero.x.toFixed(0)},${w.hero.z.toFixed(0)} hp ${w.hero.hp.toFixed(0)} chase ${w.hero.chase} fighting ${w.hero.engaged} cost it ${w.eGolem?.[i].toFixed(0)} m`); leak(i); if (fly) row.air += b - w.lives; };
      g.startWave(); w.diff.hp *= HP[wi % HP.length];
      let t = 0, dead = false;
      while (g.run.phase === 'wave' && t < 240) { if (mode === 'active') drive(w, STEP); g.update(STEP); t += STEP; w.drain(); if (w.hero.walking) row.walk += STEP; if (w.hero.engaged) row.busy += STEP; if (w.hero.respawn > 0 && !dead) row.deaths++; dead = w.hero.respawn > 0; }
      row.lost += 1e6 - w.lives; row.kills += w.stats.kills; row.his += w.hero.run?.kills ?? w.hero.kills - h0; row.dmg += w.stats.damage; row.held += w.hero.run?.held ?? 0; row.saved += w.hero.run?.saved ?? 0; row.secs += t;
    }
    const m = seeds.length, f = (x: number) => (x / m).toFixed(1).padStart(6);
    console.log(`wave ${String(n).padStart(2)} ${mode.padEnd(7)} lives lost ${f(row.lost)} (flyers ${f(row.air)}) | kills ${f(row.kills)} his ${((100 * row.his) / Math.max(1, row.kills)).toFixed(1).padStart(5)}% | his damage ${((100 * row.hisDmg) / Math.max(1, row.dmg)).toFixed(1).padStart(5)}% | fell ${f(row.deaths)} | held ${f(row.held)} saved ${f(row.saved)} | walks ${f(row.walk)} fights ${f(row.busy)} of ${f(row.secs)}s`);
  }
});
process.exit(0);
