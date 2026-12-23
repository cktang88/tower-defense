# Rune search: which sets a min-maxer would build

One tower at level 6 with three runes, 45 cases: nine weapons, against one juggernaut and a swarm (fire and arcane) and a mixed crowd (fire). A search tries about 200 to 350 sets a case and ranks them by damage per gold. "Different" means at least two of the three runes differ. The goal is 30 of 45 cases where a different set reaches 83% of the best, and no crowd weapon above 60% of the Focus Lens per gold on a boss.

**This page replaces the first version.** Its boss figures for the two rules (16 to 18 of 18) and for five changes (14 to 16) were too high, and its B did not keep the 60% limit. The search had picked each tower's paths on paper. Its trial copy of the Ruin rule had not told the paper, and the paper is wrong by up to 70% for some sets. Now the four best path pairs on paper fight for it.

**How sure is it.** The leaders of each run fought again on seeds the search never saw (12 for a boss, 6 for a swarm, 4 for a mixed crowd), twice with different seeds. Both counts are given. Most differ by up to 2 between the two, some by 3. The search itself still trusts the paper for paths, so it can miss a set. One map, one level.

## Result

"Today" is the game with every switch off, "B" every rune and element switch of the second round. "RUNES2" is the package as built in 1eeb130; "first build" is a51433c, before the last three rules. Today, B and the first build ran on the rules of a51433c. In spot checks today's numbers are the same on 1eeb130.

| 7 m, standing | bosses (18) | swarms (18) | mixed (9) | all (45) | highest crowd weapon, share of the Lens |
|---|---|---|---|---|---|
| Today | 8, 7 | 10, 10 | 7, 6 | 25, 23 | 98% |
| B | 8, 8 | 9, 9 | 6, 7 | 23, 24 | 80% |
| RUNES2, first build | 12, 11 | 8, 11 | 6, 5 | 26, 27 | 81% |
| **RUNES2** | **14, 13** | 9, 12 | 6, 5 | **29, 30** | **60%** |

| Two thirds of the range, standing | bosses (18) | swarms (18) | mixed (9) | all (45) | highest crowd weapon |
|---|---|---|---|---|---|
| Today | 9, 9 | 12, 13 | 7, 4 | 28, 26 | 58% |
| B | 6, 7 | 11, 10 | 7, 6 | 24, 23 | 51% |
| RUNES2, first build | 14, 14 | 11, 10 | 5, 7 | 30, 31 | 65% |
| **RUNES2** | **15, 15** | 11, 10 | 6, 6 | **32, 31** | **46%** |

| 7 m, walking past the tower | bosses (18) | swarms (18) | highest crowd weapon |
|---|---|---|---|
| Today | 9, 9 | 10, 11 | 66% |
| **RUNES2** | **13, 13** | **13, 15** | **56%** |

(The walking swarm ran on a trial copy of the same rules.)

- **Bosses are the gain**: from 8 to 14 of 18. Hex with Serrated leads 1 case, not 14 as with B.
- **Standing swarms are as varied as today, walking ones more.** The first build does as well there (13, 15), so the gain is the package's, not that of Longshot's new share.
- **No rune passes 40%.** Today Volley is in 65% of the best sets that could have it.
- **Rail Slug is in no best set at either distance**, nor is Ricochet. Seeker and Resonance Crystal lead only from two thirds of the range (1 and 2 cases).
- **One clear best set is left** on arcane bosses at 7 m: Siege Orb with Swell, Longshot and Halo (the next set reaches 46 to 51%), Mine Layer and Pulse Obelisk with Longshot and Serrated (62 to 65%). None is near the Focus Lens.

**What it costs.** The best sets do less damage per gold than today's best: about 36% less on a boss, 29% less in a swarm, 33% less in a mixed crowd (the mean over the cases at 7 m). The Focus Lens loses 30 to 41% on a boss, the Harpoon Gun 13 to 17%. The Familiar Kiln loses most: 61 to 82% in swarms, 74% in a mixed crowd. Against B only bosses change, by 24%. Enemy health needs a look before RUNES2 goes live.

## The last three rules

| Rule | Number | Reason |
|---|---|---|
| Halo: each further lap of a shot does less to the same enemy | half, never under 10% | since f63e097 the ring runs through the target. Ramjet, Halo and Spin-Up gave the arcane Gatling 80% of the Lens on a boss. At 40% less it still had 63 to 64% |
| Catalyst: a tower sets off the same enemy only so often | once in 0.5 s | a fire Gatling with Serrated and Spin-Up renewed burn and bleed with every shot and cashed them at once: 81% of the Lens, now 51%. Less damage did not help: at about half it still had 61% |
| Longshot: what the other enemies take | 40%, not 20% | 30%, 40% and 60% gave the same variety (9 to 12 of 18), so this is a middle choice, not a proven one |

Catalyst counts for each tower alone. Two or three such Gatlings do 45% and 42% of what two or three Lenses do per gold, one does 53%.

**Which rule of B costs swarms variety** (paths still on paper, before the last three rules, 18 cases): all on 9 and 9; without the Longshot rule 14 and 13; without Catalyst's 11 and 12. On an older version the others hardly mattered: without Conductor 11, 10, without Detonator 10, 10, without Volley 8, 11, where all on gave 10, 10. Mitosis, armour against burns, Arcane's gap, Ricochet, Ramjet, Halo, Seeker and Fracture were not switched off one by one.

## Repeat it

`tools/balance/breaker.sh 0|A|B|2 <folder> 4` (about 4 minutes on four cores; 2 is RUNES2, `DIST=0.667` two thirds of the range, `WALK=1` walking), then the same line with `RESCORE=<folder>` and a new folder, `SEED0=61` for the second seeds. Then, with the same switches set, `node --import tsx tools/balance/breaker-table.mts <new folder>`. Raw numbers: `rune-search.json`. All tables below are from the first seeds.

