// Rune changes on trial (docs/design/runes.md): what each switch does, and that nothing changes while it is off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { World, LIGHTHOUSE } from '../src/sim/world';
import { canBuild, generateMap, pathPoint } from '../src/sim/map';
import { ENEMY_INDEX } from '../src/sim/enemies';
import { compileRecipe } from '../src/sim/recipe';
import { RUNES, WANE, FUSE, BESIDE, MODS, slotsGained, ALL_DELIVERIES, ALL_ELEMENTS, type DeliveryId, type ModId, type Recipe } from '../src/sim/components';
import { INERT } from '../src/sim/inert';
import { cometAngle, ringCentre, ringPoint, RING_COMETS } from '../src/sim/muzzles';

const was = { ...RUNES };
const on = (k: keyof typeof RUNES, f: () => void) => { RUNES[k] = true; try { f(); } finally { RUNES[k] = was[k]; } };
const R = (delivery: DeliveryId, mods: ModId[]): Recipe => ({ delivery, element: 'gold', mods, when: 'none', what: 'nova' });

test('Five slots: levels 4 and 7 open one, and no level more', () => {
  on('slots', () => assert.deepEqual([1, 3, 4, 6, 7, 10].map((l) => compileRecipe(R('bolt', []), l).slots), [3, 3, 4, 4, 5, 5]));
  if (!was.slots) assert.equal(slotsGained(9), 4);
});

/** what `n` enemies in a bunch lose to one tower in some seconds, each apart */
function losses(r: Recipe, n: number, secs = 8): number[] {
  const map = generateMap(3), path = map.paths[0], w = new World(map, 3) as any, p = { x: 0, z: 0, tx: 0, tz: 0 }, mid = 90;
  pathPoint(path, mid, p);
  const t = w.placeTower(r, p.x - p.tz * 6, p.z + p.tx * 6);
  const got = Array<number>(n).fill(0), ids = got.map((_, k) => { const i = w.spawn(ENEMY_INDEX.juggernaut, 0, 0, 1, mid + (k - (n - 1) / 2) * 0.7); w.eMaxHp[i] = 1e6; w.eHp[i] = 1e6 - k; w.eSpeed[i] = 0; w.eArmor[i] = 0; return i; });
  const home = ids.map((i) => [w.eX[i], w.eZ[i], w.eY[i]]);
  for (let k = 0; k < secs * 30; k++) {
    w.tick(1 / 30); w.drain(); t.hp = t.maxHp;
    ids.forEach((i, j) => { got[j] += 1e6 - j - w.eHp[i]; w.eHp[i] = 1e6 - j; w.eX[i] = home[j][0]; w.eZ[i] = home[j][1]; w.eY[i] = home[j][2]; w.eAir[i] = 0; w.eVx[i] = w.eVz[i] = w.eVy[i] = 0; });
  }
  return got;
}
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

test('Volley: a lone enemy takes one of the three shots, whatever the weapon', () => {
  on('volley', () => { for (const d of ['bolt', 'cannon', 'arc', 'mine'] as DeliveryId[]) {
    const bare = sum(losses(R(d, []), 1, 30)), v = sum(losses(R(d, ['multishot']), 1, 30));
    assert.ok(v < 0.85 * bare && v > 0.3 * bare, `${d}: ${v.toFixed(0)} against ${bare.toFixed(0)} without it`);
  } });
});

test('Longshot: one enemy takes the full blast and the others BESIDE of it', () => {
  on('longshot', () => { for (const d of ['cannon', 'nova', 'meteor'] as DeliveryId[]) {
    const g = losses(R(d, ['longshot']), 5, 20).sort((a, b) => b - a);
    assert.ok(g[0] > 0 && g[1] < (BESIDE + 0.15) * g[0], `${d}: ${g.map((x) => x.toFixed(0)).join(' ')}`);
  } });
});

