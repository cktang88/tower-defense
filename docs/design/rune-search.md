# Rune search: which sets a min-maxer would build

> **Being corrected.** The numbers below are from commit a11bc96. Do not build on these:
> - **Bosses with the two rules (16 to 18) and with five changes (14 to 16) are too high.** The search picked tower paths with a formula that did not know the new Ruin rule. RUNES2 on main, which does, reaches 11 of 18.
> - **RUNES2 does not keep the 60% limit.** A fire Gatling with Catalyst, Serrated and Spin-Up does 81% of the Focus Lens on a boss.
> - Kiln, Halo and Focus Lens changed in f63e097. Kiln swarms are weaker now, Halo on a boss much stronger.
>
> A new run that measures the paths is under way.

One tower at level 6 with three runes, 45 cases: nine weapons, against one juggernaut and a swarm (fire and arcane) and a mixed crowd (fire). A search tries about 200 to 350 sets a case and ranks them by damage per gold. "Different" means at least two of the three runes differ. All runs use the rules of commit a11bc96.

**How sure is it.** A search on few seeds crowns lucky sets. So the leaders of every run fought again on seeds the search never saw: 12 for a boss, 6 for a swarm, 4 for a mixed crowd. All tables show those numbers. The first pass had said 25, 23, 28 and 30 of 45; do not quote those. Many cases sit close to 83%, so a difference of two or three cases between runs is noise.

**What it cannot see.** Enemies stand still. Fracture's slowdown and Serrated's faster bleeding on walking enemies count for nothing here. Resonance only counts in the mixed crowd.

Repeat it: `tools/balance/breaker.sh 0|A|B <folder> 4` (about 4 minutes on four cores; `DIST=0.667` for two thirds of the range), then the same line with `AGAIN=<folder>` and a new folder, then `node --import tsx tools/balance/breaker-table.mts <new folder>`. Raw numbers: `rune-search.json`.

## The four runs

Today: every switch off. A: slots, Volley and Longshot. B: every rune and element switch. Today, A and the first B stand 7 m from the road.

- **B is no more varied than today** by the 83% count: 24 and 26 of 45 against 26. Bosses are the weak spot everywhere, 6 to 9 of 18.
- **B does spread the runes.** Today Volley is in 57% of the best sets that could have it and Longshot in 47%. With B nothing passes 40%.
- **A alone is worse than today** (18 of 45). Hex with Serrated takes the place of Volley.
- **Hex with Serrated is the answer to bosses**: 13 of 18 with B. Brittle Hex with Serrated is never a pair on bosses, and Catalyst is in no best set with B.
- **Ramjet needs distance**: no best set at 7 m, 4 of 20 from two thirds of the range.
- **Never or almost never best with B**: Seeker, Rail Slug, Catalyst, Resonance, Fracture.
- **Ruin is the path of two thirds of all best sets** in every run.
- **Crowd weapons on a boss**: B keeps the 60% limit, with the arcane Gatling right on it. Today a fire Gatling with Catalyst, Volley and Spin-Up does 98% of the Focus Lens.
- **The fire Kiln** is down from 16 to 29 times the bare tower to under 8.

## What to change: two rules

1. **Ruin counts elements only**: burn, poison, chill and freeze, no longer bleed and Hex Mark. Ruin adds 35% for each affliction, so Hex and Serrated each counted there on top of what they do themselves.
2. **A Tesla with Longshot keeps its weak first jump** (35%, as without Longshot). The Longshot switch lifts it today, which makes Longshot alone 7.8 times the bare Tesla on a boss; with the rule it is 2.7.

Cases of 45 where a different set reaches 83%, on two independent sets of seeds:

| | 7 m | bosses (18) | swarms (18) | mixed (9) | two thirds of the range | bosses | swarms | mixed |
|---|---|---|---|---|---|---|---|---|
| Today | 26, 25 | 9, 8 | 13, 13 | 4, 4 | 25, 27 | 9, 9 | 13, 15 | 3, 3 |
| B | 24, 24 | 7, 8 | 9, 8 | 8, 8 | 26, 26 | 8, 8 | 11, 10 | 7, 8 |
| **B with the two rules** | **31, 32** | 16, 18 | 9, 9 | 6, 5 | **30, 32** | 15, 15 | 10, 10 | 5, 7 |
| B with five changes | 30, 31 | 14, 16 | 10, 10 | 6, 5 | 30, 32 | 14, 14 | 11, 11 | 5, 7 |

- **How sure:** other seeds move a count by up to two. The gain on bosses is far beyond that. Averaged over all 45 cases the different set gets 3 points closer to the best, and that average alone could still be chance (95% interval about -2 to +8 points against today).
- Hex with Serrated falls from 13 to 2 best boss sets. No rune is above 40%.
- Tesla on a boss falls from 53% to 18% of the Focus Lens per gold. The highest crowd weapon stays the arcane Gatling with 60%.
- Hex Mark stays worth a slot beside three neighbours: 1.26 to 1.90 times the bare tower on a boss.

**What it costs.** The best boss sets do about a third less damage than with B alone, and 43% less than today (Focus Lens with fire 25% less than B, Harpoon Gun 9 to 18%). Swarms and mixed crowds do not change. Boss health needs a look before this goes into the game.

**What it does not fix.** Swarms: 9 of 18 with B against 13 today. That comes from B, not from these two rules.

### Tried on bosses, 7 m

| Change | Bosses of 18 | Highest crowd weapon, share of the Lens |
|---|---|---|
| B alone | 7 | 60% |
| Ruin 25% weaker | 7 | 60% |
| Hex Mark 4% for others, 1.5% for its own tower | 9 | 71% |
| Bleed fully under armour | 8 | 60% |
| both | 7 | 71% |
| Ruin counts elements only | 14 | 60% |
| **the same with the Tesla rule** | **16** | 60% |
| ... and Hex Mark 10% for each kind of weapon, up to 50% | 15 | 71% |
| ... and bleed 12%, fully under armour | 11 | 60% |
| ... and both of these | 10 | 71% |

Hex Mark that is weaker for its own tower breaks the 60% limit: the Focus Lens loses its Hex and the Gatling does not need one.