| | Today | B | RUNES2, 7 m | RUNES2, two thirds |
|---|---|---|---|---|
| Different set at 83% or more | 25 of 45 | 23 of 45 | 29 of 45 | 32 of 45 |
| bosses (of 18) | 8 | 8 | 14 | 15 |
| swarms (of 18) | 10 | 9 | 9 | 11 |
| mixed (of 9) | 7 | 6 | 6 | 6 |
| share it reaches on average | 84% | 83% | 84% | 84% |
| cases over 8 times the bare tower | 16 | 10 | 8 | 6 |

### How often a rune is in the best set, of the cases where it does something

| Rune | Today | B | RUNES2, 7 m | RUNES2, two thirds |
|---|---|---|---|---|
| Longshot Scope | 49% (22) | 27% (12) | 33% (15) | 29% (13) |
| Spin-Up Barrels | 7% (2) | 33% (10) | 33% (10) | 37% (11) |
| Volley | 65% (26) | 30% (12) | 33% (13) | 38% (15) |
| Detonator | 0% (0) | 29% (10) | 29% (10) | 17% (6) |
| Halo | 33% (5) | 27% (4) | 27% (4) | 20% (3) |
| Overcharge | 16% (7) | 31% (14) | 27% (12) | 22% (10) |
| Hasten | 9% (4) | 13% (6) | 22% (10) | 13% (6) |
| Hex Mark | 22% (10) | 40% (18) | 22% (10) | 18% (8) |
| Boomerang | 0% (0) | 0% (0) | 20% (1) | 20% (1) |
| Swell | 13% (4) | 20% (6) | 20% (6) | 13% (4) |
| Colossus | 18% (8) | 16% (7) | 20% (9) | 29% (13) |
| Event Horizon | 20% (6) | 17% (5) | 17% (5) | 17% (5) |
| Serrated Edge | 18% (8) | 33% (15) | 13% (6) | 16% (7) |
| Lance Tip | 5% (1) | 10% (2) | 10% (2) | 5% (1) |
| Residue | 4% (2) | 2% (1) | 9% (4) | 11% (5) |
| Brittle Hex | 7% (3) | 9% (4) | 9% (4) | 7% (3) |
| Mitosis | 0% (0) | 0% (0) | 8% (2) | 20% (5) |
| Fracture | 0% (0) | 3% (1) | 8% (3) | 10% (4) |
| Conductor | 2% (1) | 4% (2) | 4% (2) | 9% (4) |
| Catalyst | 13% (6) | 0% (0) | 4% (2) | 2% (1) |
| Ricochet | 0% (0) | 10% (1) | 0% (0) | 0% (0) |
| Ramjet | 30% (6) | 5% (1) | 0% (0) | 15% (3) |
| Seeker | 0% (0) | 0% (0) | 0% (0) | 10% (1) |
| Resonance Crystal | 0% (0) | 0% (0) | 0% (0) | 4% (2) |
| Rail Slug | 0% (0) | 0% (0) | 0% (0) | 0% (0) |

### Pairs in at least five best sets of a run

| Pair | Today | B | RUNES2, 7 m | RUNES2, two thirds |
|---|---|---|---|---|
| Longshot + Overcharge | 7 | 3 | 6 | 3 |
| Colossus + Overcharge | 3 | 5 | 5 | 6 |
| Detonator + Overcharge | 0 | 6 | 5 | 2 |
| Longshot + Serrated | 2 | 6 | 4 | 5 |
| Colossus + Detonator | 0 | 5 | 4 | 4 |
| Hex + Longshot | 3 | 5 | 3 | 2 |
| Volley + Volley | 11 | 2 | 3 | 3 |
| Colossus + Volley | 3 | 3 | 3 | 8 |
| Serrated + Spin-Up | 0 | 5 | 2 | 1 |
| Hex + Serrated | 7 | 14 | 1 | 1 |
| Catalyst + Volley | 6 | 0 | 0 | 0 |
| Longshot + Volley | 13 | 0 | 0 | 0 |

### Paths in best sets (level 6: one of three at each of two steps)

| Path | Today | B | RUNES2, 7 m | RUNES2, two thirds |
|---|---|---|---|---|
| ruin | 27 | 31 | 22 | 22 |
| tempest | 11 | 7 | 9 | 9 |
| barrage | 23 | 4 | 6 | 4 |
| sharpshooter | 3 | 7 | 5 | 12 |

### Crowd weapons on a boss, RUNES2, 7 m

| Crowd weapon on a boss, per gold | fire: of the Lens | of the Harpoon | arcane: of the Lens | of the Harpoon |
|---|---|---|---|---|
| Gatling | 51% | 39% | 60% | 58% |
| Siege Orb | 32% | 25% | 27% | 26% |
| Tesla Coil | 16% | 12% | 12% | 11% |
| Pulse Obelisk | 47% | 36% | 29% | 27% |
| Mine Layer | 43% | 32% | 29% | 27% |
| Familiar Kiln | 13% | 10% | 7% | 7% |
| Sky Anchor | 35% | 27% | 24% | 23% |


Over 8 times the bare tower: Gatling boss fire 8.1 (Catalyst, Serrated, Spin-Up); Gatling swarm arcane 11.9 (Residue, Volley, Spin-Up); Gatling mixed fire 15.8 (Volley, Brittle, Spin-Up); Siege Orb boss arcane 13.8 (Swell, Longshot, Halo); Siege Orb swarm arcane 9.3 (Detonator, Volley, Halo); Tesla Coil boss arcane 8.6 (Longshot, Overcharge, Serrated); Tesla Coil swarm arcane 9.1 (Volley, Volley, Event); Mine Layer boss arcane 9.3 (Longshot, Serrated, Spin-Up)

