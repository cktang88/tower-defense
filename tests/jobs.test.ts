// One weapon, one job (docs/design/archetypes.md): the best builds `tools/balance/jobs.mts` found for each weapon, measured again in short.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { field, measure, goldOf, walk, type Build } from '../tools/balance/jobs.mts';
import { crowd, GOOD, LATER, OPEN, type Place } from '../tools/balance/physics.mts';
import { ALL_MODS, RUNES, type DeliveryId, type ElementId, type ModId } from '../src/sim/components';
import { World } from '../src/sim/world';
import { canBuild, pathPoint } from '../src/sim/map';
import { ENEMY_INDEX } from '../src/sim/enemies';
import { BEAM_KEEP, HARPOON } from '../src/sim/recipe';
import { INERT } from '../src/sim/inert';

const B = (delivery: DeliveryId, element: ElementId, mods: ModId[], specs: string[]): Build => ({ r: { delivery, element, mods, when: 'none', what: 'nova' }, level: 5, specs });
const perGold = (b: Build, job: 'boss' | 'swarm', secs: number) => (1000 * measure(b, job, secs, 5)) / goldOf(b);
// the best Focus Lens `best` finds: with Ramjet on trial (RUNES.ramjet) a second one is worth half, so it is another set
const LENS = B('beam', 'arcane', RUNES.ramjet ? ['accelerate', 'hex', 'longshot'] : ['accelerate', 'accelerate', 'growing'], ['lens']);

test('one enemy: the best crowd weapons, built for it, stay under half of a Focus Lens', () => {
  const lens = perGold(LENS, 'boss', 15);
  for (const [name, b] of [
    ['Gatling', B('bolt', 'arcane', ['longshot', 'spinup', 'hex'], ['sharpshooter'])],
    ['Siege Orb', B('cannon', 'fire', ['longshot', 'accelerate', 'accelerate'], ['heavyshot'])],
    ['Tesla Coil', B('arc', 'poison', ['longshot', 'multishot', 'multishot'], ['sharpshooter'])],
    ['Pulse Obelisk', B('nova', 'fire', ['longshot', 'growing', 'giant'], ['widepulse'])],
    ['Sky Anchor', B('meteor', 'poison', ['lingering', 'multishot', 'overcharge'], ['sharpshooter'])],
  ] as const) {
    const v = perGold(b, 'boss', 25);
    assert.ok(v < 0.5 * lens, `${name} ${v.toFixed(0)} against ${lens.toFixed(0)}`);
  }
});

test('a crowd: a Focus Lens does less than a third of what a Tesla Coil does', () => {
  const coil = perGold(B('arc', 'gravity', ['multishot', 'lingering', 'multishot'], ['barrage']), 'swarm', 6);
  const lens = perGold(LENS, 'swarm', 6);
  assert.ok(lens < coil / 3, `${lens.toFixed(0)} against ${coil.toFixed(0)}`);
});

/** damage a second to rows of three goblins, 1.2 m apart, that march the whole road past a level 1 tower for a minute */
function march(d: DeliveryId, hp: number): number {
  let sum = 0;
  for (const seed of [3, 7, 12]) {
    const m = field(seed), w = new World(m, seed), P = m.paths[0], p = { x: 0, z: 0, tx: 0, tz: 0 }; let placed = false;
    for (let s = 90; !placed && s < P.length; s += 2) for (const o of [7, -7, 8, -8]) { pathPoint(P, s, p); const x = p.x + p.tz * o, z = p.z - p.tx * o; if (canBuild(m, x, z)) { w.placeTower({ delivery: d, element: 'fire', mods: [], when: 'none', what: 'nova' }, x, z); placed = true; break; } }
    for (let k = 0; k < 1800; k++) {
      if (k % 12 === 0) for (let j = 0; j < 3; j++) { const i = w.spawn(ENEMY_INDEX.goblin, 0, 0, 1, 20 + (j + (k % 7) / 7) / 3); if (i >= 0) w.eMaxHp[i] = w.eHp[i] = hp; }
      w.lives = 100; w.tick(1 / 30); w.drain();
    }
    sum += w.stats.damage / 60;
  }
  return sum / 3;
}

