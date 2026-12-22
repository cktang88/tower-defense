// What brings down the heavy enemies of a run: every blow a Warlord or a Juggernaut takes, by the weapon it came from, with bursting ice on its own.
import type { World } from '../../src/sim/world';
import { ENEMY_TYPES } from '../../src/sim/enemies';

export function watchHeavies(world: World) {
  const w = world as any, by: Record<string, Map<string, number>> = { boss: new Map(), juggernaut: new Map() }, top: Record<string, { share: number; what: string; wave: number }> = {};
  const fights = new Map<number, { kind: string; wave: number; from: number; to: number; dead: boolean }>(); // from the first blow to the last
  let ice = 0; const hurt = w.hurt.bind(w), burst = w.shatterStatue.bind(w);
  w.shatterStatue = (...a: unknown[]) => { ice++; try { return burst(...a); } finally { ice--; } };
  w.hurt = (i: number, amount: number, element: string, id: number, ...rest: unknown[]) => {
    const kind = ENEMY_TYPES[w.eType[i]].kind, m = by[kind]; if (!m || !w.eAlive[i]) return hurt(i, amount, element, id, ...rest);
    const full = w.eMaxHp[i], serial = w.eSerial[i], what = ice ? 'ice-burst' : id > 0 ? w.towerById(id)?.recipe.delivery ?? 'sold' : 'other', dealt = hurt(i, amount, element, id, ...rest) as number;
    if (dealt > 0) {
      const f = fights.get(serial) ?? { kind, wave: w.waveNo, from: w.time, to: 0, dead: false }; f.to = w.time; f.dead = !(w.eHp[i] > 0) || !w.eAlive[i]; fights.set(serial, f);
      m.set(what, (m.get(what) ?? 0) + dealt / full); if (dealt / full > (top[kind]?.share ?? 0)) top[kind] = { share: dealt / full, what, wave: w.waveNo }; }
    return dealt;
  };
  return () => [...fights.values()].map((f) => `FIGHT ${f.kind} wave ${f.wave} ${(f.to - f.from).toFixed(0)} s ${f.dead ? 'fell' : 'got away'}`).concat(Object.entries(by).filter(([, m]) => m.size).map(([kind, m]) => {
    const all = [...m.values()].reduce((x, y) => x + y, 0);
    return `HEAVY ${kind} ${[...m].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${((100 * v) / all).toFixed(1)}`).join(' ')} | biggest blow ${(100 * top[kind].share).toFixed(1)}% of its health, ${top[kind].what}, wave ${top[kind].wave}`;
  }));
}
