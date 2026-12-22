// What each delivery ignores: the forge greys these parts out, and a Law that swaps a delivery refunds them.
// tests/forge-explain.test.ts plays every pair and fails if this table is wrong either way.
import { RUNES, type DeliveryId, type ModId } from './components';

/** Detonator on trial (RUNES.detonator, read once at the start like every switch) */
const DULL: Partial<Record<DeliveryId, string>> = { arc: 'zaps have no shell to blow up', summon: 'familiars bite, they do not blow up' };

/** Modifiers that have no effect on a delivery, with the reason (from the sim's per-delivery code paths). */
export const INERT: Partial<Record<ModId, Partial<Record<DeliveryId, string>>>> = {
  ...(RUNES.detonator ? { explosive: DULL } : {}),
  homing:     { harpoon: 'the harpoon never misses', beam: 'beams never miss', arc: 'zaps are instant', nova: 'pulses hit everything around', mine: 'mines sit still', meteor: 'meteors land on the spot', summon: 'familiars already hunt' },
  pierce:     { cannon: 'lobbed orbs burst on landing', arc: 'zaps hit directly', nova: 'pulses already hit everything', mine: 'mines burst once', meteor: 'meteors burst once' },
  bounce:     { harpoon: 'the harpoon stays in the enemy', cannon: 'lobbed orbs burst on landing', beam: 'beams do not bounce', arc: 'zaps chain instead', nova: 'pulses already hit everything', mine: 'mines burst once', meteor: 'meteors burst once' },
  return:     { harpoon: 'the harpoon stays in the enemy', cannon: 'lobbed orbs burst on landing', beam: 'beams do not fly', arc: 'zaps are instant', nova: 'pulses do not fly', mine: 'mines sit still', meteor: 'meteors fall from the sky', summon: 'familiars never come home' },
  orbit:      { spring: 'the plate stays on the road', boulder: 'the stone keeps to the road', harpoon: 'the harpoon strikes at once', arc: 'zaps are instant', nova: 'pulses do not fly', mine: 'mines sit still', meteor: 'meteors fall from the sky', summon: 'familiars roam freely' },
  accelerate: { harpoon: 'the harpoon strikes at once', arc: 'zaps are instant', nova: 'pulses do not fly', mine: 'mines sit still', meteor: 'meteors fall at a fixed speed' },
  growing:    { harpoon: 'the harpoon strikes at once', arc: 'zaps are instant', meteor: 'meteors have a fixed crater' },
  duplicate:  { beam: 'only bolts, orbs, zaps and familiars twin', nova: 'only bolts, orbs, zaps and familiars twin', mine: 'only bolts, orbs, zaps and familiars twin', meteor: 'only bolts, orbs, zaps and familiars twin' },
  vortex:     { nova: 'pulses never count shots', mine: 'mines never count shots', summon: 'familiars never count shots' },
  split:      { arc: 'zaps have no shot to break' },
  multishot:  { nova: 'one pulse per beat' },
  rail:       { wrecker: 'only Gatling bolts become rails', spring: 'only Gatling bolts become rails', boulder: 'only Gatling bolts become rails', harpoon: 'only Gatling bolts become rails', cannon: 'only Gatling bolts become rails', beam: 'only Gatling bolts become rails', arc: 'only Gatling bolts become rails', nova: 'only Gatling bolts become rails', mine: 'only Gatling bolts become rails', summon: 'only Gatling bolts become rails', meteor: 'only Gatling bolts become rails' },
  spinup:     { wrecker: 'the ball keeps its own beat', spring: 'it throws once, then loads', boulder: 'it lets one stone go at a time', harpoon: 'it has one barrel to load', beam: 'beams fire continuously', nova: 'pulses keep one beat' },
};