test('The cards tell what the switches do', () => {
  on('volley', () => assert.match(MODS.multishot.blurb, /each at a different enemy/));
  on('longshot', () => assert.match(MODS.longshot.blurb, /Only one enemy takes the full shot/));
  if (!was.volley) assert.doesNotMatch(MODS.multishot.blurb, /different enemy/);
});

/** what an armoured row loses to one tower, with a switch off and on */
const both = <T>(k: keyof typeof RUNES, f: () => T) => { RUNES[k] = false; try { const off = f(); RUNES[k] = true; return [off, f()]; } finally { RUNES[k] = was[k]; } };

test('A Kiln with Longshot spares nobody, and Mitosis there splits on every kill, but only a small pack', () => {
  const hp = (mods: ModId[], health: number, n: number) => { const w = marked(R('summon', mods), 0, n), t = w.towers[0]; for (let i = 0; i < n; i++) { w.eHp[i] = w.eMaxHp[i] = health; w.eSpeed[i] = 0; } let most = 0;
    for (let k = 0; k < 40 * 30; k++) { w.tick(1 / 30); w.drain(); t.hp = t.maxHp; most = Math.max(most, w.familiarCount); } return { dealt: t.damageDealt, most }; };
  on3('longshot', () => { const [few, all] = both('litter', () => hp(['longshot'], 1e6, 14).dealt); assert.ok(all > 2 * few, `${few.toFixed(0)} -> ${all.toFixed(0)}`); });
  on3('mitosis', () => on3('litter', () => { const one = hp([], 1, 60).most, two = hp(['duplicate'], 1, 60).most; assert.ok(two > one && two <= 34, `${one} -> ${two} familiars at once`); }));
});

test('Ricochet: a round bounces before it runs through, and does more to a loose group', () => {
  const play = () => { const w = marked(R('bolt', ['bounce']), 0, 14), t = w.towers[0], at = w.eX.slice(0, 14).map((_: number, i: number) => t.x + ((i % 4) - 1.5) * 6), az = w.eZ.slice(0, 14).map((_: number, i: number) => t.z + 5 + Math.floor(i / 4) * 5);
    let leaps = 0, through = 0; const seen = new Map<any, [number, number]>();
    for (let k = 0; k < 20 * 30; k++) { for (let i = 0; i < 14; i++) { w.eX[i] = at[i]; w.eZ[i] = az[i]; w.eAir[i] = 0; } w.tick(1 / 30); w.drain(); t.hp = t.maxHp;
      for (const p of w.projectiles) { const [b, r] = seen.get(p) ?? [p.bounce, p.pierce]; if (p.age > 0.04 && p.bounce < b) leaps++; if (p.age > 0.04 && p.pierce < r) through++; seen.set(p, [p.bounce, p.pierce]); } }
    return { dealt: t.damageDealt, first: leaps / Math.max(1, leaps + through) }; };
  on3('ricochet', () => { const [was, now] = both('leap', play); assert.ok(now.first > was.first + 0.2, `${was.first.toFixed(2)} -> ${now.first.toFixed(2)} of the passes are bounces`); assert.ok(now.dealt > 1.08 * was.dealt, `${was.dealt.toFixed(0)} -> ${now.dealt.toFixed(0)}`); });
  assert.deepEqual(on3('ricochet', () => both('leap', () => compileRecipe(R('bolt', ['bounce']), 5).skip)), [0.8, 0.85]);
});

test('Detonator, Mitosis and Ricochet do more to a crowd with their switch on', () => {
  for (const [k, m, d] of [['detonator', 'explosive', 'nova'], ['detonator', 'explosive', 'cannon'], ['mitosis', 'duplicate', 'summon'], ['ricochet', 'bounce', 'bolt']] as [keyof typeof RUNES, ModId, DeliveryId][]) {
    const [off, now] = both(k, () => sum(losses(R(d, [m]), 9, 20)));
    assert.ok(now > 1.05 * off, `${m} on ${d}: ${off.toFixed(0)} -> ${now.toFixed(0)}`);
  }
});

