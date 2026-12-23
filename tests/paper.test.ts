// The damage the Forge promises against one big enemy (refreshDps) and what a fight gives: the sets the search found best for each weapon,
// at the distance the paper reckons with. A Juggernaut without armour stands still for half a minute (tools/balance/paper.mts shows many more).
import { test } from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env, { RUNES2: '1', NAKED: '1' });
const { fight, mk, place } = await import('../tools/balance/breaker.mts');
const { compileRecipe, settle, refreshDps, halfway } = await import('../src/sim/recipe');
const { SPEC_BY_ID } = await import('../src/sim/specs');
const { PATHS } = await import('../src/sim/paths');
const old = (name: string, f: () => void) => test(name, () => { const was = PATHS.on; PATHS.on = false; try { f(); } finally { PATHS.on = was; } });
type D = import('../src/sim/components').DeliveryId; type M = import('../src/sim/components').ModId;

const compare = (row: string) => {
  const [d, e, mods, specs] = row.split(' ').map((q, k) => (k < 2 ? q : q.split('+'))) as unknown as [D, string, M[], string[]];
  const s = compileRecipe(mk(d, e, mods), 6), plain = s.damage; for (const id of specs) SPEC_BY_ID[id].apply(s); settle(s, plain);
  let at: ReturnType<typeof place> | undefined, m = Math.round(halfway(s.range));
  for (; !at && m > 4; m--) try { at = place(d, 6, m); break; } catch { /* no building ground so far off */ }
  refreshDps(s, d, m);
  let v = 0; for (const seed of [31, 32, 33]) v += fight(at!, mk(d, e, mods), 6, 'boss', specs, s.rate < 0.2 ? 200 : 30, 3, seed) / 3;
  return { paper: s.dpsSingle * s.rampMax, fight: v };
};
const near = (row: string) => { const c = compare(row); assert.ok(Math.abs(c.paper / c.fight - 1) <= 0.25, `${row}: ${c.paper.toFixed(0)} on paper, ${c.fight.toFixed(0)} in a fight`); return c; };

old('with the old paths, the best sets of every weapon do about what the paper says', () => {
  for (const row of ['bolt arcane rapid+return+spinup beltfed+tempest', 'cannon arcane giant+serrated+spinup heavyshot+clustershell', 'mine arcane lingering+rapid+spinup shapedcharge+clustermine',
    'nova fire giant+growing+longshot widepulse+ruin', 'summon fire growing+hex+spinup pack+ruin', 'beam arcane accelerate+hex+rapid lens+tempest', 'arc arcane longshot+overcharge+serrated sharpshooter+tempest',
    'meteor arcane lingering+rapid+spinup starfall+crater', 'harpoon fire hex+longshot+overcharge sharpshooter+ruin']) near(row);
});
old('and the paper puts two paths in the right order', () => {
  for (const [better, worse] of [['mine arcane longshot+serrated+spinup sharpshooter+clustermine', 'mine arcane longshot+serrated+spinup shapedcharge+tempest'], ['cannon arcane giant+longshot+orbit heavyshot+clustershell', 'cannon arcane giant+longshot+orbit sharpshooter+clustershell'],
    ['meteor arcane lingering+rapid+spinup starfall+crater', 'meteor arcane lingering+rapid+spinup sharpshooter+crater']]) {
    const a = compare(better), b = compare(worse); assert.ok(a.paper > b.paper && a.fight > b.fight * 0.97, `${better} ${a.paper.toFixed(0)}/${a.fight.toFixed(0)}, ${worse} ${b.paper.toFixed(0)}/${b.fight.toFixed(0)}`);
  }
});
test('a new path that changes the damage a lot shows it on the sheet', () => {
  if (!PATHS.on) return;
  for (const row of ['bolt arcane rapid steelstorm', 'cannon arcane giant clustershell', 'cannon arcane giant siegebreaker', 'beam arcane accelerate lens', 'beam arcane accelerate solarlance', 'arc arcane longshot thunderhead', 'mine arcane rapid shapedcharge',
    'mine arcane rapid clustermine', 'meteor arcane rapid extinction', 'harpoon fire longshot ' + Object.values(SPEC_BY_ID).find((x) => x.name === 'Barbs')!.id, 'bolt arcane rapid ruin', 'arc arcane longshot ruin']) {
    const c = compare(row), k = c.fight / c.paper; assert.ok(k > 0.65 && k < 1.4, `${row}: ${c.paper.toFixed(0)} on the sheet, ${c.fight.toFixed(0)} in a fight`);
  }
});
