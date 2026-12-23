# Tower archetypes: what the forge can build

A tower is one **Delivery** + one **Element** (+ a second element from an absorbed tower) + up to 3 **Modifiers** (more with
levels and relics) + an optional **Trigger → Bonus cast**, then specialisation paths at levels 3/6/9 and
socketed Cores. This file audits which classic tower-defence roles that grammar can actually express.

Verdicts: **Strong** (a clear, distinct build exists), **Weak** (buildable but it doesn't feel like the role,
or it's numerically indistinct), **Missing** (no parts express it).

## One weapon, one job

A weapon is for a crowd or for one enemy, never both, and that comes from how it works; no enemy resists a weapon.

| Weapon | Job | What makes it weak at the other job |
|---|---|---|
| Gatling | many | small rounds that each run through 3 enemies; armour stops its share of each, and few of them ignore it |
| Siege Orb, Mine Layer, Sky Anchor, Pulse Obelisk | many | a blast is at full strength from 6 enemies on; an enemy alone takes half (`PACK`). The same goes for burning, icy and poisoned ground |
| Tesla Coil | many | the first enemy takes 35%; the force grows by 15% with each of the four built-in jumps |
| Boulder Cradle | many | one boulder every 9 seconds: whoever it meets, it hits once; an enemy too heavy to throw stops it. How good it is depends on the road it is given: far, downhill, full |
| Spring Plate | many | one throw every 7 seconds for whoever stands on the plate: the light ones lose the most road, an ogre a hop, a Warlord next to nothing. How good it is depends on the way it is turned |
| Wrecking Ball | many | one pass every 2 seconds along a line that stays where it is: everybody in it is struck once a pass and thrown a few metres off the road. An ogre stops the ball, and one body alone gets one blow a pass |
| Familiar Kiln | many | small bites, none of which gets past armour |
| Focus Lens | one enemy | builds up to ×4 on the enemy it holds and starts cold on the next one; lines, forks, chains and blasts never build up; short reach |
| Harpoon Gun | one enemy | one blow every 2 seconds at the toughest enemy in a very long reach, straight over the others; what a kill does not need is lost; its element counts for a twentieth |

The two are not the same tool. The Lens does more once it has built up, but has to stand by the road and keep its enemy in reach. The
Harpoon Gun reaches far and hits at once, stops the enemy for a moment and halves its armour for everybody while the harpoon sticks (6s),
so it makes crowd weapons better against the same enemy (`HARPOON` in recipe.ts).
Whoever its harpoon was not aimed at shares half a harpoon's damage at most, all together, whatever brought it there (`World.stray`);
runes that spread a shot pass on the opened armour instead. `tests/jobs.test.ts` tries every pair of runes.

Paths and modifiers may bend a crowd weapon towards bosses (a Longshot Gatling is the best of them), at the price of most of its
work against a crowd and never up to a weapon made for it. The measure is damage a second for 1000 gold, best build of each at
level 5 with three modifiers, found and measured in the sim:

    node --import tsx tools/balance/jobs.mts 5 3

`tests/jobs.test.ts` holds a cheap version of it: a crowd weapon does less than half of a Focus Lens on one enemy.

## Audit (before this pass)

| Archetype | How you build it today | Verdict | Why |
|---|---|---|---|
| Sniper | Gatling + Overcharge ×2, Sharpshooter spec | **Weak** | Overcharge is +80% dmg / −30% rate: two of them make a 23-dmg bolt at 4.4/s. Per hit that is only ~4× a Hasten gatling and range tops out at 17 m (+35% at L3). Nothing ignores armour, nothing favours big targets, the projectile is still a slow ballista bolt. It reads as "a slower gatling", not a rifle. |
| Machine gun | Gatling (+ Hasten, Belt-Fed) | **Weak** | The base Gatling already *is* 9 shots/s, but there is no wind-up, no heat, no spray: Hasten just makes the number bigger. Indistinct from a slightly stronger bolt tower. |
| Artillery / AoE | Siege Orb, Sky Anchor, Detonator on anything | **Strong** | One lobbed 4.2 m blast every 3 s that throws the crowd into the air, meteors on the densest cluster, Fracture cluster-bombs. |
| DoT / affliction | Ember (burn), Blight (venom) | **Weak** | Two DoTs only. Burn does not stack (strongest wins), venom stacks without cap. No status that rewards *movement*, no "damage taken" debuff, no way to cash stacks in. Spreading exists only as hard-coded element riders (burn/venom on death) and a relic. |
| Seeker / hunter | Seeker mod (homing), Familiar Kiln | **Weak** | Homing steers into the *nearest* foe. Tower targeting is a hidden cycle on the tower panel (First / Strong / Elite / Air / Cluster / Last / Close) and is never part of the build; no Weakest/execute, Fastest, Nearest-the-Fortress or Most-afflicted. |
| Control (slow / stun / displace) | Rime (chill → freeze), Storm (micro-stun), Void (pull, lift), Colossus knockback | **Strong** | Several distinct levers, plus Steam / Gauss reactions. |
| Chain | Tesla Coil, Conductor, Storm Filament | **Strong** | Instant zaps, chain jumps, Stormgun evolution. |
| Summoner | Familiar Kiln, Mitosis, The Pack / Brood / Alpha | **Strong** | Hunting familiars that multiply. |
| Support / aura | Resonance Crystal | **Weak** | One part (+20 % dmg, +10 % rate to neighbours). Nothing that debuffs foes for the other towers. |
| Economy | Midas Ingot, Market Crash, gold relics | **Strong** | Double bounty, damage grows with hoard. |
| Trap / mine | Mine Layer (+ Cluster Mines, Minefield) | **Strong** | Road mines, cluster bomblets. |
| Beam | Focus Lens (ramp), Lighthouse (Halo), Railgun evolution | **Strong** | Ramping single target, sweeping lighthouse, pierce line. |
| Rail / line pierce | Focus Lens + Lance Tip (beam pierce line) | **Weak** | Only beams draw lines; bolts pierce 3 foes in whatever order they happen to meet them. |
| Execute | none | **Missing** | No part rewards finishing low-HP foes. |
| Odd ones | Event Horizon (black holes), Boomerang, Halo orbit, recursion triggers, split payloads | **Strong** | The "broken combos" pillar. |

## Gaps this pass fills

1. **Targeting as a forge choice** (Seeker / hunter, Execute). The recipe carries a priority, the forge shows it,
   the tower panel shows and cycles it.
2. **Sniper** via a Longshot Scope and a Rail Slug.
3. **Machine gun** via Spin-Up Barrels (wind-up, heat, spray).
4. **DoT depth** via Serrated (Bleed), Hex (Curse) and Catalyst (Detonate), with one stacking-rules table.
   Spreading an affliction stayed with venom, so there is no generic Contagion part.

## After

| Archetype | How you build it now | Before → after | What makes it its own thing |
|---|---|---|---|
| Sniper | Gatling + Longshot, targeting Elite hunter | Weak → **Strong** | One instant round every couple of seconds that ignores armour, takes 8% of its target's full health (2% on bosses, at most 30% of its own damage again), crits elites, finishes the wounded, and carries overkill to the next foe in line. |
| Machine gun | Gatling + Spin-Up (+ Hasten), targeting Crowd | Weak → **Strong** | Winds up, sprays, chips up to half of the armour off for every tower, overheats and vents. Poor in short bursts. |
| Artillery / AoE | Siege Orb + Detonator / Fracture; Tesla + Detonator | **Strong** | Whole crowds per shot. Poor on lone bosses. |
| DoT | Any weapon + Serrated, Hex or Catalyst, on Ember or Blight | Weak → **Strong** | Ignores armour, runs on after the target leaves range, and can be cashed in. |
| Seeker / hunter | Any weapon + a target priority; Seeker shots | Weak → **Strong** | Eleven priorities, chosen in the forge. Seeker shots chase the foe the priority chose. |
| Execute | Target: Execute | Missing → **Strong** | Finishes the wounded, so nothing limps through. |
| Rail | Gatling + Rail Slug (+ Longshot) | Weak → **Strong** | Everything on one line, out to full range, through half of armour, harder with every foe passed. |
| Support | Hex, Spin-Up's armour chipping, Resonance Crystal | Weak → **Better** | Curse and lost armour help every other tower. |
| Control, chain, summoner, economy, trap, beam | as before | **Strong** | Unchanged. |

### Stacking rules

| Affliction | From | Stacks | Strength | Lasts | Refreshed by |
|---|---|---|---|---|---|
| Burn | Ember | no, the strongest wins | 35% of the hit per second | 3 s | any fire hit |
| Venom | Blight | up to a cap that grows with the foe's health | per stack, per second | 5 s | any venom hit |
| Bleed | Serrated | 10 per foe | 8% of the hit that opened it per second per stack, ×1.5 while the foe walks | 4 s | any Serrated hit |
| Curse | Hex | 10 per foe | +4% damage taken from everything per stack | 6 s | any Hex hit |
| Armour chip | Spin-Up | until half of its armour is left | 2% of a hit, per hit | for good | - |
| Detonate | Catalyst, every 4th hit | - | everything still to come from burn, venom and bleed at ×1.5, +10% per Curse stack, all of it again within 3.5 m | instant | clears all four |

- Two towers with Serrated share one pile of 10 stacks; a new wound replaces an old one.
- A tower's reach (`World.spread`): 3 times its own hit counts in full (1.5 for a beam); what it spreads over a crowd beyond that still adds, but only by its logarithm. Paths lift the hit itself and are never thinned.
- A second copy of a modifier gives half, a third a quarter (`fade`).
- A beam counts as four hits a second, each a quarter-second of its damage.
- Afflictions tick through armour. Curse multiplies them too.

### Example builds, tested

*Measured before the later raises described under Rivals to Detonator; rerun for current numbers.*

Four towers of each build at level 5 on the same four spots, against the same waves. The numbers are the share of the
horde's health removed. **Value** is that share per gold against the median build (1.00).
Rerun with `node --import tsx tools/balance/archetypes.mts`.

| Build | Parts | Swarm | Armoured | Elites | Boss | Gold | Value |
|---|---|---|---|---|---|---|---|
| Sniper | arcane Gatling: Longshot, Overcharge → Elite hunter | 30% | 65% | 99% | 56% | 190 | 1.09 |
| Gauss rifle | storm Gatling: Longshot, Rail Slug, Overcharge | 100% | 100% | 90% | 53% | 240 | 1.19 |
| Machine gun | ember Gatling: Spin-Up, Hasten → Crowd | 65% | 58% | 49% | 39% | 180 | 0.97 |
| Bloodletter | ember Gatling: Serrated, Overcharge → Strongest | 88% | 62% | 47% | 25% | 170 | 1.08 |
| Bleed bomb | ember Gatling: Serrated, Catalyst | 97% | 64% | 42% | 38% | 180 | 1.11 |
| Doom | blight Gatling: Hex, Catalyst, Hasten → Most afflicted | 94% | 100% | 69% | 51% | 230 | 1.13 |
| Witch | arcane Tesla: Hex, Volley → Strongest | 90% | 100% | 99% | 67% | 235 | 1.26 |
| Executioner | arcane Tesla: Longshot, Volley → Execute | 60% | 100% | 100% | 62% | 240 | 1.11 |
| Artillery | ember Siege Orb: Detonator, Fracture | 100% | 87% | 42% | 31% | 215 | 1.00 |
| Siege howitzer | ember Siege Orb: Longshot, Detonator | 76% | 85% | 57% | 38% | 220 | 0.96 |
| Plague field | blight Pulse: Residue, Serrated | 88% | 80% | 40% | 22% | 210 | 0.90 |
| Seeker swarm | arcane Gatling: Seeker, Volley → Fastest | 78% | 100% | 96% | 71% | 180 | 1.59 |
| Hounds | ember Familiar Kiln: Mitosis, Serrated | 99% | 96% | 60% | 35% | 270 | 0.89 |
| Mine layer | ember Mine Layer: Detonator, Fracture | 98% | 88% | 45% | 26% | 205 | 1.04 |
| Lighthouse | ember Focus Lens: Halo, Volley | 96% | 70% | 35% | 19% | 245 | 0.74 |
| Focus lens | arcane Focus Lens: Ramjet, Lance Tip | 100% | 100% | 100% | 78% | 215 | 1.45 |
| Sky hammer | ember Sky Anchor: Detonator, Catalyst | 100% | 100% | 82% | 40% | 290 | 0.92 |

What the test caught, and what changed:
- **Machine gun** was worth 0.46: no better than a plain Gatling at twice the price, because armour ate its small
  rounds. It now gains 10% damage instead of losing 30%, and every hit chips armour.
- **Halo on a Gatling dealt nothing.** The ring flew level with the tower, so it hit rising ground or passed over the
  road. It now follows the ground.
- **Seeker halved a Gatling's damage.** Shots dropped the chosen target for the nearest foe and missed both.
- **Boomerang** never struck its target a second time, though the forge promised it.
- **Focus Lens ignored Serrated, Hex and Catalyst**, and **Tesla ignored Detonator, Residue and Mitosis**. All six
  pairs now work.
- **Fracture on a Pulse Obelisk** threw its shards over the road, and **Residue on an Ember Obelisk** was weaker than
  the pulse that laid it.
- **Ramjet on a Siege Orb** made it overshoot. The orb now keeps its arc and lands harder.
- **Executioner** lost to Witch in every column at the same price. Longshot now deals double to the
  badly wounded. The Witch still clears swarms better; the Executioner reaches 50% further.
- **Hasten** loses 10% damage instead of 20%, and the **Lighthouse** beam is 2.3× stronger. The Halo ring also breathes in and out, so it sweeps the whole disc.

`tests/forge-explain.test.ts` now tries every modifier on every weapon. Each one must change the fight or be marked
"does nothing" in the forge.

### Rivals to Detonator

A design review found that swapping any gun's third modifier for Detonator beat every other choice: a 3 m blast in a
packed lane hits about 100 foes, and a plain bolt hits one. Detonator keeps all its power. The others now scale with the
crowd too, each in a way a blast can't:

| Part | What it does that a blast can't |
|---|---|
| Lance Tip | A **clean** shot runs through 8 foes, +40% damage for each and +5% per metre flown. Kills cost it nothing. |
| Ricochet | A clean shot finds 8 foes it has not hit, up to 14 m apart, +25% each. Reaches flyers and stragglers. |
| Rail Slug | +10% damage, ignores half of armour, +15% per foe down the whole line. |
| Longshot | 8% of the target's full health, at most 30% of its own damage again, and overkill carries on. With a Lance Tip it takes that from every foe on the line. |
| Tesla Coil | Four built-in jumps, each 15% stronger than the last, in any element. The first enemy takes only 35%. |
| Focus Lens | Builds up on one enemy and starts cold on the next; Ramjet climbs to ×7. |
| Seeker | +35% damage, and never leaves the foe the tower chose. |
| Familiars | Each bite rakes the pack around it and makes the next bite harder. A kill gives a bite and time back. |

A clean shot is one that doesn't explode. An exploding shot still pierces or bounces 3 times, as before, so taking
Detonator is now a choice between one big blast and a long clean run.

`HP=6 node --import tsx tools/balance/lanes.mts 2,3,5 1` stands 600 gold of level 1 towers at 45% and at 75% of the road
and sends six times the usual health at them, so that kits separate. Share of the lane leaked, mean of three seeds,
**before monsters collided with each other**. Both spots matter: at 45% a ledge lets blasts throw a lane into the chasm.
Flyers do not pass the 45% spot, so that lane is left out there.

| Lane | gun+blast | lancer | ricochet | seeker | sniper | rail | mg | bleed | doom | hounds | beam | artillery | pulse | meteor | tesla | tesla venom |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| tide@45 | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 30% | 0% |
| tide@75 | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% |
| bone@45 | 0% | 0% | 0% | 1% | 0% | 0% | 0% | 0% | 100% | 0% | 36% | 0% | 0% | 37% | 99% | 100% |
| bone@75 | 98% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 100% | 0% | 29% | 73% | 0% | 22% | 71% | 100% |
| wings@75 | 99% | 99% | 96% | 94% | 91% | 98% | 91% | 99% | 98% | 99% | 99% | 99% | 99% | 99% | 99% | 40% |
| iron@45 | 4% | 22% | 7% | 26% | 0% | 6% | 0% | 4% | 2% | 20% | 36% | 25% | 100% | 62% | 98% | 8% |
| iron@75 | 96% | 20% | 12% | 23% | 0% | 20% | 3% | 12% | 10% | 17% | 28% | 73% | 54% | 30% | 83% | 13% |
| delve@45 | 0% | 99% | 7% | 90% | 8% | 99% | 69% | 98% | 92% | 92% | 99% | 19% | 100% | 88% | 100% | 0% |
| delve@75 | 100% | 99% | 26% | 91% | 9% | 98% | 76% | 96% | 98% | 93% | 98% | 100% | 100% | 100% | 100% | 0% |
| wall@45 | 0% | 0% | 0% | 1% | 0% | 0% | 0% | 0% | 100% | 1% | 32% | 0% | 0% | 40% | 99% | 100% |
| wall@75 | 98% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 100% | 0% | 26% | 58% | 0% | 19% | 65% | 100% |
| boss@45 | 18% | 53% | 53% | 53% | 0% | 58% | 68% | 59% | 53% | 53% | 65% | 23% | 53% | 41% | 53% | 65% |
| boss@75 | 53% | 53% | 53% | 53% | 0% | 58% | 63% | 72% | 63% | 53% | 70% | 53% | 53% | 53% | 53% | 84% |

Kits within 2 points of the best share a lane. In best kits: overcharge 45%, pierce 38%, longshot 31%, multishot 25%, explosive 20%, chain 18%, rapid 16%, spinup 10%.
Never best at this pressure: tesla storm, tesla frost, tesla arcane.

### Reading a build on the map
- **Longshot:** long barrel, brass scope, shoulder stock, hard kick, tracer.
- **Rail Slug:** twin rails with a glowing channel between copper coils.
- **Spin-Up:** six barrels in brass and steel. They blur at full spin, glow as they heat, then stop and vent steam.
- **Serrated:** a red saw on each side. **Hex:** a violet hexagram behind the weapon. **Catalyst:** an amber flask at
  the foot.
- **On the foes:** bleeding ones drip and leave a small spatter; cursed ones carry a violet mark whose ring fills with
  the stacks. Neither tints the monster.