test('the Boulder Cradle: a crowd weapon like the Siege Orb, and next to nothing on one tough enemy whatever runes it carries', () => {
  const bare = (d: DeliveryId, job: 'boss' | 'swarm', secs: number) => perGold({ r: { delivery: d, element: 'fire', mods: [], when: 'none', what: 'nova' }, level: 1 }, job, secs);
  const orb = bare('cannon', 'swarm', 18), stone = bare('boulder', 'swarm', 27), lens = perGold(LENS, 'boss', 15); // three boulders
  // its own place: rows of three marching down a whole road
  const rows = (d: DeliveryId, hp: number) => (1000 * march(d, hp)) / goldOf({ r: { delivery: d, element: 'fire', mods: [], when: 'none', what: 'nova' }, level: 1 });
  // ahead of an orb while they fall to it, still level with one when they are tough (at damage 190 it is 1.03 of an orb)
  for (const [hp, least] of [[250, 1.1], [1000, 1]]) { const o = rows('cannon', hp), s = rows('boulder', hp); assert.ok(s > least * o && s < 2.2 * o, `${s.toFixed(0)} against ${o.toFixed(0)} in rows of ${hp} health`); }
  assert.ok(stone > 0.6 * orb && stone < 1.6 * orb, `${stone.toFixed(0)} against ${orb.toFixed(0)} in a crowd`);
  for (const mods of [['longshot', 'accelerate', 'overcharge'], ['longshot', 'hex', 'giant'], ['multishot', 'multishot', 'serrated'], ['longshot', 'longshot', 'return']] as ModId[][]) for (const spec of ['longchute', 'sharpshooter']) {
    const v = perGold(B('boulder', 'arcane', mods, [spec]), 'boss', 27);
    assert.ok(v < (RUNES.ramjet ? 0.25 : 0.2) * lens, `${mods.join('+')} ${spec}: ${v.toFixed(0)} against ${lens.toFixed(0)}`); // Ramjet on trial pays from afar, for a stone as well
  }
});

test('the Spring Plate: a helper for a crowd, weaker by itself than a Siege Orb, and next to nothing on one tough enemy whatever runes it carries', () => {
  const bare = (d: DeliveryId, secs: number) => perGold({ r: { delivery: d, element: 'fire', mods: [], when: 'none', what: 'nova' }, level: 1 }, 'swarm', secs);
  const orb = bare('cannon', 18), plate = bare('spring', 28), lens = perGold(LENS, 'boss', 15);
  assert.ok(plate > 0.1 * orb && plate < 0.8 * orb, `${plate.toFixed(0)} against ${orb.toFixed(0)} in a crowd`);
  for (const mods of [['return', 'longshot', 'serrated'], ['giant', 'growing', 'return'], ['multishot', 'serrated', 'hex']] as ModId[][]) for (const spec of ['longlever', 'sharpshooter']) {
    const v = perGold(B('spring', 'arcane', mods, [spec]), 'boss', 28);
    assert.ok(v > 0 && v < 0.12 * lens, `${mods.join('+')} ${spec}: ${v.toFixed(0)} against ${lens.toFixed(0)}`);
  }
});

test('the Wrecking Ball: for a narrow place, where it comes near a Siege Orb; on open road it stays well behind one, and it does next to nothing on one tough enemy whatever runes it carries', () => {
  const bare = (d: DeliveryId, secs: number) => perGold({ r: { delivery: d, element: 'fire', mods: [], when: 'none', what: 'nova' }, level: 1 }, 'swarm', secs);
  const orb = bare('cannon', 18), ball = bare('wrecker', 22), lens = perGold(LENS, 'boss', 15);
  assert.ok(ball > 0.15 * orb && ball < 0.8 * orb, `${ball.toFixed(0)} against ${orb.toFixed(0)} in a crowd`);
  const set = (d: DeliveryId, p: Place) => { const b = B(d, 'arcane', ['multishot', 'giant', 'vortex'], [d === 'wrecker' ? 'flywheel' : 'heavyshot']); return crowd(p, b, LATER, 14).v / goldOf(b); };
  const bridge = set('wrecker', GOOD[0]) / set('cannon', GOOD[0]), open = set('wrecker', OPEN[1]) / set('cannon', OPEN[1]);
  assert.ok(bridge > 0.7 && bridge < 1.3 && open < 0.65, `with a good set, against a Siege Orb: ${bridge.toFixed(2)} by a bridge, ${open.toFixed(2)} on open road`);
  for (const mods of [['bounce', 'longshot', 'serrated'], ['giant', 'return', 'serrated'], ['multishot', 'serrated', 'hex'], ['bounce', 'bounce', 'serrated']] as ModId[][]) for (const spec of ['flywheel', 'sharpshooter']) {
    const v = perGold(B('wrecker', 'arcane', mods, [spec]), 'boss', 25);
    assert.ok(v > 0 && v < 0.15 * lens, `${mods.join('+')} ${spec}: ${v.toFixed(0)} against ${lens.toFixed(0)}`);
  }
});