### Crowd weapons on a boss, Today

| Crowd weapon on a boss, per gold | fire: of the Lens | of the Harpoon | arcane: of the Lens | of the Harpoon |
|---|---|---|---|---|
| Gatling | 98% | 110% | 72% | 81% |
| Siege Orb | 32% | 36% | 14% | 16% |
| Tesla Coil | 20% | 23% | 17% | 19% |
| Pulse Obelisk | 43% | 48% | 16% | 17% |
| Mine Layer | 52% | 58% | 24% | 27% |
| Familiar Kiln | 14% | 15% | 10% | 11% |
| Sky Anchor | 45% | 51% | 26% | 29% |


Over 8 times the bare tower: Gatling boss fire 22.8 (Catalyst, Volley, Spin-Up); Gatling boss arcane 20.6 (Hex, Longshot, Volley); Gatling swarm fire 8.4 (Catalyst, Volley, Halo); Gatling swarm arcane 15.2 (Volley, Volley, Brittle); Siege Orb boss arcane 19.2 (Hex, Halo, Serrated); Siege Orb swarm arcane 9.4 (Colossus, Volley, Halo); Tesla Coil boss fire 9.5 (Catalyst, Volley, Spin-Up); Tesla Coil boss arcane 30.8 (Longshot, Volley, Volley); Tesla Coil swarm arcane 13.3 (Volley, Volley, Event); Tesla Coil mixed fire 9.4 (Catalyst, Volley, Event); Pulse Obelisk boss arcane 8.7 (Swell, Hex, Serrated); Mine Layer boss arcane 19.6 (Hex, Longshot, Volley); Familiar Kiln boss arcane 20.5 (Ramjet, Longshot, Volley); Familiar Kiln swarm fire 10.2 (Longshot, Volley, Volley); Familiar Kiln swarm arcane 18.5 (Longshot, Volley, Volley); Familiar Kiln mixed fire 14.2 (Longshot, Volley, Volley)

### Case by case, Today