const on3 = <T>(k: keyof typeof RUNES, f: () => T): T => { let v: T; on(k, () => { v = f(); }); return v!; };
/** with Longshot on trial, for what only shows there */
const on2 = <T>(f: () => T) => on3('longshot', f);

/** one enemy a tower has hit until it is marked, and the world it stands in */
function marked(r: Recipe, armour = 0, n = 5) {
  const map = generateMap(3), path = map.paths[0], w = new World(map, 3) as any, p = { x: 0, z: 0, tx: 0, tz: 0 };
  pathPoint(path, 90, p); w.placeTower(r, p.x - p.tz * 6, p.z + p.tx * 6);
  for (let k = 0; k < n; k++) { const i = w.spawn(ENEMY_INDEX.juggernaut, 0, 0, 1, 90 + k * 0.7); w.eMaxHp[i] = w.eHp[i] = 1e6; w.eSpeed[i] = 0; w.eArmor[i] = armour; }
  return w;
}

test('Conductor marks, Fracture makes limp, and neither does it with the switch off', () => {
  for (const [k, m, arr] of [['conductor', 'chain', 'eCharge'], ['fracture', 'split', 'eLimp']] as [keyof typeof RUNES, ModId, string][]) {
    const [off, now] = both(k, () => { const w = marked(R('cannon', [m])); let top = 0; for (let j = 0; j < 300; j++) { w.tick(1 / 30); w.drain(); w.towers[0].hp = w.towers[0].maxHp; top = Math.max(top, ...w[arr].slice(0, 5)); } return top; });
    assert.equal(off, 0, m); assert.ok(now > 1.5, `${m}: ${now}`);
  }
});

test('Resonance: neighbours gain 35% and the tower itself loses nothing', () => {
  const [off, now] = both('resonance', () => {
    const map = generateMap(3), w = new World(map, 3) as any, p = { x: 0, z: 0, tx: 0, tz: 0 }; pathPoint(map.paths[0], 90, p);
    const a = w.placeTower(R('bolt', ['resonator']), p.x - p.tz * 6, p.z + p.tx * 6), b = w.placeTower(R('bolt', []), p.x + p.tz * 6, p.z - p.tx * 6);
    w.tick(1 / 30); return b.stats.damage / a.stats.damage;
  });
  assert.ok(Math.abs(off - 1.2 / 0.75) < 0.01 && Math.abs(now - 1.35) < 0.01, `${off} ${now}`);
});

test('Armour: it stops part of a burn, cold cracks it, and critical hits of Arcane pass', () => {
  const armoured = (element: Recipe['element']) => () => { const w = marked({ ...R('cannon', []), element }, 0.7, 1); for (let j = 0; j < 900; j++) { w.tick(1 / 30); w.drain(); w.towers[0].hp = w.towers[0].maxHp; } return 1e6 - w.eHp[0]; };
  const [f0, f1] = both('sear', armoured('fire')), [c0, c1] = both('brittle', armoured('frost')), [a0, a1] = both('gap', armoured('arcane'));
  assert.ok(f1 < 0.8 * f0 && f1 > 0.4 * f0, `fire ${f0} ${f1}`); assert.ok(c1 > 1.3 * c0, `frost ${c0} ${c1}`); assert.ok(a1 > 1.3 * a0, `arcane ${a0} ${a1}`);
});

test('Ransom: a heavy enemy that gold has touched keeps dropping coins', () => {
  const [off, now] = both('ransom', () => { const w = marked(R('cannon', []), 0, 1); w.eMaxHp[0] = w.eHp[0] = 2000; let n = 0; const drop = w.dropCoins.bind(w); w.dropCoins = (...a: any[]) => { n += a[3]; drop(...a); }; for (let j = 0; j < 900; j++) { w.tick(1 / 30); w.drain(); w.towers[0].hp = w.towers[0].maxHp; w.eHp[0] = Math.max(200, w.eHp[0]); } return n; });
  assert.ok(now > off, `${off} ${now}`);
});