test('the Harpoon Gun: near a Focus Lens on one enemy (it hits from twice as far), next to nothing in a crowd', () => {
  const gun = B('harpoon', 'arcane', ['longshot', 'longshot'], ['sharpshooter']);
  const boss = perGold(gun, 'boss', 25), lens = perGold(LENS, 'boss', 15), swarm = perGold(gun, 'swarm', 12);
  assert.ok(boss > 0.6 * lens, `${boss.toFixed(0)} against ${lens.toFixed(0)} on one enemy`);
  const coil = perGold(B('arc', 'gravity', ['multishot', 'lingering', 'multishot'], ['barrage']), 'swarm', 6);
  assert.ok(swarm < 0.1 * coil, `${swarm.toFixed(0)} against ${coil.toFixed(0)} in a crowd`);
});

// ground set alight for nobody once burned past the limit on what one tower does to a crowd: a bare fire Obelisk did ten times what others did
test('fire is a good element for a crowd, on every weapon that burns many at once, and never several times the best of the others', () => {
  const bare = (d: DeliveryId, e: ElementId) => perGold({ r: { delivery: d, element: e, mods: [], when: 'none', what: 'nova' }, level: 3 }, 'swarm', 6);
  for (const d of ['arc', 'nova'] as const) {
    const fire = bare(d, 'fire'), rest = (['frost', 'lightning', 'gravity', 'poison', 'arcane', 'gold'] as const).map((e) => bare(d, e)), best = Math.max(...rest), usual = rest.sort((a, b) => a - b)[3];
    assert.ok(fire > usual, `${d}: fire ${fire.toFixed(0)}, others ${usual.toFixed(0)}`);
    assert.ok(fire < 2.5 * best, `${d}: fire ${fire.toFixed(0)}, best of the others ${best.toFixed(0)}`);
  }
});

test('a crowd that will not die (1500 health): poison grows on it, but is not the one answer', () => {
  const on = (delivery: DeliveryId, element: ElementId, mods: ModId[]) => walk({ r: { delivery, element, mods, when: 'none', what: 'nova' }, level: 3 });
  for (const d of ['bolt', 'cannon', 'arc'] as const) {
    const poison = on(d, 'poison', []), next = Math.max(...(['fire', 'gravity', 'arcane'] as const).map((e) => on(d, e, [])));
    assert.ok(poison < 1.35 * next, `${d}, no runes: ${poison.toFixed(0)} against ${next.toFixed(0)}`);
  }
  for (const d of ['bolt', 'summon'] as const) { // with runes that suit it: no worse than the middle of the others
    const mods: ModId[] = ['lingering', 'multishot'], rest = (['fire', 'frost', 'lightning', 'gravity', 'arcane', 'gold'] as const).map((e) => on(d, e, mods)).sort((a, b) => a - b), poison = on(d, 'poison', mods), middle = (rest[2] + rest[3]) / 2;
    assert.ok(poison > 0.95 * middle, `${d} with runes: ${poison.toFixed(0)} against ${middle.toFixed(0)}`);
  }
});

