// How the opening levels hold up. node --import tsx tools/balance/levels.mts [id|all] [seeds] [health factors, e.g. 1,1.5,2]
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } }; // eslint-disable-line @typescript-eslint/no-explicit-any
const { playLevel, LEVELS } = await import('./levelbot.mts');
const [which = 'all', seeds = '3', hps = '1'] = process.argv.slice(2);
for (const l of LEVELS) {
  if (which !== 'all' && !which.split(',').includes(l.id)) continue;
  if (process.env.PLANS) { // different ways to play it: PLANS='orb+rime=cannon:fire,bolt:frost;mono=bolt:fire/barricade,militia'  (name=towers/steps not used)
    for (const p of process.env.PLANS.split(';')) { const [name, rest] = p.split('='), [rack, no] = rest.split('/'), all = Array.from({ length: +seeds }, (_, k) => playLevel(l, k + 1, { tool: true, hp: +hps.split(',')[0], ...(rack ? { rack: rack.split(',') } : {}), no: no?.split(',') })); console.log(`${l.id} ${name.padEnd(14)} won ${all.filter((q) => q.win).length}/${seeds}, lives ${all.map((q) => q.after.join('>')).join('  ')}`); if (process.env.T) for (const q of all) console.log('   ', q.note); }
    continue;
  }
  for (const hp of hps.split(',').map(Number)) for (const tool of [true, false]) {
    const all = Array.from({ length: +seeds }, (_, k) => playLevel(l, k + 1, { tool, hp }));
    console.log(`${l.name.padEnd(16)} x${hp} ${tool ? 'with   ' : 'without'} won ${all.filter((q) => q.win).length}/${seeds}, lives ${all.map((q) => q.after.join('>')).join('  ')}, ${Math.round(all.reduce((s, q) => s + q.seconds, 0) / all.length)} s`);
    if (process.env.T) for (const q of all) console.log('   ', q.note);
  }
}