| Weapon | Fight | Best set | Paths | Times bare | Per 1000 gold | Best different set | Reaches |
|---|---|---|---|---|---|---|---|
| Gatling | boss, fire | Catalyst, Volley, Spin-Up | barrage, tempest | 22.8 | 3506 | Hex, Longshot, Volley | 72% |
| Gatling | boss, arcane | Hex, Longshot, Volley | barrage, ruin | 20.6 | 4047 | Volley, Halo, Spin-Up | 79% |
| Gatling | swarm, fire | Catalyst, Volley, Halo | barrage, tempest | 8.4 | 15754 | Volley, Volley, Brittle | 87% |
| Gatling | swarm, arcane | Volley, Volley, Brittle | barrage, tempest | 15.2 | 15058 | Residue, Volley, Halo | 82% |
| Gatling | mixed, fire | Catalyst, Volley, Halo | barrage, tempest | - | 21273 | Catalyst, Hasten, Spin-Up | 64% |
| Siege Orb | boss, fire | Ramjet, Hex, Serrated | heavyshot, ruin | 3.1 | 1153 | Hex, Halo, Spin-Up | 78% |
| Siege Orb | boss, arcane | Hex, Halo, Serrated | heavyshot, ruin | 19.2 | 778 | Ramjet, Serrated, Spin-Up | 82% |
| Siege Orb | swarm, fire | Colossus, Longshot, Volley | heavyshot, ruin | 4.3 | 18875 | Catalyst, Volley, Halo | 90% |
| Siege Orb | swarm, arcane | Colossus, Volley, Halo | heavyshot, ruin | 9.4 | 13324 | Volley, Volley, Brittle | 71% |
| Siege Orb | mixed, fire | Catalyst, Volley, Halo | barrage, ruin | 5.6 | 23764 | Colossus, Longshot, Volley | 86% |
| Focus Lens | boss, fire | Ramjet, Ramjet, Hex | lens, ruin | 4.3 | 3576 | Ramjet, Swell, Hasten | 76% |
| Focus Lens | boss, arcane | Ramjet, Ramjet, Swell | lens, tempest | 3.7 | 5629 | Ramjet, Hex, Serrated | 98% |
| Focus Lens | swarm, fire | Ramjet, Longshot, Event | lens, ruin | 5.2 | 3453 | Ramjet, Ramjet, Catalyst | 69% |
| Focus Lens | swarm, arcane | Longshot, Overcharge, Event | lens, ruin | 5.4 | 2642 | Ramjet, Conductor, Brittle | 95% |
| Focus Lens | mixed, fire | Longshot, Overcharge, Event | lens, ruin | 4.2 | 7224 | Ramjet, Ramjet, Catalyst | 94% |
| Tesla Coil | boss, fire | Catalyst, Volley, Spin-Up | barrage, tempest | 9.5 | 729 | Hex, Longshot, Volley | 96% |
| Tesla Coil | boss, arcane | Longshot, Volley, Volley | barrage, tempest | 30.8 | 935 | Residue, Volley, Spin-Up | 87% |
| Tesla Coil | swarm, fire | Volley, Volley, Event | barrage, ruin | 8.0 | 13093 | Longshot, Volley, Overcharge | 96% |
| Tesla Coil | swarm, arcane | Volley, Volley, Event | barrage, tempest | 13.3 | 10081 | Residue, Volley, Spin-Up | 67% |
| Tesla Coil | mixed, fire | Catalyst, Volley, Event | barrage, ruin | 9.4 | 14953 | Volley, Volley, Brittle | 79% |
| Pulse Obelisk | boss, fire | Swell, Hex, Serrated | widepulse, ruin | 4.1 | 1538 | Colossus, Overcharge, Serrated | 78% |
| Pulse Obelisk | boss, arcane | Swell, Hex, Serrated | widepulse, ruin | 8.7 | 876 | Swell, Longshot, Fracture | 98% |
| Pulse Obelisk | swarm, fire | Colossus, Longshot, Overcharge | widepulse, ruin | 4.3 | 20956 | Swell, Longshot, Longshot | 84% |
| Pulse Obelisk | swarm, arcane | Colossus, Residue, Hasten | widepulse, resonantpulse | 1.9 | 9554 | Hasten, Hasten, Brittle | 95% |
| Pulse Obelisk | mixed, fire | Colossus, Longshot, Overcharge | widepulse, ruin | 3.3 | 21874 | Longshot, Longshot, Brittle | 90% |
| Mine Layer | boss, fire | Colossus, Hex, Serrated | shapedcharge, ruin | 4.9 | 1855 | Hex, Overcharge, Spin-Up | 74% |
| Mine Layer | boss, arcane | Hex, Longshot, Volley | barrage, ruin | 19.6 | 1330 | Longshot, Serrated, Spin-Up | 92% |
| Mine Layer | swarm, fire | Colossus, Longshot, Overcharge | shapedcharge, ruin | 3.7 | 19895 | Colossus, Volley, Volley | 89% |
| Mine Layer | swarm, arcane | Volley, Volley, Brittle | barrage, tempest | 6.3 | 13867 | Residue, Volley, Spin-Up | 67% |
| Mine Layer | mixed, fire | Longshot, Volley, Brittle | shapedcharge, ruin | 4.1 | 23721 | Catalyst, Volley, Volley | 88% |
| Familiar Kiln | boss, fire | Ramjet, Swell, Longshot | pack, ruin | 4.4 | 492 | Swell, Hex, Volley | 99% |
| Familiar Kiln | boss, arcane | Ramjet, Longshot, Volley | barrage, tempest | 20.5 | 537 | Ramjet, Hex, Serrated | 70% |
| Familiar Kiln | swarm, fire | Longshot, Volley, Volley | barrage, brood | 10.2 | 15663 | Catalyst, Longshot, Overcharge | 81% |
| Familiar Kiln | swarm, arcane | Longshot, Volley, Volley | barrage, brood | 18.5 | 19143 | Longshot, Longshot, Overcharge | 78% |
| Familiar Kiln | mixed, fire | Longshot, Volley, Volley | barrage, brood | 14.2 | 22006 | Mitosis, Longshot, Overcharge | 84% |
| Sky Anchor | boss, fire | Hex, Hasten, Serrated | starfall, ruin | 2.8 | 1608 | Hex, Volley, Spin-Up | 87% |
| Sky Anchor | boss, arcane | Residue, Volley, Volley | barrage, crater | 4.8 | 1450 | Colossus, Volley, Serrated | 80% |
| Sky Anchor | swarm, fire | Longshot, Volley, Volley | barrage, ruin | 3.0 | 23195 | Colossus, Longshot, Overcharge | 91% |
| Sky Anchor | swarm, arcane | Colossus, Volley, Volley | barrage, crater | 2.9 | 14642 | Volley, Hasten, Brittle | 76% |
| Sky Anchor | mixed, fire | Longshot, Volley, Overcharge | barrage, ruin | 2.7 | 27071 | Colossus, Volley, Volley | 87% |
| Harpoon Gun | boss, fire | Hex, Longshot, Serrated | sharpshooter, ruin | 5.0 | 3179 | Volley, Overcharge, Serrated | 93% |
| Harpoon Gun | boss, arcane | Longshot, Volley, Serrated | barrage, ruin | 5.5 | 5012 | Hex, Longshot, Overcharge | 71% |
| Harpoon Gun | swarm, fire | Conductor, Longshot, Hasten | sharpshooter, winch | 1.8 | 772 | Longshot, Longshot, Overcharge | 91% |
| Harpoon Gun | swarm, arcane | Lance, Hasten, Hasten | sharpshooter, tempest | 2.6 | 787 | Volley, Overcharge, Hasten | 99% |
| Harpoon Gun | mixed, fire | Longshot, Volley, Overcharge | barrage, ruin | 3.8 | 5714 | Longshot, Longshot, Hasten | 85% |

### Case by case, B