test('Ramjet: the same hit lands harder at the end of the range than up close', () => {
  const at = (d: number) => both('ramjet', () => { const w = marked(R('bolt', ['accelerate']), 0, 1), t = w.towers[0]; w.eX[0] = t.x + d * w.effectiveRange(t); w.eZ[0] = t.z; return w.hurt(0, 10, 'gold', t.id, false, 0); })[1];
  const near = at(0), mid = at(0.5) / near, end = at(1) / near; // ratios: gold in the purse adds to every hit
  assert.ok(Math.abs(end - 2.3) < 0.01 && mid < 1.5, `${mid} ${end}`);
});

test('Halo on a Focus Lens burns what comes near the tower, and the beam still holds its mark', () => {
  const [off, now] = both('halo', () => { const w = marked(R('beam', ['orbit']), 0, 3); w.towers[0].targetMode = 'first'; for (let j = 0; j < 240; j++) { w.tick(1 / 30); w.drain(); w.towers[0].hp = w.towers[0].maxHp; } return [0, 1, 2].filter((i) => w.eHp[i] < 1e6).length + (w.towers[0].beamTarget >= 0 ? 10 : 0); });
  assert.ok(now === 13 && off < 10, `${off} ${now}`);
});

test('The ring of light names whom it burns and leaves no bare beams behind', () => {
  on('halo', () => { const w = marked(R('beam', ['orbit']), 0, 5); for (let j = 0; j < 30; j++) { w.tick(1 / 30); w.drain(); } assert.equal(w.towers[0].ringOn.length, 3); assert.equal(w.beams.length, 1); });
});

test('With a Halo every beam starts at a comet of the ring, the one nearest to what it hits', () => {
  on('halo', () => { for (const mods of [['orbit'], ['orbit', 'multishot']] as ModId[][]) { const w = marked(R('beam', mods), 0, 5), t = w.towers[0], seen = new Set<number>(), q = { x: 0, y: 0, z: 0 };
    for (let j = 0; j < 240; j++) { w.tick(1 / 30); w.drain(); t.hp = t.maxHp; const c = ringCentre(t);
      for (const b of w.beams) if (b.src !== 2) {
        const far = Array.from({ length: RING_COMETS }, (_, k) => { ringPoint(t, c, cometAngle(t, k), q); return { off: Math.hypot(b.x0 - q.x, b.y0 - q.y, b.z0 - q.z), to: Math.hypot(b.x1 - q.x, b.y1 - q.y, b.z1 - q.z) }; });
        const k = far.findIndex((f) => f.off < 1e-6); seen.add(k);
        assert.ok(k >= 0 && far.every((f) => f.to >= far[k].to - 1e-6), `${mods} ${JSON.stringify(far)}`);
      } }
    assert.equal(seen.size, RING_COMETS); } }); // they take turns as the ring turns
});

test('Detonator on trial is marked as nothing on a Tesla Coil and a Kiln, and is nothing', () => {
  on('detonator', () => { for (const d of ['arc', 'summon'] as DeliveryId[]) { const a = compileRecipe(R(d, ['explosive']), 5), b = compileRecipe(R(d, []), 5); assert.deepEqual([a.aoe, a.damage, a.bulk], [b.aoe, b.damage, b.bulk], d); } });
  if (was.detonator) assert.ok(INERT.explosive?.arc && INERT.explosive?.summon);
});

test('Catalyst waits for two afflictions', () => {
  const burst = (mods: ModId[]) => both('catalyst', () => { const w = marked({ ...R('bolt', mods), element: 'fire' }, 0, 1); let n = 0; const old = w.detonate.bind(w); w.detonate = (i: number, t: any) => { const b = old(i, t); n += b ? 1 : 0; return b; }; for (let j = 0; j < 300; j++) { w.tick(1 / 30); w.drain(); w.towers[0].hp = w.towers[0].maxHp; } return n; });
  const [a0, a1] = burst(['catalyst']), [b0, b1] = burst(['catalyst', 'serrated']);
  assert.ok(a0 > 0 && a1 === 0 && b0 > 0 && b1 > 0, `${a0} ${a1} ${b0} ${b1}`);
});