### A use for Fracture, Seeker and Rail Slug

They do not add to the count, so they can wait. Each is a rune's own reason to exist, tried together as the five changes above.

| Rune | Change | Alone, before and after | In best sets |
|---|---|---|---|
| Fracture | pieces that find nobody else hit the same heavy enemy again: +50% | boss, arcane: Obelisk 1.33 to 1.80, Kiln 1.03 to 1.54, Orb 1.04 to 1.56 | 0 to 3 of 40 |
| Seeker | +35% damage, not +10% | swarm: Orb 1.14 to 1.43, Gatling 1.23 to 1.60 | 0 to 1 of 10 |
| Rail Slug | keeps 92% of its damage after each enemy, not 75% | swarm: Gatling 1.19 to 2.15 | still 0 of 5, but in the best different set of both Gatling swarms |

Stronger versions (Fracture +90%, Seeker +5% for each hit in a row, Rail through all armour) put the arcane Gatling at 73% of the Focus Lens.

**Loophole:** with Seeker all three Volley shots hit a lone boss. Volley alone does 0.6 there, with Seeker 1.64, and Seeker, Longshot, Volley became the best fire Gatling on a boss once Seeker was stronger. Close it before Seeker gets more damage.

### The three changes that matter most, in order
1. Ruin counts elements only: 7 more boss cases.
2. The Tesla rule: 2 more, and it restores the rule that crowd weapons are poor against bosses.
3. Rail Slug keeps 92%: no more cases, but the only one of the three unused runes that gave a weapon a real second plan. The next search should go after swarms, where nothing has been tried.

| | Today | A | B, 7 m | B, two thirds |
|---|---|---|---|---|
| Different set at 83% or more | 26 of 45 | 18 of 45 | 24 of 45 | 26 of 45 |
| bosses (of 18) | 9 | 6 | 7 | 8 |
| swarms (of 18) | 13 | 9 | 9 | 11 |
| mixed (of 9) | 4 | 3 | 8 | 7 |
| share it reaches on average | 82% | 79% | 83% | 83% |
| cases over 8 times the bare tower | 15 | 12 | 9 | 8 |

### How often a rune is in the best set, of the cases where it does something

| Rune | Today | A | B, 7 m | B, two thirds |
|---|---|---|---|---|
| Hex Mark | 27% (12) | 38% (17) | 40% (18) | 38% (17) |
| Spin-Up Barrels | 7% (2) | 23% (7) | 37% (11) | 27% (8) |
| Overcharge | 13% (6) | 18% (8) | 33% (15) | 24% (11) |
| Serrated Edge | 18% (8) | 31% (14) | 33% (15) | 27% (12) |
| Volley | 57% (23) | 33% (13) | 30% (12) | 35% (14) |
| Detonator | 0% (0) | 0% (0) | 26% (9) | 20% (7) |
| Longshot Scope | 47% (21) | 18% (8) | 24% (11) | 22% (10) |
| Lance Tip | 5% (1) | 15% (3) | 20% (4) | 10% (2) |
| Boomerang | 0% (0) | 0% (0) | 20% (1) | 0% (0) |
| Event Horizon | 10% (3) | 10% (3) | 20% (6) | 20% (6) |
| Colossus | 18% (8) | 27% (12) | 18% (8) | 22% (10) |
| Swell | 13% (4) | 13% (4) | 13% (4) | 20% (6) |
| Hasten | 9% (4) | 11% (5) | 11% (5) | 13% (6) |
| Ricochet | 0% (0) | 10% (1) | 10% (1) | 0% (0) |
| Conductor | 4% (2) | 2% (1) | 7% (3) | 11% (5) |
| Halo | 27% (4) | 20% (3) | 7% (1) | 0% (0) |
| Brittle Hex | 9% (4) | 4% (2) | 7% (3) | 7% (3) |
| Mitosis | 8% (2) | 4% (1) | 4% (1) | 12% (3) |
| Fracture | 3% (1) | 0% (0) | 3% (1) | 5% (2) |
| Residue | 4% (2) | 9% (4) | 2% (1) | 7% (3) |
| Ramjet | 30% (6) | 40% (8) | 0% (0) | 20% (4) |
| Seeker | 0% (0) | 0% (0) | 0% (0) | 0% (0) |
| Resonance Crystal | 0% (0) | 0% (0) | 0% (0) | 4% (2) |
| Rail Slug | 0% (0) | 0% (0) | 0% (0) | 0% (0) |
| Catalyst | 13% (6) | 31% (14) | 0% (0) | 0% (0) |

### Pairs in at least five best sets of a run

| Pair | Today | A | B, 7 m | B, two thirds |
|---|---|---|---|---|
| Hex + Serrated | 8 | 13 | 13 | 11 |
| Serrated + Spin-Up | 1 | 2 | 6 | 2 |
| Colossus + Overcharge | 3 | 3 | 6 | 6 |
| Longshot + Serrated | 2 | 5 | 6 | 5 |
| Hex + Longshot | 5 | 5 | 5 | 4 |
| Overcharge + Volley | 0 | 2 | 5 | 4 |
| Hex + Overcharge | 0 | 2 | 5 | 1 |
| Detonator + Overcharge | 0 | 0 | 5 | 3 |
| Colossus + Detonator | 0 | 0 | 4 | 5 |
| Volley + Volley | 12 | 2 | 3 | 3 |
| Colossus + Volley | 3 | 4 | 3 | 8 |
| Longshot + Overcharge | 6 | 2 | 3 | 2 |
| Catalyst + Volley | 5 | 8 | 0 | 0 |
| Longshot + Volley | 10 | 0 | 0 | 0 |

### Paths in best sets (level 6: one of three at each of two steps)

| Path | Today | A | B, 7 m | B, two thirds |
|---|---|---|---|---|
| ruin | 28 | 28 | 31 | 30 |
| sharpshooter | 6 | 10 | 10 | 17 |
| tempest | 7 | 7 | 6 | 5 |
| barrage | 18 | 2 | 3 | 2 |

### Crowd weapons on a boss, B, 7 m