| Weapon | Fight | Best set | Paths | Times bare | Per 1000 gold | Best different set | Reaches |
|---|---|---|---|---|---|---|---|
| Gatling | boss, fire | Hex, Longshot, Serrated | sharpshooter, ruin | 10.2 | 1370 | Ramjet, Halo, Spin-Up | 98% |
| Gatling | boss, arcane | Ramjet, Halo, Spin-Up | beltfed, tempest | 9.5 | 3184 | Residue, Boomerang, Spin-Up | 75% |
| Gatling | swarm, fire | Volley, Brittle, Spin-Up | beltfed, tempest | 5.9 | 11046 | Conductor, Hex, Volley | 69% |
| Gatling | swarm, arcane | Residue, Volley, Spin-Up | beltfed, tempest | 11.9 | 12046 | Mitosis, Brittle, Spin-Up | 81% |
| Gatling | mixed, fire | Volley, Brittle, Spin-Up | beltfed, ruin | 15.8 | 14452 | Conductor, Hex, Volley | 82% |
| Siege Orb | boss, fire | Hex, Serrated, Spin-Up | heavyshot, ruin | 3.4 | 839 | Conductor, Serrated, Serrated | 70% |
| Siege Orb | boss, arcane | Swell, Longshot, Halo | heavyshot, tempest | 11.7 | 790 | Hex, Halo, Serrated | 92% |
| Siege Orb | swarm, fire | Colossus, Volley, Halo | heavyshot, ruin | 3.2 | 14257 | Mitosis, Colossus, Overcharge | 96% |
| Siege Orb | swarm, arcane | Detonator, Volley, Halo | heavyshot, clustershell | 9.2 | 12821 | Mitosis, Colossus, Halo | 70% |
| Siege Orb | mixed, fire | Detonator, Volley, Overcharge | heavyshot, ruin | 4.1 | 17637 | Colossus, Halo, Overcharge | 95% |
| Focus Lens | boss, fire | Hex, Overcharge, Serrated | lens, ruin | 3.1 | 2535 | Swell, Hex, Hasten | 93% |
| Focus Lens | boss, arcane | Hex, Overcharge, Serrated | lens, ruin | 2.6 | 3968 | Swell, Hex, Hasten | 100% |
| Focus Lens | swarm, fire | Hex, Lance, Event | lens, ruin | 2.7 | 1848 | Overcharge, Serrated, Event | 98% |
| Focus Lens | swarm, arcane | Conductor, Hasten, Brittle | lens, tempest | 3.9 | 1999 | Lance, Serrated, Event | 90% |
| Focus Lens | mixed, fire | Longshot, Overcharge, Event | lens, ruin | 3.1 | 5436 | Longshot, Lance, Resonance | 98% |
| Tesla Coil | boss, fire | Hex, Longshot, Serrated | sharpshooter, ruin | 23.4 | 1331 | Longshot, Hasten, Spin-Up | 50% |
| Tesla Coil | boss, arcane | Hex, Longshot, Serrated | sharpshooter, ruin | 36.2 | 1908 | Longshot, Overcharge, Spin-Up | 47% |
| Tesla Coil | swarm, fire | Volley, Volley, Event | barrage, ruin | 4.9 | 8026 | Hex, Volley, Brittle | 75% |
| Tesla Coil | swarm, arcane | Volley, Volley, Event | barrage, ruin | 9.1 | 6882 | Residue, Volley, Spin-Up | 70% |
| Tesla Coil | mixed, fire | Hex, Volley, Brittle | barrage, ruin | 5.5 | 8685 | Volley, Volley, Spin-Up | 72% |
| Pulse Obelisk | boss, fire | Swell, Hex, Serrated | widepulse, ruin | 4.3 | 1108 | Colossus, Overcharge, Serrated | 73% |
| Pulse Obelisk | boss, arcane | Swell, Longshot, Fracture | widepulse, resonantpulse | 5.2 | 856 | Swell, Hex, Serrated | 95% |
| Pulse Obelisk | swarm, fire | Detonator, Colossus, Overcharge | widepulse, ruin | 3.1 | 14833 | Detonator, Longshot, Longshot | 82% |
| Pulse Obelisk | swarm, arcane | Detonator, Hasten, Hasten | widepulse, resonantpulse | 2.4 | 12339 | Conductor, Detonator, Brittle | 95% |
| Pulse Obelisk | mixed, fire | Detonator, Colossus, Overcharge | widepulse, ruin | 2.5 | 16899 | Conductor, Detonator, Hasten | 91% |
| Mine Layer | boss, fire | Hex, Serrated, Spin-Up | shapedcharge, ruin | 5.2 | 1353 | Conductor, Colossus, Hex | 78% |
| Mine Layer | boss, arcane | Longshot, Serrated, Spin-Up | shapedcharge, ruin | 10.8 | 1229 | Hex, Residue, Serrated | 76% |
| Mine Layer | swarm, fire | Colossus, Volley, Overcharge | shapedcharge, ruin | 3.1 | 16558 | Detonator, Volley, Spin-Up | 83% |
| Mine Layer | swarm, arcane | Detonator, Colossus, Volley | shapedcharge, ruin | 5.7 | 12706 | Residue, Volley, Volley | 69% |
| Mine Layer | mixed, fire | Detonator, Volley, Overcharge | shapedcharge, ruin | 3.1 | 18562 | Hex, Volley, Spin-Up | 81% |
| Familiar Kiln | boss, fire | Swell, Hex, Serrated | pack, ruin | 4.6 | 379 | Swell, Lance, Spin-Up | 63% |
| Familiar Kiln | boss, arcane | Swell, Hex, Serrated | pack, ruin | 7.9 | 358 | Swell, Hasten, Spin-Up | 64% |
| Familiar Kiln | swarm, fire | Swell, Longshot, Overcharge | pack, ruin | 3.4 | 5288 | Ricochet, Hex, Overcharge | 76% |
| Familiar Kiln | swarm, arcane | Ricochet, Hex, Overcharge | pack, ruin | 3.1 | 3336 | Mitosis, Hex, Residue | 83% |
| Familiar Kiln | mixed, fire | Conductor, Hex, Overcharge | pack, ruin | 3.8 | 6335 | Hex, Volley, Volley | 92% |
| Sky Anchor | boss, fire | Hex, Serrated, Spin-Up | starfall, ruin | 2.8 | 1176 | Conductor, Hex, Hasten | 80% |
| Sky Anchor | boss, arcane | Hex, Serrated, Spin-Up | starfall, crater | 2.7 | 931 | Residue, Hasten, Spin-Up | 99% |
| Sky Anchor | swarm, fire | Detonator, Colossus, Overcharge | starfall, crater | 2.3 | 18346 | Overcharge, Overcharge, Overcharge | 81% |
| Sky Anchor | swarm, arcane | Detonator, Hasten, Spin-Up | starfall, crater | 2.0 | 10083 | Colossus, Residue, Volley | 94% |
| Sky Anchor | mixed, fire | Detonator, Colossus, Overcharge | starfall, crater | 2.1 | 20197 | Volley, Overcharge, Overcharge | 85% |
| Harpoon Gun | boss, fire | Hex, Longshot, Serrated | sharpshooter, ruin | 5.0 | 3179 | Mitosis, Longshot, Overcharge | 86% |
| Harpoon Gun | boss, arcane | Hex, Longshot, Serrated | sharpshooter, ruin | 4.8 | 4328 | Mitosis, Longshot, Overcharge | 91% |
| Harpoon Gun | swarm, fire | Longshot, Hasten, Event | sharpshooter, tempest | 2.0 | 786 | Conductor, Overcharge, Hasten | 96% |
| Harpoon Gun | swarm, arcane | Lance, Hasten, Hasten | sharpshooter, tempest | 2.6 | 787 | Overcharge, Hasten, Fracture | 100% |
| Harpoon Gun | mixed, fire | Longshot, Overcharge, Hasten | barrage, ruin | 3.2 | 5147 | Mitosis, Mitosis, Longshot | 99% |