test('Gravity crushes a heavy enemy with the crowd around it, and does nothing more to one alone', () => {
  const crushed = (others: number) => both('crush', () => { const w = marked(R('nova', []), 0, 1); for (let k = 0; k < others; k++) { const i = w.spawn(ENEMY_INDEX.goblin, 0, 0, 1, 90); w.eMaxHp[i] = w.eHp[i] = 1e6; } w.towers[0].cooldown = 99; w.tick(1 / 30); w.drain(); w.eHp[0] = 1e6; w.explode(w.eX[0], w.eY[0], w.eZ[0], 6, 10, 'gravity', w.towers[0].id, 0, 0, false); return 1e6 - w.eHp[0]; });
  const [l0, l1] = crushed(0), [c0, c1] = crushed(8);
  assert.ok(Math.abs(l1 - l0) < 0.01 && c1 > 1.6 * c0, `${l0} ${l1} ${c0} ${c1}`);
});

test('Seeker: an orb goes for the thick of the crowd', () => {
  const w = marked(R('cannon', ['homing']), 0, 1), far = [4.5, 5, 5.5].map((d) => w.spawn(ENEMY_INDEX.juggernaut, 0, 0, 1, 90 + d));
  w.tick(1 / 30);
  assert.ok(far.includes(w.thick(0, 2)), `${w.thick(0, 2)}`);
});

test('Conductor: two towers mark no more than one', () => {
  on('conductor', () => { const w = marked(R('cannon', ['chain']), 0, 1); w.charge(0, 0.25); w.charge(0, 0.25); assert.equal(w.eChargeBy[0], 0.25); });
});

const TRIED = ['wane', 'ruin', 'jolt', 'line', 'again', 'seek', 'lone', 'halo', 'ramjet', 'catalyst', 'seeker', 'volley', 'longshot', 'conductor', 'detonator', 'fracture', 'ricochet', 'mitosis', 'resonance'] as const;
test('Switches off: no weapon carries a trace of them', { skip: was.volley || was.longshot }, () => {
  for (const d of ALL_DELIVERIES) for (const m of ['multishot', 'longshot'] as ModId[]) if (!INERT[m]?.[d]) {
    const s = compileRecipe(R(d, [m]), 5);
    assert.deepEqual([s.own, s.beside, s.heat], [0, 1, 1], `${d} ${m}`);
  }
});

test('A tower without runes does the same with every switch on, whatever its weapon and element', { skip: was.volley || was.longshot }, () => {
  for (const d of ALL_DELIVERIES) if (d !== 'prism') for (const element of ALL_ELEMENTS) {
    const r = { ...R(d, []), element }, before = losses(r, 9, 6);
    for (const k of TRIED) RUNES[k] = true;
    try { assert.deepEqual(losses(r, 9, 6), before, `${d} ${element}`); } finally { Object.assign(RUNES, was); }
  }
});

test('Plague Censer: whoever dies poisoned bursts, onto six at most, and the burst does not run on by itself', () => {
  const [off, now] = both('censer', () => { const w = marked(R('bolt', []), 0, 0); w.relics.plague = true;
    const ids = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => { const i = w.spawn(ENEMY_INDEX.goblin, 0, 0, 1, 90 + k * 0.3); w.eMaxHp[i] = 100; w.eHp[i] = k < 2 ? 20 : 100; w.eArmor[i] = 0; return i; });
    w.rebuildGrid(); w.envenom(ids[0], 1, 0); w.hurt(ids[0], 1000, 'poison', 0, false, 0); return [ids.filter((i) => !w.eAlive[i]).length, ids.filter((i) => i !== ids[1] && w.eAlive[i] && w.eHp[i] < 100).length].join(); });
  assert.deepEqual([off, now], ['1,0', '2,5']);
});