| Crowd weapon on a boss, per gold | fire: of the Lens | of the Harpoon | arcane: of the Lens | of the Harpoon |
|---|---|---|---|---|
| Gatling | 54% | 43% | 60% | 55% |
| Siege Orb | 33% | 26% | 17% | 16% |
| Tesla Coil | 53% | 42% | 48% | 44% |
| Pulse Obelisk | 44% | 35% | 22% | 20% |
| Mine Layer | 53% | 43% | 24% | 22% |
| Familiar Kiln | 14% | 11% | 9% | 8% |
| Sky Anchor | 46% | 37% | 18% | 17% |


Over 8 times the bare tower: Gatling boss fire 10.3 (Hex, Longshot, Serrated); Gatling swarm arcane 13.2 (Conductor, Brittle, Spin-Up); Gatling mixed fire 17.0 (Volley, Brittle, Spin-Up); Siege Orb boss arcane 13.2 (Hex, Serrated, Spin-Up); Siege Orb swarm arcane 8.9 (Detonator, Volley, Halo); Tesla Coil boss fire 23.4 (Hex, Longshot, Serrated); Tesla Coil boss arcane 36.2 (Hex, Longshot, Serrated); Tesla Coil swarm arcane 8.8 (Volley, Volley, Event); Mine Layer boss arcane 8.4 (Longshot, Serrated, Spin-Up)

### Crowd weapons on a boss, B, two thirds

| Crowd weapon on a boss, per gold | fire: of the Lens | of the Harpoon | arcane: of the Lens | of the Harpoon |
|---|---|---|---|---|
| Gatling | 51% | 39% | 49% | 46% |
| Siege Orb | 26% | 19% | 12% | 11% |
| Tesla Coil | 50% | 38% | 40% | 38% |
| Pulse Obelisk | 37% | 28% | 16% | 15% |
| Mine Layer | 44% | 33% | 19% | 18% |
| Familiar Kiln | 12% | 9% | 7% | 6% |
| Sky Anchor | 43% | 33% | 15% | 14% |


Over 8 times the bare tower: Gatling boss fire 11.8 (Hex, Longshot, Serrated); Gatling swarm arcane 11.0 (Conductor, Brittle, Spin-Up); Siege Orb boss arcane 9.4 (Ramjet, Hex, Serrated); Tesla Coil boss fire 23.4 (Hex, Longshot, Serrated); Tesla Coil boss arcane 36.1 (Hex, Longshot, Serrated); Tesla Coil mixed fire 10.6 (Volley, Spin-Up, Event); Mine Layer boss arcane 8.7 (Longshot, Serrated, Spin-Up); Familiar Kiln boss arcane 8.1 (Swell, Hex, Serrated)

### Crowd weapons on a boss, Today

| Crowd weapon on a boss, per gold | fire: of the Lens | of the Harpoon | arcane: of the Lens | of the Harpoon |
|---|---|---|---|---|
| Gatling | 98% | 110% | 50% | 64% |
| Siege Orb | 32% | 36% | 13% | 17% |
| Tesla Coil | 20% | 22% | 17% | 22% |
| Pulse Obelisk | 43% | 48% | 16% | 20% |
| Mine Layer | 52% | 58% | 24% | 31% |
| Familiar Kiln | 14% | 15% | 8% | 10% |
| Sky Anchor | 45% | 51% | 26% | 34% |


Over 8 times the bare tower: Gatling boss fire 23.5 (Catalyst, Volley, Spin-Up); Gatling boss arcane 14.2 (Hex, Longshot, Volley); Gatling swarm fire 9.8 (Catalyst, Volley, Halo); Gatling swarm arcane 14.2 (Volley, Volley, Brittle); Siege Orb boss arcane 24.4 (Hex, Serrated, Spin-Up); Siege Orb swarm arcane 9.3 (Colossus, Volley, Halo); Tesla Coil boss fire 9.1 (Hex, Longshot, Volley); Tesla Coil boss arcane 30.8 (Longshot, Volley, Volley); Tesla Coil swarm arcane 13.9 (Volley, Volley, Event); Tesla Coil mixed fire 10.2 (Catalyst, Volley, Volley); Pulse Obelisk boss arcane 8.7 (Swell, Hex, Serrated); Mine Layer boss arcane 19.6 (Hex, Longshot, Volley); Familiar Kiln boss arcane 17.6 (Longshot, Volley, Volley); Familiar Kiln swarm fire 16.3 (Mitosis, Longshot, Overcharge); Familiar Kiln swarm arcane 25.6 (Longshot, Volley, Fracture)

### Case by case, Today