// with runes that spread a shot the Harpoon Gun once did as much to a crowd as a Gatling, and two thirds of all damage in whole runs
test('no pair of runes, and no whole set, makes a crowd weapon of the Harpoon Gun', () => {
  const MIX = ['goblin', 'imp', 'orc', 'goblin'] as const, crowd = (b: Build) => (1000 * walk(b, 250, 5, MIX, [3], 20)) / goldOf(b);
  const coil = crowd(B('arc', 'gravity', ['multishot', 'lingering'], ['sharpshooter'])), gatling = crowd(B('bolt', 'gravity', ['multishot', 'chain'], ['sharpshooter'])), best = Math.max(coil, gatling);
  // the gun does the same with Volley on trial (1532); the Coil it is held against loses a tenth
  const mods = ALL_MODS.filter((m) => !INERT[m]?.harpoon), over: string[] = [];
  const check = (b: Build) => { const v = crowd(b); if (v > best / (RUNES.volley ? 3.6 : 4)) over.push(`${b.r.mods.join('+')} ${v.toFixed(0)}`); };
  for (let a = 0; a < mods.length; a++) for (let c = a; c < mods.length; c++) check(B('harpoon', 'arcane', [mods[a], mods[c]], ['sharpshooter']));
  check({ ...B('harpoon', 'arcane', ['rapid', 'chain', 'multishot', 'pierce', 'split', 'multishot', 'explosive'], ['sharpshooter', 'winch', 'whaler']), level: 10, cores: ['overdrive', 'splinter'] }); // the gun that won a run by itself
  assert.deepEqual(over, [], `more than a quarter of ${best.toFixed(0)}`);
});

test('what a harpoon was not aimed at takes little, but every tower gets through its armour more easily', () => {
  const w = new World(field(3), 3) as any, p = { x: 0, z: 0, tx: 0, tz: 0 }; pathPoint(w.map.paths[0], 60, p);
  const t = w.placeTower({ delivery: 'harpoon', element: 'arcane', mods: ['chain', 'explosive'], when: 'none', what: 'nova' }, p.x + p.tz * 7, p.z - p.tx * 7);
  const foes = [0, 1, 2].map((k) => { const i = w.spawn(ENEMY_INDEX.ogre, 0, 0, 1, 60 + k * 1.5); w.eMaxHp[i] = w.eHp[i] = k ? 1e5 : 2e5; w.eSpeed[i] = 0; return i; });
  const shut = w.armorAgainst(foes[1], { armorPierce: 0 });
  for (let k = 0; k < 300 && !(w.eHp[foes[0]] < 2e5); k++) { w.tick(1 / 30); w.drain(); }
  const aimed = 2e5 - w.eHp[foes[0]], rest = 2e5 - w.eHp[foes[1]] - w.eHp[foes[2]];
  assert.ok(aimed > 0 && rest > 0 && rest <= HARPOON.stray * t.stats.damage + 1, `${aimed} and ${rest}`);
  assert.ok(w.armorAgainst(foes[1], { armorPierce: 0 }) < 0.6 * shut, 'opened');
});

test('one enemy, the other way round: no pair of runes brings a crowd weapon near the two weapons for it', () => {
  const lens = perGold(LENS, 'boss', 15), gun = perGold(B('harpoon', 'arcane', ['rapid', 'longshot', 'hex'], ['sharpshooter']), 'boss', 25), over: string[] = [];
  assert.ok(gun > 0.8 * lens, `the Harpoon Gun is level with a Focus Lens, from twice as far: ${gun.toFixed(0)} against ${lens.toFixed(0)}`);
  for (const [d, spec, els] of [['bolt', 'sharpshooter', ['arcane']], ['cannon', 'heavyshot', ['fire']], ['arc', 'sharpshooter', ['poison']]] as const) {
    const mods = ALL_MODS.filter((m) => !INERT[m]?.[d]);
    for (const e of els) for (let a = 0; a < mods.length; a++) for (let c = a; c < mods.length; c++) { const v = perGold(B(d, e, [mods[a], mods[c]], [spec]), 'boss', 6); if (v > 0.6 * lens) over.push(`${d} ${mods[a]}+${mods[c]} ${v.toFixed(0)}`); }
  }
  assert.deepEqual(over, [], `more than 60% of a Focus Lens (${lens.toFixed(0)})`);
});