test('Eternal Pyre: a fire once lit does not go out', () => {
  const [off, now] = both('pyre', () => { const w = marked(R('cannon', []), 0, 1); w.towers.length = 0; w.relics.pyre = true; w.eBurn[0] = 2; w.eBurnDps[0] = 10; for (let j = 0; j < 300; j++) { w.tick(1 / 30); w.drain(); } return 1e6 - w.eHp[0]; });
  assert.ok(off < 20 && now > 70, `${off} ${now}`);
});

test('Twin Souls: familiars leave the Kiln in pairs', () => {
  const [off, now] = both('twins', () => { const w = marked(R('summon', [])); w.relics.twinSouls = true; let n = 0; for (let j = 0; j < 90 && !n; j++) { w.tick(1 / 30); w.drain(); n = w.familiarCount; } return n; });
  assert.deepEqual([off, now], [1, 2]);
});

test('Echo Chamber: a bonus effect hits twice as hard as without it, the main shot 20% less', () => {
  const r: Recipe = { ...R('bolt', []), when: 'hit' }, make = () => { const w = marked(r, 0, 1), t = w.towers[0]; t.cores = ['echo']; w.recompile(t); w.triggerBudget = 9; let got = 0; w.explode = (...a: any[]) => { got = a[4]; }; w.fireTrigger(t, 0, 0, 0, 0, -1); return got; };
  const [off, now] = both('echo', make);
  assert.ok(Math.abs(now / off - 2 / 0.8) < 0.01, `${off} ${now}`);
});

test('everything is on; RUNES2=0 turns off the whole package and nothing of the relics', () => {
  const env: NodeJS.ProcessEnv = { ...process.env, RUNES2: '0' }; for (const k of ['CENSER', 'PYRE', 'TWINS', 'ECHO']) delete env[k];
  const on = JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', '-e', "import('./src/sim/components.ts').then((m) => console.log(JSON.stringify((m.RUNES ?? m.default.RUNES))))"], { env, encoding: 'utf8' }));
  assert.deepEqual(Object.keys(on).filter((k) => on[k]), ['censer', 'pyre', 'twins', 'echo']);
});

test('Ruin counts burn, poison, chill and freeze; bleed and Hex Mark no longer', () => {
  const w = marked(R('bolt', []), 0, 1); w.eBleedT[0] = w.eCurseT[0] = w.eBurn[0] = w.ePoisonT[0] = w.eFrozen[0] = 1; w.eChill[0] = 2;
  assert.deepEqual(both('ruin', () => w.afflictions(0)), [6, 4]);
});

test('A Longshot no longer makes the first jump of a Tesla Coil a full one', () => {
  const r = R('arc', ['longshot']), [off, now] = on2(() => both('jolt', () => sum(losses(r, 1, 30)))), [p0, p1] = on2(() => both('jolt', () => compileRecipe(r, 5).dpsSingle));
  assert.ok(now < 0.45 * off, `${off} ${now}`); assert.ok(Math.abs(p1 / p0 - 0.35) < 0.01, `${p0} ${p1}`);
});

test('Rail Slug keeps 92% after each enemy', () => {
  assert.deepEqual(both('line', () => compileRecipe(R('bolt', ['rail']), 5).keep), [0.75, 0.92]);
  assert.equal(on3('line', () => compileRecipe(R('bolt', ['pierce']), 5).keep), 0.75);
});

test('Seeker: +35% damage', () => {
  const [off, now] = both('seek', () => compileRecipe(R('bolt', ['homing']), 5).damage); assert.ok(Math.abs(now / off - 1.35 / 1.1) < 1e-6);
});