| Weapon | Fight | Best set | Paths | Times bare | Per 1000 gold | Best different set | Reaches |
|---|---|---|---|---|---|---|---|
| Gatling | boss, fire | Catalyst, Volley, Spin-Up | barrage, tempest | 23.5 | 3506 | Hex, Longshot, Volley | 50% |
| Gatling | boss, arcane | Hex, Longshot, Volley | sharpshooter, ruin | 14.2 | 2787 | Residue, Volley, Spin-Up | 99% |
| Gatling | swarm, fire | Catalyst, Volley, Halo | barrage, ricochet | 9.8 | 10872 | Volley, Volley, Brittle | 85% |
| Gatling | swarm, arcane | Volley, Volley, Brittle | barrage, ricochet | 14.2 | 10384 | Residue, Volley, Event | 96% |
| Gatling | mixed, fire | Catalyst, Volley, Halo | barrage, tempest | - | 21258 | Volley, Volley, Brittle | 73% |
| Siege Orb | boss, fire | Ramjet, Hex, Serrated | heavyshot, ruin | 3.1 | 1153 | Serrated, Serrated, Spin-Up | 65% |
| Siege Orb | boss, arcane | Hex, Serrated, Spin-Up | heavyshot, ruin | 24.4 | 753 | Ramjet, Colossus, Serrated | 84% |
| Siege Orb | swarm, fire | Colossus, Longshot, Volley | heavyshot, ruin | 4.3 | 18875 | Catalyst, Volley, Halo | 86% |
| Siege Orb | swarm, arcane | Colossus, Volley, Halo | heavyshot, clustershell | 9.3 | 12938 | Volley, Volley, Brittle | 68% |
| Siege Orb | mixed, fire | Catalyst, Volley, Halo | heavyshot, ruin | 6.5 | 25019 | Colossus, Longshot, Volley | 80% |
| Focus Lens | boss, fire | Ramjet, Ramjet, Hex | lens, ruin | 4.3 | 3576 | Ramjet, Swell, Hasten | 76% |
| Focus Lens | boss, arcane | Ramjet, Ramjet, Swell | lens, tempest | 3.7 | 5629 | Ramjet, Hex, Serrated | 98% |
| Focus Lens | swarm, fire | Ramjet, Catalyst, Lance | lens, tempest | 4.7 | 2394 | Ramjet, Longshot, Event | 93% |
| Focus Lens | swarm, arcane | Ramjet, Conductor, Brittle | lens, tempest | 4.9 | 2512 | Ramjet, Longshot, Event | 87% |
| Focus Lens | mixed, fire | Longshot, Overcharge, Event | lens, ruin | 4.8 | 7145 | Ramjet, Catalyst, Lance | 88% |
| Tesla Coil | boss, fire | Hex, Longshot, Volley | barrage, ruin | 9.1 | 700 | Catalyst, Volley, Event | 99% |
| Tesla Coil | boss, arcane | Longshot, Volley, Volley | barrage, tempest | 30.8 | 935 | Residue, Volley, Spin-Up | 87% |
| Tesla Coil | swarm, fire | Volley, Volley, Event | barrage, ruin | 8.0 | 13093 | Longshot, Volley, Overcharge | 96% |
| Tesla Coil | swarm, arcane | Volley, Volley, Event | barrage, tempest | 13.9 | 10081 | Hex, Volley, Brittle | 72% |
| Tesla Coil | mixed, fire | Catalyst, Volley, Volley | barrage, ruin | 10.2 | 16546 | Hex, Volley, Brittle | 73% |
| Pulse Obelisk | boss, fire | Swell, Hex, Serrated | widepulse, ruin | 4.2 | 1538 | Colossus, Overcharge, Serrated | 78% |
| Pulse Obelisk | boss, arcane | Swell, Hex, Serrated | widepulse, ruin | 8.7 | 876 | Swell, Longshot, Fracture | 98% |
| Pulse Obelisk | swarm, fire | Colossus, Longshot, Overcharge | widepulse, ruin | 4.5 | 20956 | Swell, Longshot, Longshot | 84% |
| Pulse Obelisk | swarm, arcane | Colossus, Residue, Hasten | widepulse, resonantpulse | 1.9 | 9554 | Hasten, Hasten, Brittle | 95% |
| Pulse Obelisk | mixed, fire | Colossus, Longshot, Overcharge | widepulse, ruin | 3.2 | 21847 | Longshot, Longshot, Brittle | 94% |
| Mine Layer | boss, fire | Colossus, Hex, Serrated | shapedcharge, ruin | 3.2 | 1855 | Hex, Overcharge, Spin-Up | 74% |
| Mine Layer | boss, arcane | Hex, Longshot, Volley | barrage, ruin | 19.6 | 1330 | Residue, Volley, Spin-Up | 85% |
| Mine Layer | swarm, fire | Colossus, Longshot, Overcharge | shapedcharge, ruin | 3.7 | 19895 | Longshot, Volley, Fracture | 90% |
| Mine Layer | swarm, arcane | Volley, Volley, Brittle | barrage, clustermine | 6.5 | 9672 | Residue, Volley, Spin-Up | 96% |
| Mine Layer | mixed, fire | Longshot, Volley, Brittle | barrage, ruin | 4.8 | 27975 | Catalyst, Volley, Volley | 87% |
| Familiar Kiln | boss, fire | Ramjet, Swell, Longshot | pack, ruin | 4.4 | 492 | Swell, Hex, Volley | 99% |
| Familiar Kiln | boss, arcane | Longshot, Volley, Volley | barrage, brood | 17.6 | 450 | Ramjet, Swell, Longshot | 98% |
| Familiar Kiln | swarm, fire | Mitosis, Longshot, Overcharge | pack, ruin | 16.3 | 24568 | Longshot, Volley, Volley | 59% |
| Familiar Kiln | swarm, arcane | Longshot, Volley, Fracture | sharpshooter, brood | 25.6 | 25311 | Mitosis, Hex, Longshot | 96% |
| Familiar Kiln | mixed, fire | Mitosis, Longshot, Longshot | pack, ruin | - | 47563 | Longshot, Volley, Volley | 40% |
| Sky Anchor | boss, fire | Hex, Hasten, Serrated | starfall, ruin | 3.3 | 1608 | Hex, Hex, Residue | 63% |
| Sky Anchor | boss, arcane | Residue, Volley, Volley | barrage, crater | 7.8 | 1450 | Colossus, Volley, Serrated | 80% |
| Sky Anchor | swarm, fire | Longshot, Volley, Volley | barrage, ruin | 2.9 | 23195 | Colossus, Longshot, Overcharge | 78% |
| Sky Anchor | swarm, arcane | Colossus, Volley, Volley | barrage, crater | 2.9 | 14642 | Volley, Overcharge, Brittle | 62% |
| Sky Anchor | mixed, fire | Longshot, Volley, Volley | barrage, ruin | 3.8 | 25138 | Colossus, Longshot, Overcharge | 77% |
| Harpoon Gun | boss, fire | Hex, Longshot, Serrated | sharpshooter, ruin | 5.0 | 3179 | Longshot, Overcharge, Hasten | 66% |
| Harpoon Gun | boss, arcane | Hex, Longshot, Serrated | sharpshooter, ruin | 4.8 | 4328 | Longshot, Overcharge, Hasten | 77% |
| Harpoon Gun | swarm, fire | Longshot, Longshot, Overcharge | sharpshooter, ruin | 1.8 | 699 | Conductor, Longshot, Hasten | 99% |
| Harpoon Gun | swarm, arcane | Volley, Volley, Hasten | barrage, winch | 3.0 | 769 | Lance, Hasten, Hasten | 96% |
| Harpoon Gun | mixed, fire | Conductor, Longshot, Hasten | sharpshooter, ruin | 3.0 | 4398 | Hex, Longshot, Volley | 86% |