test('a boss takes many harpoons: what makes the blow bigger adds up and never multiplies', () => {
  const HP = { boss: 42900, juggernaut: 53200 }; // the Warlord of wave 7, the Juggernaut of wave 14
  for (const [kind, least, level, mods, specs] of [
    ['boss', 8, 5, ['longshot', 'overcharge', 'hex'], ['sharpshooter']],
    ['juggernaut', 9, 7, ['longshot', 'rapid', 'hex'], ['sharpshooter', 'winch']],
    ['juggernaut', 10, 8, ['rapid', 'giant', 'hex', 'multishot', 'hex', 'overcharge'], ['sharpshooter', 'winch']],
  ] as const) {
    const m = field(3), w = new World(m, 3) as any, p = { x: 0, z: 0, tx: 0, tz: 0 }; pathPoint(m.paths[0], 60, p);
    const t = w.placeTower({ delivery: 'harpoon', element: 'arcane', mods: [...mods], when: 'none', what: 'nova' }, p.x + p.tz * 16, p.z - p.tx * 16); t.level = level; t.specs = [...specs]; t.hp = t.maxHp = 1e12; w.recompile(t);
    const need: number[] = [];
    for (let n = 0; n < 9; n++) {
      const i = w.spawn(ENEMY_INDEX[kind], 0, 0, 1, 60), x = w.eX[i], z = w.eZ[i]; w.eMaxHp[i] = w.eHp[i] = HP[kind]; w.eSpeed[i] = 0;
      let hits = 0, last = HP[kind];
      for (let f = 0; f < 6000 && w.eAlive[i]; f++) {
        w.tick(1 / 30); w.drain(); w.eX[i] = x; w.eZ[i] = z;
        const now = w.eAlive[i] ? w.eHp[i] : 0; if (last - now > HP[kind] * 0.01) hits++; last = now;
        for (let j = 0; j < w.eCount; j++) if (j !== i && w.eAlive[j]) { w.eAlive[j] = 0; w.aliveCount--; w.free.push(j); } // whoever he calls
      }
      need.push(hits);
    }
    const usual = need.sort((a, b) => a - b)[4];
    assert.ok(usual >= least && usual < 40, `${kind}, ${mods.join('+')}: ${usual} harpoons`);
  }
});

test('a Focus Lens can take its heat from one ogre to the next, never to or from a small enemy (off in the game: BEAM_KEEP)', () => {
  const off = BEAM_KEEP.cools; BEAM_KEEP.cools = 0.3;
  const next = (from: 'ogre' | 'goblin', to: 'ogre' | 'goblin', gap = 0) => {
    const m = field(3), w = new World(m, 3) as any, P = m.paths[0], p = { x: 0, z: 0, tx: 0, tz: 0 }; let t: any;
    for (let s = 90; !t && s < P.length; s += 2) for (const o of [7, -7, 8, -8]) { pathPoint(P, s, p); const x = p.x + p.tz * o, z = p.z - p.tx * o; if (!t && canBuild(m, x, z)) { t = w.placeTower({ delivery: 'beam', element: 'arcane', mods: [], when: 'none', what: 'nova' }, x, z); t.at = s; } }
    const put = (k: 'ogre' | 'goblin') => { const i = w.spawn(ENEMY_INDEX[k], 0, 0, 1, t.at); w.eHp[i] = w.eMaxHp[i] = 1e7; w.eSpeed[i] = 0; return i; };
    const run = (secs: number) => { for (let k = 0; k < secs * 30; k++) { w.tick(1 / 30); w.drain(); t.hp = t.maxHp; } };
    const a = put(from); run(4); const hot = t.beamRamp; assert.ok(hot > 1.5, `it warmed up: ${hot}`);
    w.eHp[a] = 0.001; run(0.2); if (gap) run(gap);
    put(to); run(0.2); return t.beamRamp / hot;
  };
  assert.ok(next('ogre', 'ogre') > 0.9, 'ogre to ogre');
  const later = next('ogre', 'ogre', 4); assert.ok(later > 0.3 && later < 0.7, `it cools on the way: ${later}`);
  for (const [a, b] of [['ogre', 'goblin'], ['goblin', 'ogre'], ['goblin', 'goblin']] as const) assert.ok(next(a, b) < 0.15, `${a} to ${b} starts cold`);
  BEAM_KEEP.cools = off; assert.ok(next('ogre', 'ogre') < 0.15, 'off: the next ogre meets it cold');
});