### Case by case, RUNES2, 7 m

| Weapon | Fight | Best set | Paths | Times bare | Per 1000 gold | Best different set | Reaches |
|---|---|---|---|---|---|---|---|
| Gatling | boss, fire | Catalyst, Serrated, Spin-Up | beltfed, tempest | 8.1 | 1080 | Mitosis, Longshot, Spin-Up | 95% |
| Gatling | boss, arcane | Residue, Boomerang, Spin-Up | beltfed, tempest | 7.0 | 2391 | Mitosis, Hasten, Spin-Up | 84% |
| Gatling | swarm, fire | Volley, Hasten, Brittle | beltfed, tempest | 5.0 | 9535 | Conductor, Volley, Spin-Up | 84% |
| Gatling | swarm, arcane | Residue, Volley, Spin-Up | beltfed, tempest | 11.9 | 12046 | Conductor, Brittle, Spin-Up | 81% |
| Gatling | mixed, fire | Volley, Brittle, Spin-Up | beltfed, ruin | 15.8 | 14452 | Conductor, Hex, Volley | 71% |
| Siege Orb | boss, fire | Swell, Halo, Spin-Up | heavyshot, ruin | 2.8 | 680 | Colossus, Spin-Up, Fracture | 85% |
| Siege Orb | boss, arcane | Swell, Longshot, Halo | heavyshot, clustershell | 13.8 | 1082 | Residue, Halo, Spin-Up | 51% |
| Siege Orb | swarm, fire | Colossus, Volley, Halo | heavyshot, ruin | 3.2 | 14109 | Seeker, Volley, Overcharge | 97% |
| Siege Orb | swarm, arcane | Detonator, Volley, Halo | heavyshot, ruin | 9.3 | 12986 | Colossus, Residue, Halo | 69% |
| Siege Orb | mixed, fire | Detonator, Volley, Overcharge | heavyshot, ruin | 4.1 | 17637 | Colossus, Halo, Overcharge | 84% |
| Focus Lens | boss, fire | Swell, Hex, Hasten | lens, tempest | 2.6 | 2098 | Ramjet, Hex, Overcharge | 86% |
| Focus Lens | boss, arcane | Swell, Hex, Hasten | lens, tempest | 2.6 | 3964 | Ramjet, Hex, Lance | 84% |
| Focus Lens | swarm, fire | Longshot, Overcharge, Event | lens, ruin | 3.2 | 2148 | Lance, Hasten, Event | 76% |
| Focus Lens | swarm, arcane | Conductor, Hasten, Brittle | lens, tempest | 3.9 | 1999 | Overcharge, Lance, Event | 82% |
| Focus Lens | mixed, fire | Longshot, Overcharge, Event | lens, ruin | 3.8 | 6671 | Halo, Hasten, Resonance | 82% |
| Tesla Coil | boss, fire | Hex, Longshot, Serrated | sharpshooter, ruin | 6.0 | 342 | Hex, Spin-Up, Event | 91% |
| Tesla Coil | boss, arcane | Longshot, Overcharge, Serrated | sharpshooter, tempest | 8.6 | 457 | Residue, Residue, Spin-Up | 89% |
| Tesla Coil | swarm, fire | Volley, Volley, Event | barrage, ruin | 4.9 | 8026 | Volley, Brittle, Spin-Up | 72% |
| Tesla Coil | swarm, arcane | Volley, Volley, Event | barrage, ruin | 9.1 | 6882 | Residue, Volley, Spin-Up | 70% |
| Tesla Coil | mixed, fire | Volley, Brittle, Spin-Up | barrage, ruin | 5.2 | 8211 | Mitosis, Longshot, Event | 88% |
| Pulse Obelisk | boss, fire | Catalyst, Serrated, Fracture | widepulse, resonantpulse | 3.9 | 995 | Swell, Longshot, Fracture | 92% |
| Pulse Obelisk | boss, arcane | Longshot, Serrated, Fracture | widepulse, resonantpulse | 6.8 | 1139 | Swell, Longshot, Hasten | 62% |
| Pulse Obelisk | swarm, fire | Detonator, Longshot, Overcharge | widepulse, ruin | 3.5 | 16809 | Colossus, Colossus, Longshot | 81% |
| Pulse Obelisk | swarm, arcane | Detonator, Hasten, Hasten | widepulse, resonantpulse | 2.4 | 12339 | Conductor, Detonator, Brittle | 95% |
| Pulse Obelisk | mixed, fire | Detonator, Colossus, Longshot | widepulse, ruin | 2.7 | 18063 | Conductor, Colossus, Overcharge | 86% |
| Mine Layer | boss, fire | Colossus, Hex, Spin-Up | shapedcharge, ruin | 3.5 | 897 | Catalyst, Colossus, Serrated | 88% |
| Mine Layer | boss, arcane | Longshot, Serrated, Spin-Up | shapedcharge, clustermine | 9.3 | 1141 | Hex, Longshot, Hasten | 63% |
| Mine Layer | swarm, fire | Colossus, Volley, Overcharge | shapedcharge, ruin | 3.1 | 16558 | Detonator, Colossus, Longshot | 92% |
| Mine Layer | swarm, arcane | Detonator, Colossus, Volley | shapedcharge, ruin | 5.7 | 12706 | Residue, Volley, Volley | 69% |
| Mine Layer | mixed, fire | Detonator, Volley, Overcharge | shapedcharge, ruin | 3.1 | 18562 | Colossus, Volley, Spin-Up | 80% |
| Familiar Kiln | boss, fire | Swell, Hex, Lance | pack, ruin | 3.4 | 283 | Swell, Spin-Up, Fracture | 84% |
| Familiar Kiln | boss, arcane | Swell, Longshot, Fracture | pack, brood | 6.4 | 286 | Swell, Hasten, Spin-Up | 80% |
| Familiar Kiln | swarm, fire | Colossus, Longshot, Overcharge | pack, ruin | 3.9 | 6069 | Longshot, Longshot, Lance | 74% |
| Familiar Kiln | swarm, arcane | Residue, Volley, Volley | barrage, brood | 3.3 | 3495 | Ricochet, Volley, Overcharge | 98% |
| Familiar Kiln | mixed, fire | Colossus, Hex, Overcharge | pack, ruin | 3.4 | 5641 | Conductor, Hex, Lance | 91% |
| Sky Anchor | boss, fire | Conductor, Hex, Hasten | starfall, ruin | 1.7 | 745 | Hex, Spin-Up, Spin-Up | 94% |
| Sky Anchor | boss, arcane | Hex, Residue, Spin-Up | starfall, crater | 2.8 | 967 | Hex, Hasten, Serrated | 88% |
| Sky Anchor | swarm, fire | Detonator, Colossus, Overcharge | starfall, crater | 2.3 | 18346 | Longshot, Volley, Overcharge | 92% |
| Sky Anchor | swarm, arcane | Detonator, Hasten, Spin-Up | starfall, crater | 2.0 | 10083 | Colossus, Residue, Volley | 94% |
| Sky Anchor | mixed, fire | Detonator, Colossus, Overcharge | starfall, crater | 2.1 | 20197 | Volley, Overcharge, Overcharge | 85% |
| Harpoon Gun | boss, fire | Mitosis, Hex, Longshot | sharpshooter, winch | 4.6 | 2767 | Longshot, Volley, Serrated | 96% |
| Harpoon Gun | boss, arcane | Mitosis, Hex, Longshot | barrage, winch | 4.8 | 4150 | Longshot, Volley, Serrated | 97% |
| Harpoon Gun | swarm, fire | Longshot, Hasten, Event | sharpshooter, winch | 2.0 | 778 | Overcharge, Hasten, Fracture | 90% |
| Harpoon Gun | swarm, arcane | Lance, Hasten, Hasten | sharpshooter, tempest | 2.6 | 787 | Overcharge, Hasten, Fracture | 100% |
| Harpoon Gun | mixed, fire | Longshot, Overcharge, Hasten | barrage, ruin | 3.2 | 5147 | Longshot, Resonance, Resonance | 100% |