### Case by case, A

| Weapon | Fight | Best set | Paths | Times bare | Per 1000 gold | Best different set | Reaches |
|---|---|---|---|---|---|---|---|
| Gatling | boss, fire | Catalyst, Hasten, Spin-Up | beltfed, tempest | 16.1 | 2424 | Catalyst, Seeker, Volley | 68% |
| Gatling | boss, arcane | Hex, Longshot, Serrated | sharpshooter, ruin | 11.2 | 2227 | Residue, Boomerang, Spin-Up | 98% |
| Gatling | swarm, fire | Catalyst, Volley, Spin-Up | beltfed, ricochet | 7.8 | 8754 | Conductor, Brittle, Spin-Up | 78% |
| Gatling | swarm, arcane | Residue, Volley, Spin-Up | beltfed, ricochet | 10.9 | 8126 | Conductor, Spin-Up, Event | 88% |
| Gatling | mixed, fire | Catalyst, Volley, Spin-Up | beltfed, tempest | - | 20476 | Catalyst, Halo, Hasten | 75% |
| Siege Orb | boss, fire | Ramjet, Hex, Serrated | heavyshot, ruin | 3.1 | 1153 | Serrated, Serrated, Spin-Up | 65% |
| Siege Orb | boss, arcane | Hex, Serrated, Spin-Up | heavyshot, ruin | 24.4 | 753 | Ramjet, Colossus, Serrated | 84% |
| Siege Orb | swarm, fire | Catalyst, Volley, Halo | heavyshot, ruin | 3.5 | 15260 | Colossus, Volley, Overcharge | 92% |
| Siege Orb | swarm, arcane | Colossus, Volley, Halo | heavyshot, clustershell | 8.0 | 11147 | Ramjet, Hex, Halo | 66% |
| Siege Orb | mixed, fire | Catalyst, Volley, Halo | heavyshot, ruin | 5.9 | 22886 | Colossus, Volley, Overcharge | 68% |
| Focus Lens | boss, fire | Ramjet, Ramjet, Hex | lens, ruin | 4.3 | 3576 | Ramjet, Swell, Hasten | 76% |
| Focus Lens | boss, arcane | Ramjet, Ramjet, Swell | lens, tempest | 3.7 | 5629 | Ramjet, Hex, Serrated | 98% |
| Focus Lens | swarm, fire | Ramjet, Catalyst, Lance | lens, tempest | 4.7 | 2394 | Ramjet, Serrated, Event | 79% |
| Focus Lens | swarm, arcane | Ramjet, Conductor, Brittle | lens, tempest | 4.9 | 2512 | Ramjet, Lance, Event | 79% |
| Focus Lens | mixed, fire | Ramjet, Catalyst, Lance | lens, tempest | 3.9 | 6252 | Longshot, Overcharge, Event | 89% |
| Tesla Coil | boss, fire | Hex, Longshot, Serrated | sharpshooter, ruin | 17.0 | 1331 | Longshot, Hasten, Spin-Up | 50% |
| Tesla Coil | boss, arcane | Hex, Longshot, Serrated | sharpshooter, ruin | 61.6 | 1908 | Longshot, Overcharge, Spin-Up | 47% |
| Tesla Coil | swarm, fire | Catalyst, Volley, Event | sharpshooter, ruin | 5.2 | 8488 | Volley, Volley, Overcharge | 77% |
| Tesla Coil | swarm, arcane | Volley, Volley, Event | barrage, tempest | 8.8 | 6357 | Residue, Volley, Spin-Up | 76% |
| Tesla Coil | mixed, fire | Catalyst, Volley, Volley | barrage, ruin | 7.0 | 11395 | Hex, Volley, Event | 82% |
| Pulse Obelisk | boss, fire | Swell, Hex, Serrated | widepulse, ruin | 4.2 | 1538 | Colossus, Overcharge, Serrated | 78% |
| Pulse Obelisk | boss, arcane | Swell, Hex, Serrated | widepulse, ruin | 8.7 | 876 | Swell, Longshot, Fracture | 98% |
| Pulse Obelisk | swarm, fire | Catalyst, Colossus, Colossus | widepulse, ruin | 3.4 | 15800 | Catalyst, Hex, Overcharge | 86% |
| Pulse Obelisk | swarm, arcane | Colossus, Residue, Hasten | widepulse, resonantpulse | 1.9 | 9554 | Hasten, Hasten, Brittle | 95% |
| Pulse Obelisk | mixed, fire | Catalyst, Colossus, Overcharge | widepulse, ruin | 2.9 | 19838 | Catalyst, Hasten, Hasten | 83% |
| Mine Layer | boss, fire | Colossus, Hex, Serrated | shapedcharge, ruin | 3.2 | 1855 | Hex, Overcharge, Spin-Up | 74% |
| Mine Layer | boss, arcane | Hex, Residue, Serrated | shapedcharge, ruin | 14.2 | 986 | Longshot, Serrated, Spin-Up | 98% |
| Mine Layer | swarm, fire | Catalyst, Colossus, Volley | shapedcharge, ruin | 3.3 | 17476 | Volley, Overcharge, Spin-Up | 82% |
| Mine Layer | swarm, arcane | Colossus, Volley, Spin-Up | shapedcharge, clustermine | 6.5 | 9868 | Residue, Volley, Volley | 89% |
| Mine Layer | mixed, fire | Catalyst, Volley, Overcharge | shapedcharge, ruin | 3.9 | 23317 | Colossus, Hex, Volley | 66% |
| Familiar Kiln | boss, fire | Ramjet, Swell, Hex | pack, ruin | 4.1 | 462 | Hex, Serrated, Spin-Up | 68% |
| Familiar Kiln | boss, arcane | Ramjet, Hex, Serrated | pack, ruin | 14.1 | 378 | Swell, Serrated, Spin-Up | 75% |
| Familiar Kiln | swarm, fire | Mitosis, Colossus, Longshot | pack, ruin | 15.9 | 23759 | Swell, Longshot, Overcharge | 22% |
| Familiar Kiln | swarm, arcane | Ricochet, Hex, Overcharge | pack, ruin | 2.7 | 2773 | Hex, Residue, Serrated | 99% |
| Familiar Kiln | mixed, fire | Catalyst, Hex, Overcharge | pack, ruin | 5.1 | 8793 | Catalyst, Longshot, Lance | 77% |
| Sky Anchor | boss, fire | Hex, Hasten, Serrated | starfall, ruin | 3.3 | 1608 | Hex, Hex, Residue | 63% |
| Sky Anchor | boss, arcane | Colossus, Serrated, Spin-Up | starfall, crater | 3.9 | 744 | Hex, Hasten, Serrated | 85% |
| Sky Anchor | swarm, fire | Colossus, Overcharge, Overcharge | starfall, crater | 2.1 | 17136 | Residue, Overcharge, Fracture | 76% |
| Sky Anchor | swarm, arcane | Colossus, Residue, Brittle | starfall, crater | 1.8 | 8959 | Volley, Volley, Hasten | 98% |
| Sky Anchor | mixed, fire | Colossus, Volley, Overcharge | sharpshooter, crater | 2.6 | 17341 | Catalyst, Volley, Hasten | 99% |
| Harpoon Gun | boss, fire | Hex, Longshot, Serrated | sharpshooter, ruin | 5.0 | 3179 | Longshot, Overcharge, Hasten | 66% |
| Harpoon Gun | boss, arcane | Hex, Longshot, Serrated | sharpshooter, ruin | 4.8 | 4328 | Longshot, Overcharge, Hasten | 77% |
| Harpoon Gun | swarm, fire | Longshot, Overcharge, Event | sharpshooter, ruin | 1.9 | 721 | Conductor, Overcharge, Hasten | 94% |
| Harpoon Gun | swarm, arcane | Lance, Hasten, Hasten | sharpshooter, winch | 2.8 | 737 | Overcharge, Hasten, Fracture | 89% |
| Harpoon Gun | mixed, fire | Longshot, Overcharge, Hasten | sharpshooter, ruin | 2.8 | 4240 | Hex, Longshot, Volley | 89% |