test('Volley with Seeker: a lone boss takes one shot of the three, and in a crowd each shot has its own enemy', () => {
  on('volley', () => { for (const d of ['bolt', 'cannon'] as DeliveryId[]) {
    const [off, now] = both('lone', () => sum(losses(R(d, ['homing', 'multishot']), 1, 30)));
    assert.ok(now < 0.45 * off, `${d}: ${off.toFixed(0)} ${now.toFixed(0)}`);
    on('lone', () => { const w = marked(R(d, ['homing', 'multishot']), 0, 5); for (let j = 0; j < 200 && !w.projectiles.length; j++) { w.tick(1 / 30); w.drain(); }
      const aimed = w.projectiles.map((p: any) => p.target); assert.equal(aimed.length, 3, d); assert.equal(new Set(aimed).size, 3, `${d}: ${aimed}`); });
  } });
});

test('Fracture: its pieces hit a lone heavy enemy again, not a small one and not in company', () => {
  for (const d of ['bolt', 'cannon', 'nova', 'mine', 'summon', 'meteor'] as DeliveryId[]) {
    const [off, now] = both('again', () => sum(losses(R(d, ['split']), 1, 30))); assert.ok(now > 1.3 * off && now < 1.65 * off, `${d}: ${off.toFixed(0)} ${now.toFixed(0)}`);
  }
  on('again', () => { const w = marked(R('bolt', ['split']), 0, 2), hp = w.eHp[0]; w.rebuildGrid(); w.again(w.towers[0], 0, 100, 'fire'); assert.equal(w.eHp[0], hp, 'company');
    const v = marked(R('bolt', ['split']), 0, 0), i = v.spawn(ENEMY_INDEX.goblin, 0, 0, 1, 90); v.rebuildGrid(); const g = v.eHp[i]; v.again(v.towers[0], i, 1, 'fire'); assert.equal(v.eHp[i], g, 'small'); });
});

test('Halo: each further lap of the same shot does less to an enemy, down to the floor; another shot and another enemy start whole', () => {
  const w = marked(R('bolt', ['orbit']), 0, 2), p: any = {}, next = () => +w.wane(p, 0).toFixed(3);
  assert.deepEqual([next(), next(), next(), next(), next()], [0, 1, 2, 3, 4].map((n) => +Math.max(WANE.least, WANE.keep ** n).toFixed(3)));
  assert.equal(w.wane(p, 1), 1, 'another enemy'); assert.equal(w.wane({}, 0), 1, 'another shot');
  const [off, now] = both('wane', () => sum(losses(R('bolt', ['orbit']), 1, 30))); assert.ok(now < 0.98 * off && now > 0.35 * off, `${off.toFixed(0)} ${now.toFixed(0)}`);
});

test('Catalyst: the same enemy goes off at most once every half second', () => {
  on('catalyst', () => {
    const w = marked(R('bolt', ['catalyst']), 0, 2), t = w.towers[0], set = (i: number, by = t) => { w.eBurn[i] = 3; w.eBurnDps[i] = 10; w.eBleedN[i] = 2; w.eBleedPer[i] = 5; w.eBleedT[i] = 3; return w.detonate(i, by); };
    w.rebuildGrid(); assert.deepEqual([set(0), set(0), set(1)], [true, false, true]); const u = w.placeTower(t.recipe, t.x + 6, t.z); assert.ok(u); assert.equal(set(0, u), true, 'another tower'); w.time += FUSE + 0.01; assert.equal(set(0), true);
  });
});