### Case by case, RUNES2, two thirds

| Weapon | Fight | Best set | Paths | Times bare | Per 1000 gold | Best different set | Reaches |
|---|---|---|---|---|---|---|---|
| Gatling | boss, fire | Mitosis, Longshot, Spin-Up | sharpshooter, ruin | 9.1 | 1145 | Hex, Seeker, Longshot | 95% |
| Gatling | boss, arcane | Residue, Boomerang, Spin-Up | beltfed, tempest | 7.2 | 2394 | Ramjet, Hasten, Spin-Up | 88% |
| Gatling | swarm, fire | Volley, Brittle, Spin-Up | beltfed, tempest | 5.1 | 10875 | Rail, Spin-Up, Event | 69% |
| Gatling | swarm, arcane | Residue, Volley, Spin-Up | beltfed, tempest | 13.9 | 12031 | Seeker, Volley, Brittle | 70% |
| Gatling | mixed, fire | Volley, Spin-Up, Event | beltfed, ruin | - | 9485 | Hasten, Brittle, Spin-Up | 72% |
| Siege Orb | boss, fire | Colossus, Residue, Serrated | heavyshot, ruin | 1.7 | 413 | Ramjet, Conductor, Conductor | 84% |
| Siege Orb | boss, arcane | Seeker, Longshot, Halo | heavyshot, clustershell | 6.3 | 478 | Ramjet, Serrated, Spin-Up | 88% |
| Siege Orb | swarm, fire | Colossus, Volley, Overcharge | heavyshot, ruin | 2.9 | 14965 | Mitosis, Detonator, Colossus | 89% |
| Siege Orb | swarm, arcane | Colossus, Volley, Halo | heavyshot, ruin | 4.7 | 8674 | Detonator, Halo, Spin-Up | 92% |
| Siege Orb | mixed, fire | Mitosis, Detonator, Halo | heavyshot, ruin | 3.5 | 10566 | Swell, Halo, Overcharge | 95% |
| Focus Lens | boss, fire | Ramjet, Hex, Hasten | lens, tempest | 2.7 | 2588 | Swell, Hex, Overcharge | 85% |
| Focus Lens | boss, arcane | Ramjet, Hex, Hasten | lens, tempest | 3.0 | 5238 | Swell, Hex, Overcharge | 77% |
| Focus Lens | swarm, fire | Colossus, Overcharge, Event | lens, ruin | 3.2 | 2507 | Ramjet, Longshot, Event | 77% |
| Focus Lens | swarm, arcane | Conductor, Hasten, Brittle | lens, tempest | 4.0 | 2280 | Overcharge, Event, Event | 87% |
| Focus Lens | mixed, fire | Ramjet, Lance, Resonance | lens, tempest | 2.6 | 3742 | Resonance, Resonance, Resonance | 87% |
| Tesla Coil | boss, fire | Hex, Longshot, Serrated | sharpshooter, ruin | 6.1 | 382 | Hex, Spin-Up, Event | 90% |
| Tesla Coil | boss, arcane | Longshot, Overcharge, Serrated | sharpshooter, tempest | 8.6 | 503 | Residue, Residue, Spin-Up | 90% |
| Tesla Coil | swarm, fire | Volley, Volley, Event | barrage, ruin | 3.9 | 7427 | Mitosis, Spin-Up, Event | 83% |
| Tesla Coil | swarm, arcane | Volley, Volley, Event | barrage, tempest | 6.8 | 6040 | Volley, Hasten, Brittle | 88% |
| Tesla Coil | mixed, fire | Volley, Spin-Up, Event | barrage, ruin | 14.9 | 6072 | Colossus, Brittle, Spin-Up | 90% |
| Pulse Obelisk | boss, fire | Catalyst, Serrated, Fracture | widepulse, resonantpulse | 4.0 | 1002 | Swell, Longshot, Fracture | 88% |
| Pulse Obelisk | boss, arcane | Longshot, Serrated, Fracture | widepulse, resonantpulse | 6.8 | 1140 | Swell, Longshot, Hasten | 62% |
| Pulse Obelisk | swarm, fire | Detonator, Colossus, Longshot | widepulse, ruin | 3.3 | 17062 | Colossus, Colossus, Overcharge | 75% |
| Pulse Obelisk | swarm, arcane | Detonator, Overcharge, Hasten | widepulse, resonantpulse | 2.6 | 12866 | Detonator, Colossus, Serrated | 86% |
| Pulse Obelisk | mixed, fire | Detonator, Colossus, Overcharge | widepulse, ruin | 3.3 | 18574 | Conductor, Detonator, Hasten | 79% |
| Mine Layer | boss, fire | Colossus, Hex, Spin-Up | shapedcharge, ruin | 2.5 | 946 | Hex, Overcharge, Serrated | 84% |
| Mine Layer | boss, arcane | Longshot, Serrated, Spin-Up | shapedcharge, clustermine | 9.9 | 1132 | Residue, Residue, Spin-Up | 61% |
| Mine Layer | swarm, fire | Colossus, Volley, Overcharge | shapedcharge, ruin | 3.3 | 16649 | Detonator, Colossus, Longshot | 95% |
| Mine Layer | swarm, arcane | Detonator, Colossus, Volley | shapedcharge, ruin | 5.4 | 12660 | Residue, Volley, Volley | 72% |
| Mine Layer | mixed, fire | Detonator, Colossus, Volley | shapedcharge, ruin | 3.5 | 14419 | Detonator, Longshot, Overcharge | 83% |
| Familiar Kiln | boss, fire | Swell, Hex, Spin-Up | pack, ruin | 3.0 | 279 | Colossus, Swell, Lance | 86% |
| Familiar Kiln | boss, arcane | Swell, Longshot, Fracture | pack, brood | 6.5 | 275 | Ramjet, Swell, Spin-Up | 85% |
| Familiar Kiln | swarm, fire | Swell, Longshot, Overcharge | pack, ruin | 4.5 | 6950 | Mitosis, Colossus, Overcharge | 62% |
| Familiar Kiln | swarm, arcane | Residue, Volley, Volley | barrage, brood | 3.3 | 3807 | Ricochet, Volley, Overcharge | 100% |
| Familiar Kiln | mixed, fire | Conductor, Swell, Resonance | pack, ruin | 9.7 | 4595 | Ricochet, Overcharge, Resonance | 86% |
| Sky Anchor | boss, fire | Conductor, Hex, Spin-Up | sharpshooter, ruin | 1.5 | 943 | Conductor, Conductor, Detonator | 89% |
| Sky Anchor | boss, arcane | Hex, Residue, Spin-Up | starfall, crater | 2.8 | 967 | Hex, Hasten, Serrated | 88% |
| Sky Anchor | swarm, fire | Colossus, Volley, Overcharge | sharpshooter, ruin | 2.3 | 18972 | Detonator, Longshot, Overcharge | 94% |
| Sky Anchor | swarm, arcane | Colossus, Volley, Brittle | sharpshooter, crater | 2.5 | 11631 | Volley, Volley, Hasten | 88% |
| Sky Anchor | mixed, fire | Colossus, Volley, Overcharge | sharpshooter, crater | 2.6 | 17419 | Detonator, Colossus, Longshot | 87% |
| Harpoon Gun | boss, fire | Mitosis, Hex, Longshot | sharpshooter, winch | 3.7 | 3211 | Longshot, Overcharge, Serrated | 92% |
| Harpoon Gun | boss, arcane | Mitosis, Longshot, Serrated | sharpshooter, winch | 4.0 | 5075 | Hex, Longshot, Hasten | 86% |
| Harpoon Gun | swarm, fire | Conductor, Longshot, Overcharge | sharpshooter, winch | 1.9 | 810 | Longshot, Hasten, Event | 96% |
| Harpoon Gun | swarm, arcane | Hasten, Hasten, Fracture | sharpshooter, winch | 2.7 | 786 | Residue, Lance, Hasten | 85% |
| Harpoon Gun | mixed, fire | Mitosis, Longshot, Hasten | sharpshooter, ruin | 4.5 | 2773 | Residue, Longshot, Resonance | 73% |