### Case by case, B, 7 m

| Weapon | Fight | Best set | Paths | Times bare | Per 1000 gold | Best different set | Reaches |
|---|---|---|---|---|---|---|---|
| Gatling | boss, fire | Hex, Longshot, Serrated | sharpshooter, ruin | 10.3 | 1370 | Hex, Boomerang, Spin-Up | 75% |
| Gatling | boss, arcane | Residue, Boomerang, Spin-Up | beltfed, tempest | 7.0 | 2391 | Hex, Longshot, Serrated | 93% |
| Gatling | swarm, fire | Conductor, Volley, Spin-Up | beltfed, tempest | 7.1 | 8014 | Conductor, Hasten, Brittle | 80% |
| Gatling | swarm, arcane | Conductor, Brittle, Spin-Up | beltfed, tempest | 13.2 | 9709 | Residue, Volley, Spin-Up | 84% |
| Gatling | mixed, fire | Volley, Brittle, Spin-Up | beltfed, tempest | 17.0 | 13560 | Conductor, Volley, Hasten | 74% |
| Siege Orb | boss, fire | Hex, Serrated, Spin-Up | heavyshot, ruin | 3.4 | 839 | Conductor, Serrated, Serrated | 70% |
| Siege Orb | boss, arcane | Hex, Serrated, Spin-Up | heavyshot, ruin | 13.2 | 688 | Mitosis, Serrated, Serrated | 67% |
| Siege Orb | swarm, fire | Colossus, Volley, Overcharge | heavyshot, ruin | 3.1 | 13996 | Detonator, Volley, Halo | 93% |
| Siege Orb | swarm, arcane | Detonator, Volley, Halo | heavyshot, clustershell | 8.9 | 12230 | Colossus, Residue, Halo | 60% |
| Siege Orb | mixed, fire | Detonator, Volley, Overcharge | heavyshot, ruin | 4.3 | 16392 | Mitosis, Detonator, Colossus | 86% |
| Focus Lens | boss, fire | Hex, Overcharge, Serrated | lens, ruin | 3.1 | 2535 | Swell, Hex, Hasten | 93% |
| Focus Lens | boss, arcane | Hex, Overcharge, Serrated | lens, ruin | 2.6 | 3968 | Swell, Hex, Hasten | 100% |
| Focus Lens | swarm, fire | Hex, Lance, Event | lens, ruin | 3.8 | 1848 | Overcharge, Serrated, Event | 98% |
| Focus Lens | swarm, arcane | Conductor, Hasten, Brittle | lens, tempest | 3.9 | 1999 | Overcharge, Lance, Event | 82% |
| Focus Lens | mixed, fire | Longshot, Overcharge, Event | lens, ruin | 3.9 | 5650 | Halo, Hasten, Resonance | 97% |
| Tesla Coil | boss, fire | Hex, Longshot, Serrated | sharpshooter, ruin | 23.4 | 1331 | Longshot, Hasten, Spin-Up | 50% |
| Tesla Coil | boss, arcane | Hex, Longshot, Serrated | sharpshooter, ruin | 36.2 | 1908 | Longshot, Overcharge, Spin-Up | 47% |
| Tesla Coil | swarm, fire | Volley, Volley, Event | barrage, ruin | 4.9 | 8026 | Hex, Volley, Brittle | 75% |
| Tesla Coil | swarm, arcane | Volley, Volley, Event | barrage, tempest | 8.8 | 6357 | Conductor, Volley, Brittle | 77% |
| Tesla Coil | mixed, fire | Volley, Volley, Event | barrage, ruin | 5.3 | 8320 | Hex, Volley, Brittle | 99% |
| Pulse Obelisk | boss, fire | Swell, Hex, Serrated | widepulse, ruin | 4.4 | 1108 | Colossus, Overcharge, Serrated | 73% |
| Pulse Obelisk | boss, arcane | Swell, Longshot, Fracture | widepulse, resonantpulse | 5.2 | 856 | Swell, Hex, Serrated | 95% |
| Pulse Obelisk | swarm, fire | Detonator, Colossus, Overcharge | widepulse, ruin | 3.2 | 14833 | Detonator, Longshot, Longshot | 82% |
| Pulse Obelisk | swarm, arcane | Detonator, Hasten, Hasten | widepulse, resonantpulse | 2.4 | 12339 | Conductor, Detonator, Brittle | 95% |
| Pulse Obelisk | mixed, fire | Detonator, Colossus, Overcharge | widepulse, ruin | 2.4 | 16623 | Catalyst, Overcharge, Serrated | 94% |
| Mine Layer | boss, fire | Hex, Serrated, Spin-Up | shapedcharge, ruin | 3.4 | 1353 | Conductor, Colossus, Hex | 78% |
| Mine Layer | boss, arcane | Longshot, Serrated, Spin-Up | sharpshooter, ruin | 8.4 | 962 | Hex, Residue, Serrated | 97% |
| Mine Layer | swarm, fire | Colossus, Volley, Overcharge | shapedcharge, ruin | 3.1 | 16558 | Detonator, Volley, Spin-Up | 83% |
| Mine Layer | swarm, arcane | Detonator, Colossus, Volley | shapedcharge, clustermine | 7.8 | 11835 | Residue, Volley, Volley | 74% |
| Mine Layer | mixed, fire | Detonator, Volley, Overcharge | shapedcharge, ruin | 3.0 | 17832 | Colossus, Hex, Volley | 87% |
| Familiar Kiln | boss, fire | Swell, Hex, Lance | pack, ruin | 4.5 | 356 | Hex, Serrated, Spin-Up | 74% |
| Familiar Kiln | boss, arcane | Swell, Hex, Serrated | pack, ruin | 7.9 | 358 | Swell, Hasten, Spin-Up | 64% |
| Familiar Kiln | swarm, fire | Colossus, Longshot, Overcharge | pack, ruin | 3.7 | 5858 | Mitosis, Longshot, Longshot | 72% |
| Familiar Kiln | swarm, arcane | Ricochet, Hex, Overcharge | pack, ruin | 3.3 | 3336 | Mitosis, Hex, Residue | 83% |
| Familiar Kiln | mixed, fire | Hex, Overcharge, Lance | pack, ruin | 3.4 | 6367 | Conductor, Hex, Spin-Up | 90% |
| Sky Anchor | boss, fire | Hex, Serrated, Spin-Up | starfall, ruin | 3.6 | 1176 | Conductor, Hex, Hasten | 81% |
| Sky Anchor | boss, arcane | Colossus, Serrated, Spin-Up | starfall, crater | 3.4 | 727 | Detonator, Hasten, Serrated | 97% |
| Sky Anchor | swarm, fire | Detonator, Colossus, Overcharge | starfall, crater | 2.3 | 18346 | Overcharge, Overcharge, Overcharge | 81% |
| Sky Anchor | swarm, arcane | Detonator, Hasten, Spin-Up | starfall, crater | 2.0 | 10083 | Colossus, Residue, Brittle | 89% |
| Sky Anchor | mixed, fire | Hex, Volley, Overcharge | sharpshooter, ruin | 2.5 | 16001 | Detonator, Colossus, Overcharge | 99% |
| Harpoon Gun | boss, fire | Hex, Longshot, Serrated | sharpshooter, ruin | 5.0 | 3179 | Mitosis, Mitosis, Longshot | 76% |
| Harpoon Gun | boss, arcane | Hex, Longshot, Serrated | sharpshooter, ruin | 4.8 | 4328 | Mitosis, Longshot, Overcharge | 91% |
| Harpoon Gun | swarm, fire | Longshot, Overcharge, Event | sharpshooter, ruin | 1.9 | 721 | Longshot, Hasten, Brittle | 89% |
| Harpoon Gun | swarm, arcane | Lance, Hasten, Hasten | sharpshooter, winch | 2.8 | 737 | Overcharge, Hasten, Fracture | 89% |
| Harpoon Gun | mixed, fire | Mitosis, Longshot, Hasten | sharpshooter, ruin | 3.7 | 5193 | Longshot, Overcharge, Resonance | 88% |