test('Halo and Catalyst go on after a save in the middle of a wave', () => {
  on('wane', () => on('catalyst', () => {
    const recipes = [{ ...R('bolt', ['orbit', 'catalyst', 'serrated']), element: 'fire' as const }, R('cannon', ['orbit', 'multishot'])], at = generateMap(3), spots: [number, number][] = [], P = { x: 0, z: 0, tx: 0, tz: 0 };
    for (let s = 40; s < 120 && spots.length < 2; s += 9) { pathPoint(at.paths[0], s, P); for (const k of [7, -7]) if (spots.length < 2 && canBuild(at, P.x - P.tz * k, P.z + P.tx * k)) { spots.push([P.x - P.tz * k, P.z + P.tx * k]); break; } }
    const world = () => { const w = new World(at, 3) as any; w.gold = 1e9; spots.forEach(([x, z], k) => { const t = w.placeTower(recipes[k], x, z); t.level = 5; w.recompile(t); }); return w; };
    const step = (w: any, secs: number) => { for (let k = 0; k < secs * 30; k++) { w.tick(1 / 30); w.drain(); } return w; };
    const a = world(); for (let k = 0; k < 12; k++) a.spawn(ENEMY_INDEX[k % 4 ? 'orc' : 'juggernaut'], 0, 0, 200, 40 + k * 4);
    step(a, 6);
    const rung = a.projectiles.filter((p: any) => p.active && p.rung?.length); assert.ok(rung.length > 3, 'shots on the ring that have hit somebody'); assert.ok(a.towers[0].lit?.length, 'and somebody set off');
    const save = JSON.stringify([a.snapshot(), a.saveHorde()]);
    const load = () => { const w = world(), [s, horde] = JSON.parse(save); w.restore(s); w.loadHorde(horde); return w; };
    const b = load(), who = (w: any) => w.projectiles.filter((p: any) => p.active).map((p: any) => { const alive = [...Array(w.eCount).keys()].filter((i) => w.eAlive[i]).map((i) => w.eSerial[i]), r = p.rung ?? []; return r.flatMap((q: number, k: number) => (k % 2 || !alive.includes(q) ? [] : [alive.indexOf(q), r[k + 1]])).join(); });
    assert.deepEqual(who(b), who(a), 'every shot still knows whom it has hit');
    const dealt = (w: any) => { const d = w.stats.damage; return step(w, 10).stats.damage - d; }, x = dealt(b), y = dealt(load()), z = dealt(a);
    assert.equal(x, y, 'the same save plays the same twice'); assert.ok(Math.abs(x / z - 1) < 0.15, `and much like the battle it was taken from: ${x.toFixed(0)} against ${z.toFixed(0)}`);
  }));
});

test('The Lighthouse of Ruin turns a second beam that reaches further than its ring, and never burns more than the ring may', () => {
  const [plain, named] = on3('halo', () => [undefined, LIGHTHOUSE].map((name) => {
    const MAP = generateMap(3), P = { x: 0, z: 0, tx: 0, tz: 0 }, w = new World(MAP, 3) as any; w.gold = 1e9;
    let t: any;
    for (let s = 40; s < 120 && !t; s += 5) for (const k of (pathPoint(MAP.paths[0], s, P), [5, 6, 7, -5, -6, -7])) if (!t && canBuild(MAP, P.x - P.tz * k, P.z + P.tx * k)) t = w.placeTower(R('beam', ['orbit']), P.x - P.tz * k, P.z + P.tx * k);
    t.evolution = name; w.recompile(t); t.hp = t.maxHp = 1e9;
    for (let a = 0; a < 40; a++) { const i = w.spawn(ENEMY_INDEX.orc, 0, 0, 1e6, 60), r = 3 + (a % 5) * 3; w.eX[i] = t.x + Math.sin(a) * r; w.eZ[i] = t.z + Math.cos(a) * r; }
    const xs = w.eX.slice(0, 40), zs = w.eZ.slice(0, 40); let most = 0, beams = 0; const burnt = new Set<number>(), hurt = w.hurt.bind(w);
    let now = 0; w.hurt = (i: number, ...a: any[]) => { if (a[4] === 1 && a[5] === true) { now++; if (Math.hypot(xs[i] - t.x, zs[i] - t.z) > 10) burnt.add(i); } return hurt(i, ...a); };
    for (let k = 0; k < 240; k++) { w.eX.set(xs); w.eZ.set(zs); now = 0; w.tick(1 / 40); w.drain(); most = Math.max(most, now); beams = Math.max(beams, w.beams.length); }
    return { most, beams, far: burnt.size };
  }));
  assert.deepEqual(plain, { most: 3, beams: 1, far: 0 }); assert.equal(named.most, 3); assert.equal(named.beams, 2); assert.ok(named.far >= 5, `${named.far} beyond the ring`);
});