### Case by case, B, two thirds

| Weapon | Fight | Best set | Paths | Times bare | Per 1000 gold | Best different set | Reaches |
|---|---|---|---|---|---|---|---|
| Gatling | boss, fire | Hex, Longshot, Serrated | sharpshooter, ruin | 11.8 | 1520 | Mitosis, Longshot, Spin-Up | 75% |
| Gatling | boss, arcane | Hex, Longshot, Serrated | sharpshooter, ruin | 7.8 | 2544 | Residue, Boomerang, Spin-Up | 94% |
| Gatling | swarm, fire | Conductor, Volley, Spin-Up | beltfed, tempest | 5.6 | 8018 | Conductor, Hasten, Brittle | 82% |
| Gatling | swarm, arcane | Conductor, Brittle, Spin-Up | beltfed, tempest | 11.0 | 8982 | Residue, Volley, Spin-Up | 89% |
| Gatling | mixed, fire | Hex, Spin-Up, Event | beltfed, ruin | - | 9310 | Catalyst, Serrated, Event | 94% |
| Siege Orb | boss, fire | Conductor, Hex, Serrated | heavyshot, ruin | 3.2 | 757 | Ramjet, Serrated, Serrated | 72% |
| Siege Orb | boss, arcane | Ramjet, Hex, Serrated | heavyshot, ruin | 9.4 | 628 | Mitosis, Serrated, Spin-Up | 80% |
| Siege Orb | swarm, fire | Colossus, Volley, Overcharge | heavyshot, ruin | 3.0 | 14919 | Mitosis, Detonator, Colossus | 89% |
| Siege Orb | swarm, arcane | Detonator, Swell, Volley | heavyshot, clustershell | 5.5 | 7916 | Detonator, Halo, Spin-Up | 95% |
| Siege Orb | mixed, fire | Detonator, Colossus, Volley | heavyshot, ruin | 2.8 | 9873 | Mitosis, Detonator, Overcharge | 98% |
| Focus Lens | boss, fire | Ramjet, Hex, Overcharge | lens, ruin | 3.1 | 2964 | Hex, Hasten, Serrated | 97% |
| Focus Lens | boss, arcane | Ramjet, Hex, Hasten | lens, tempest | 3.0 | 5238 | Hex, Overcharge, Serrated | 88% |
| Focus Lens | swarm, fire | Ramjet, Overcharge, Event | lens, ruin | 3.8 | 2153 | Lance, Serrated, Event | 92% |
| Focus Lens | swarm, arcane | Conductor, Hasten, Brittle | lens, tempest | 4.0 | 2280 | Overcharge, Lance, Event | 83% |
| Focus Lens | mixed, fire | Longshot, Lance, Resonance | lens, ruin | 3.2 | 3851 | Detonator, Hex, Resonance | 95% |
| Tesla Coil | boss, fire | Hex, Longshot, Serrated | sharpshooter, ruin | 23.4 | 1478 | Longshot, Overcharge, Hasten | 50% |
| Tesla Coil | boss, arcane | Hex, Longshot, Serrated | sharpshooter, ruin | 36.1 | 2098 | Longshot, Overcharge, Spin-Up | 47% |
| Tesla Coil | swarm, fire | Volley, Volley, Event | barrage, ruin | 3.9 | 7427 | Mitosis, Spin-Up, Event | 83% |
| Tesla Coil | swarm, arcane | Volley, Volley, Event | barrage, tempest | 7.2 | 6040 | Hex, Volley, Brittle | 83% |
| Tesla Coil | mixed, fire | Volley, Spin-Up, Event | sharpshooter, ruin | 10.6 | 6288 | Colossus, Brittle, Spin-Up | 87% |
| Pulse Obelisk | boss, fire | Swell, Hex, Serrated | widepulse, ruin | 4.4 | 1101 | Colossus, Overcharge, Serrated | 73% |
| Pulse Obelisk | boss, arcane | Swell, Longshot, Fracture | widepulse, resonantpulse | 5.1 | 849 | Swell, Hex, Serrated | 95% |
| Pulse Obelisk | swarm, fire | Detonator, Colossus, Overcharge | widepulse, ruin | 2.8 | 14965 | Catalyst, Overcharge, Serrated | 83% |
| Pulse Obelisk | swarm, arcane | Detonator, Overcharge, Hasten | widepulse, resonantpulse | 2.6 | 12866 | Conductor, Detonator, Colossus | 83% |
| Pulse Obelisk | mixed, fire | Detonator, Colossus, Overcharge | widepulse, ruin | 2.8 | 18649 | Conductor, Detonator, Hasten | 80% |
| Mine Layer | boss, fire | Hex, Serrated, Spin-Up | shapedcharge, ruin | 3.5 | 1300 | Conductor, Colossus, Hex | 77% |
| Mine Layer | boss, arcane | Longshot, Serrated, Spin-Up | sharpshooter, ruin | 8.7 | 992 | Hex, Residue, Serrated | 94% |
| Mine Layer | swarm, fire | Colossus, Volley, Overcharge | shapedcharge, ruin | 3.3 | 16649 | Detonator, Longshot, Overcharge | 87% |
| Mine Layer | swarm, arcane | Detonator, Colossus, Volley | shapedcharge, clustermine | 7.3 | 12985 | Residue, Volley, Volley | 70% |
| Mine Layer | mixed, fire | Detonator, Colossus, Volley | shapedcharge, ruin | 3.5 | 14419 | Hex, Volley, Overcharge | 83% |
| Familiar Kiln | boss, fire | Swell, Hex, Spin-Up | pack, ruin | 5.1 | 351 | Swell, Longshot, Serrated | 75% |
| Familiar Kiln | boss, arcane | Swell, Hex, Serrated | pack, ruin | 8.1 | 349 | Ramjet, Swell, Spin-Up | 67% |
| Familiar Kiln | swarm, fire | Swell, Longshot, Overcharge | pack, ruin | 4.2 | 6527 | Mitosis, Longshot, Longshot | 66% |
| Familiar Kiln | swarm, arcane | Residue, Volley, Volley | sharpshooter, brood | 3.5 | 3644 | Ricochet, Hex, Overcharge | 96% |
| Familiar Kiln | mixed, fire | Hex, Lance, Resonance | pack, ruin | 3.5 | 6056 | Conductor, Overcharge, Resonance | 92% |
| Sky Anchor | boss, fire | Conductor, Hex, Residue | sharpshooter, ruin | 2.6 | 1287 | Hex, Serrated, Spin-Up | 94% |
| Sky Anchor | boss, arcane | Residue, Hasten, Spin-Up | sharpshooter, crater | 2.6 | 775 | Conductor, Residue, Residue | 90% |
| Sky Anchor | swarm, fire | Colossus, Volley, Overcharge | sharpshooter, crater | 2.3 | 19615 | Detonator, Longshot, Overcharge | 83% |
| Sky Anchor | swarm, arcane | Colossus, Volley, Brittle | sharpshooter, crater | 2.5 | 11631 | Volley, Hasten, Hasten | 87% |
| Sky Anchor | mixed, fire | Colossus, Volley, Overcharge | sharpshooter, crater | 2.3 | 17420 | Detonator, Colossus, Longshot | 83% |
| Harpoon Gun | boss, fire | Mitosis, Hex, Serrated | sharpshooter, ruin | 4.5 | 3930 | Longshot, Hasten, Serrated | 81% |
| Harpoon Gun | boss, arcane | Mitosis, Hex, Serrated | sharpshooter, ruin | 4.4 | 5523 | Mitosis, Mitosis, Longshot | 88% |
| Harpoon Gun | swarm, fire | Longshot, Overcharge, Event | sharpshooter, ruin | 1.9 | 678 | Longshot, Hasten, Brittle | 96% |
| Harpoon Gun | swarm, arcane | Hasten, Hasten, Fracture | sharpshooter, winch | 3.0 | 786 | Residue, Lance, Hasten | 78% |
| Harpoon Gun | mixed, fire | Mitosis, Longshot, Hasten | sharpshooter, ruin | 4.5 | 2760 | Residue, Longshot, Resonance | 75% |
