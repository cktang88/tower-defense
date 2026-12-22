# Rune search: which sets a min-maxer would build

One tower at level 6 with three runes, 45 cases: nine weapons, against one juggernaut and a swarm (fire and arcane) and a mixed crowd (fire). About 200 to 350 sets are tried per case, ranked by damage per gold. The leaders fight again on three seeds the search never saw, and only those numbers count. A second search looks for the best clearly different set (at least two of the three runes different). Raw numbers: `rune-search.json`.

All runs use the rules of commit a11bc96. In the mixed crowd the figure is what the tower adds beside three plain neighbours, so "times bare" is large there when the bare tower adds little.

Repeat it: `tools/balance/breaker.sh 0|A|B <folder> 4`, with `DIST=0.667` for two thirds of the range, then `node --import tsx tools/balance/breaker-table.mts <folder>`.

## Run 1: every rune and element switch on, 7 m from the road

- A different set reaches 83% in 28 of 45 cases (goal 30). Swarms 14 of 18, mixed 7 of 9, bosses only 7 of 18.
- No rune is above 50%; Serrated and Hex lead with 38%. But on bosses alone they are in 16 and 15 of 18.
- Hex with Serrated is in 14 of 18 boss sets, on all nine weapons. The two suspects are clear here: Brittle Hex with Serrated is in none, Catalyst in one best set (Focus Lens, swarm) and in no mixed crowd.
- Never in a best set: Fracture, Ramjet, Seeker, Rail Slug.
- Crowd weapons on a boss stay under the 60% limit. Closest: arcane Gatling with 59% of the Focus Lens.
- Over 8 times the bare tower: nine cases, listed below the tables. The fire Kiln is no longer among them (3.2 to 7.9).

| Weapon | Fight | Best set | Paths | Times bare | Per 1000 gold | Best different set | Reaches |
|---|---|---|---|---|---|---|---|
| Gatling | boss, fire | Hex, Longshot, Serrated | sharpshooter, ruin | 10.3 | 1345 | Hex, Boomerang, Spin-Up | 76% |
| Gatling | boss, arcane | Residue, Boomerang, Spin-Up | beltfed, tempest | 6.9 | 2360 | Hex, Longshot, Serrated | 98% |
| Gatling | swarm, fire | Conductor, Volley, Spin-Up | beltfed, tempest | 6.9 | 7947 | Conductor, Hasten, Brittle | 83% |
| Gatling | swarm, arcane | Conductor, Brittle, Spin-Up | beltfed, tempest | 11.4 | 9083 | Residue, Volley, Spin-Up | 88% |
| Gatling | mixed, fire | Volley, Brittle, Spin-Up | beltfed, tempest | 22.9 | 15099 | Conductor, Volley, Rail | 67% |
| Siege Orb | boss, fire | Hex, Serrated, Spin-Up | heavyshot, ruin | 3.5 | 805 | Conductor, Mitosis, Serrated | 72% |
| Siege Orb | boss, arcane | Hex, Serrated, Spin-Up | heavyshot, ruin | 12.5 | 734 | Colossus, Serrated, Serrated | 75% |
| Siege Orb | swarm, fire | Colossus, Volley, Halo | heavyshot, ruin | 2.9 | 13685 | Mitosis, Colossus, Overcharge | 95% |
| Siege Orb | swarm, arcane | Detonator, Volley, Halo | heavyshot, clustershell | 10.0 | 12307 | Colossus, Residue, Halo | 60% |
| Siege Orb | mixed, fire | Detonator, Volley, Halo | heavyshot, ruin | 4.1 | 16292 | Mitosis, Detonator, Overcharge | 97% |
| Focus Lens | boss, fire | Hex, Overcharge, Serrated | lens, ruin | 3.1 | 2535 | Swell, Hex, Hasten | 93% |
| Focus Lens | boss, arcane | Hex, Overcharge, Serrated | lens, ruin | 2.6 | 3969 | Swell, Hex, Hasten | 100% |
| Focus Lens | swarm, fire | Catalyst, Serrated, Event | lens, ruin | 3.9 | 1818 | Hex, Lance, Event | 100% |
| Focus Lens | swarm, arcane | Overcharge, Lance, Event | lens, tempest | 3.3 | 1643 | Conductor, Hasten, Brittle | 100% |
| Focus Lens | mixed, fire | Overcharge, Resonance, Event | lens, ruin | 4.2 | 5894 | Colossus, Longshot, Event | 91% |
| Tesla Coil | boss, fire | Hex, Longshot, Serrated | sharpshooter, ruin | 23.3 | 1322 | Longshot, Hasten, Spin-Up | 50% |
| Tesla Coil | boss, arcane | Hex, Longshot, Serrated | sharpshooter, ruin | 33.8 | 1908 | Longshot, Hasten, Spin-Up | 49% |
| Tesla Coil | swarm, fire | Volley, Volley, Event | barrage, ruin | 5.2 | 8157 | Mitosis, Spin-Up, Event | 73% |
| Tesla Coil | swarm, arcane | Volley, Volley, Event | barrage, tempest | 10.1 | 6292 | Colossus, Volley, Brittle | 91% |
| Tesla Coil | mixed, fire | Volley, Volley, Event | barrage, ruin | 5.8 | 9377 | Hex, Volley, Brittle | 89% |
| Pulse Obelisk | boss, fire | Swell, Hex, Serrated | widepulse, ruin | 4.4 | 1076 | Colossus, Overcharge, Serrated | 75% |
| Pulse Obelisk | boss, arcane | Swell, Hex, Serrated | widepulse, ruin | 4.7 | 936 | Swell, Longshot, Fracture | 92% |
| Pulse Obelisk | swarm, fire | Detonator, Colossus, Colossus | widepulse, ruin | 2.8 | 14713 | Detonator, Longshot, Overcharge | 92% |
| Pulse Obelisk | swarm, arcane | Detonator, Overcharge, Hasten | widepulse, resonantpulse | 3.1 | 13097 | Conductor, Detonator, Brittle | 91% |
| Pulse Obelisk | mixed, fire | Detonator, Colossus, Overcharge | widepulse, ruin | 2.5 | 17779 | Catalyst, Colossus, Serrated | 90% |
| Mine Layer | boss, fire | Hex, Serrated, Spin-Up | shapedcharge, ruin | 3.5 | 1423 | Conductor, Conductor, Hex | 67% |
| Mine Layer | boss, arcane | Longshot, Serrated, Spin-Up | sharpshooter, ruin | 7.4 | 1020 | Hex, Residue, Serrated | 98% |
| Mine Layer | swarm, fire | Detonator, Colossus, Volley | shapedcharge, ruin | 3.5 | 16902 | Volley, Overcharge, Spin-Up | 86% |
| Mine Layer | swarm, arcane | Detonator, Colossus, Volley | shapedcharge, clustermine | 8.2 | 11698 | Residue, Volley, Volley | 77% |
| Mine Layer | mixed, fire | Detonator, Volley, Overcharge | shapedcharge, ruin | 2.8 | 17701 | Colossus, Hex, Volley | 86% |
| Familiar Kiln | boss, fire | Swell, Hex, Lance | pack, ruin | 4.3 | 380 | Hex, Serrated, Spin-Up | 72% |
| Familiar Kiln | boss, arcane | Swell, Hex, Serrated | pack, ruin | 7.9 | 386 | Swell, Hasten, Spin-Up | 62% |
| Familiar Kiln | swarm, fire | Mitosis, Longshot, Overcharge | pack, ruin | 3.2 | 4906 | Colossus, Swell, Longshot | 87% |
| Familiar Kiln | swarm, arcane | Ricochet, Hex, Overcharge | pack, ruin | 3.3 | 3255 | Mitosis, Hex, Residue | 86% |
| Familiar Kiln | mixed, fire | Ricochet, Hex, Overcharge | pack, ruin | 3.7 | 6482 | Conductor, Hex, Lance | 89% |
| Sky Anchor | boss, fire | Hex, Serrated, Spin-Up | starfall, ruin | 3.8 | 1302 | Conductor, Hex, Hasten | 81% |
| Sky Anchor | boss, arcane | Detonator, Hasten, Serrated | starfall, crater | 3.1 | 752 | Colossus, Serrated, Spin-Up | 100% |
| Sky Anchor | swarm, fire | Detonator, Colossus, Overcharge | starfall, crater | 2.3 | 18924 | Volley, Overcharge, Overcharge | 78% |
| Sky Anchor | swarm, arcane | Detonator, Hasten, Spin-Up | starfall, crater | 1.9 | 9879 | Detonator, Colossus, Residue | 91% |
| Sky Anchor | mixed, fire | Detonator, Colossus, Volley | sharpshooter, crater | 2.6 | 16591 | Hex, Volley, Overcharge | 91% |
| Harpoon Gun | boss, fire | Hex, Longshot, Serrated | sharpshooter, ruin | 5.1 | 3148 | Mitosis, Longshot, Hasten | 76% |
| Harpoon Gun | boss, arcane | Hex, Longshot, Serrated | sharpshooter, ruin | 4.6 | 4350 | Mitosis, Longshot, Overcharge | 98% |
| Harpoon Gun | swarm, fire | Longshot, Overcharge, Event | sharpshooter, ruin | 2.0 | 728 | Longshot, Hasten, Fracture | 89% |
| Harpoon Gun | swarm, arcane | Lance, Hasten, Hasten | sharpshooter, winch | 2.9 | 781 | Overcharge, Hasten, Fracture | 85% |
| Harpoon Gun | mixed, fire | Mitosis, Longshot, Hasten | sharpshooter, ruin | 3.9 | 5340 | Longshot, Overcharge, Resonance | 83% |

Different set at 83% or more: **28 of 45** (boss 7 of 18, swarm 14 of 18, mixed 7 of 9)

| Rune | In best sets | of cases where it does something | boss | swarm | mixed | In any set within 5% of the best |
|---|---|---|---|---|---|---|
| Serrated Edge | 38% | 17 of 45 | 16 | 1 | 0 | 19 |
| Hex Mark | 38% | 17 of 45 | 15 | 1 | 1 | 21 |
| Spin-Up Barrels | 33% | 10 of 30 | 6 | 3 | 1 | 12 |
| Volley | 30% | 12 of 40 | 0 | 7 | 5 | 12 |
| Detonator | 27% | 12 of 45 | 1 | 7 | 4 | 13 |
| Overcharge | 27% | 12 of 45 | 2 | 6 | 4 | 19 |
| Event Horizon | 23% | 7 of 30 | 0 | 5 | 2 | 7 |
| Ricochet | 20% | 2 of 10 | 0 | 1 | 1 | 2 |
| Boomerang | 20% | 1 of 5 | 1 | 0 | 0 | 1 |
| Halo | 20% | 3 of 15 | 0 | 2 | 1 | 3 |
| Longshot Scope | 20% | 9 of 45 | 6 | 2 | 1 | 11 |
| Colossus | 16% | 7 of 45 | 0 | 5 | 2 | 9 |
| Lance Tip | 15% | 3 of 20 | 1 | 2 | 0 | 5 |
| Swell | 13% | 4 of 30 | 4 | 0 | 0 | 5 |
| Hasten | 11% | 5 of 45 | 1 | 3 | 1 | 10 |
| Mitosis | 8% | 2 of 25 | 0 | 1 | 1 | 6 |
| Conductor | 4% | 2 of 45 | 0 | 2 | 0 | 3 |
| Brittle Hex | 4% | 2 of 45 | 0 | 1 | 1 | 5 |
| Residue | 2% | 1 of 45 | 1 | 0 | 0 | 2 |
| Resonance Crystal | 2% | 1 of 45 | 0 | 0 | 1 | 1 |
| Catalyst | 2% | 1 of 45 | 0 | 1 | 0 | 1 |
| Fracture | 0% | 0 of 40 | 0 | 0 | 0 | 0 |
| Ramjet | 0% | 0 of 20 | 0 | 0 | 0 | 2 |
| Seeker | 0% | 0 of 10 | 0 | 0 | 0 | 0 |
| Rail Slug | 0% | 0 of 5 | 0 | 0 | 0 | 0 |

| Pair in the best set | Cases | boss | swarm | mixed | Weapons |
|---|---|---|---|---|---|
| Hex, Serrated | 14 | 14 | 0 | 0 | 9 |
| Longshot, Serrated | 6 | 6 | 0 | 0 | 4 |
| Detonator, Volley | 6 | 0 | 3 | 3 | 3 |
| Detonator, Colossus | 6 | 0 | 4 | 2 | 3 |
| Hex, Longshot | 5 | 5 | 0 | 0 | 3 |
| Serrated, Spin-Up | 5 | 5 | 0 | 0 | 3 |
| Hex, Spin-Up | 4 | 4 | 0 | 0 | 3 |
| Colossus, Volley | 4 | 0 | 3 | 1 | 3 |
| Hex, Overcharge | 4 | 2 | 1 | 1 | 2 |
| Swell, Hex | 4 | 4 | 0 | 0 | 2 |
| Detonator, Overcharge | 4 | 0 | 2 | 2 | 3 |
| Volley, Halo | 3 | 0 | 2 | 1 | 1 |
| Overcharge, Event | 3 | 0 | 2 | 1 | 2 |
| Volley, Volley | 3 | 0 | 2 | 1 | 1 |
| Volley, Event | 3 | 0 | 2 | 1 | 1 |
| Swell, Serrated | 3 | 3 | 0 | 0 | 2 |
| Detonator, Hasten | 3 | 1 | 2 | 0 | 2 |

| Crowd weapon on a boss, per gold | fire: of the Lens | of the Harpoon | arcane: of the Lens | of the Harpoon |
|---|---|---|---|---|
| Gatling | 53% | 43% | 59% | 54% |
| Siege Orb | 32% | 26% | 18% | 17% |
| Tesla Coil | 52% | 42% | 48% | 44% |
| Pulse Obelisk | 42% | 34% | 24% | 22% |
| Mine Layer | 56% | 45% | 26% | 23% |
| Familiar Kiln | 15% | 12% | 10% | 9% |
| Sky Anchor | 51% | 41% | 19% | 17% |

Over 8 times the bare tower: Gatling boss fire 10.3 (Hex, Longshot, Serrated); Gatling swarm arcane 11.4 (Conductor, Brittle, Spin-Up); Gatling mixed fire 22.9 (Volley, Brittle, Spin-Up); Siege Orb boss arcane 12.5 (Hex, Serrated, Spin-Up); Siege Orb swarm arcane 10.0 (Detonator, Volley, Halo); Tesla Coil boss fire 23.3 (Hex, Longshot, Serrated); Tesla Coil boss arcane 33.8 (Hex, Longshot, Serrated); Tesla Coil swarm arcane 10.1 (Volley, Volley, Event); Mine Layer swarm arcane 8.2 (Detonator, Colossus, Volley)

## Run 2: every switch on, two thirds of each weapon's range

- A different set reaches 83% in 30 of 45 cases, bosses 9 of 18.
- Ramjet needed the distance: from no best set to 4 of 20 (Focus Lens three times, Siege Orb on a boss once).
- Hex with Serrated is still in 12 of 18 boss sets. Hex alone is in 16 of 18.
- Never in a best set: Boomerang, Halo, Seeker, Rail Slug, Catalyst.
- The fire Gatling's 90 times in the mixed crowd means little: from there the bare tower adds almost nothing to its neighbours.

| Weapon | Fight | Best set | Paths | Times bare | Per 1000 gold | Best different set | Reaches |
|---|---|---|---|---|---|---|---|
| Gatling | boss, fire | Hex, Longshot, Serrated | sharpshooter, ruin | 11.9 | 1525 | Mitosis, Longshot, Spin-Up | 72% |
| Gatling | boss, arcane | Hex, Longshot, Serrated | sharpshooter, ruin | 8.0 | 2630 | Residue, Boomerang, Spin-Up | 90% |
| Gatling | swarm, fire | Conductor, Volley, Spin-Up | beltfed, tempest | 5.8 | 8038 | Conductor, Hasten, Brittle | 83% |
| Gatling | swarm, arcane | Conductor, Hasten, Brittle | beltfed, tempest | 11.5 | 9394 | Conductor, Volley, Spin-Up | 88% |
| Gatling | mixed, fire | Hex, Spin-Up, Event | beltfed, ruin | 90.0 | 10096 | Catalyst, Serrated, Event | 89% |
| Siege Orb | boss, fire | Conductor, Hex, Serrated | heavyshot, ruin | 3.1 | 974 | Ramjet, Serrated, Serrated | 67% |
| Siege Orb | boss, arcane | Ramjet, Hex, Serrated | heavyshot, ruin | 10.0 | 749 | Mitosis, Serrated, Serrated | 72% |
| Siege Orb | swarm, fire | Detonator, Colossus, Volley | heavyshot, ruin | 2.8 | 15125 | Mitosis, Volley, Overcharge | 84% |
| Siege Orb | swarm, arcane | Detonator, Swell, Volley | heavyshot, clustershell | 5.2 | 7431 | Detonator, Halo, Spin-Up | 97% |
| Siege Orb | mixed, fire | Detonator, Colossus, Volley | heavyshot, ruin | 3.4 | 9737 | Mitosis, Detonator, Overcharge | 90% |
| Focus Lens | boss, fire | Ramjet, Hex, Overcharge | lens, ruin | 3.1 | 2964 | Hex, Hasten, Serrated | 97% |
| Focus Lens | boss, arcane | Ramjet, Hex, Hasten | lens, tempest | 3.0 | 5238 | Hex, Overcharge, Serrated | 88% |
| Focus Lens | swarm, fire | Ramjet, Overcharge, Event | lens, ruin | 3.9 | 2258 | Lance, Serrated, Event | 89% |
| Focus Lens | swarm, arcane | Conductor, Hasten, Brittle | lens, tempest | 3.9 | 2168 | Ramjet, Hasten, Event | 85% |
| Focus Lens | mixed, fire | Hex, Lance, Resonance | lens, ruin | 5.9 | 3845 | Residue, Hasten, Resonance | 85% |
| Tesla Coil | boss, fire | Hex, Longshot, Serrated | sharpshooter, ruin | 24.2 | 1465 | Colossus, Longshot, Spin-Up | 51% |
| Tesla Coil | boss, arcane | Hex, Longshot, Serrated | sharpshooter, ruin | 33.7 | 2098 | Longshot, Hasten, Spin-Up | 49% |
| Tesla Coil | swarm, fire | Volley, Volley, Event | barrage, ruin | 3.9 | 7652 | Mitosis, Spin-Up, Event | 86% |
| Tesla Coil | swarm, arcane | Volley, Volley, Event | barrage, tempest | 8.2 | 6096 | Hex, Volley, Brittle | 85% |
| Tesla Coil | mixed, fire | Mitosis, Brittle, Event | sharpshooter, ruin | 24.5 | 6941 | Volley, Volley, Event | 92% |
| Pulse Obelisk | boss, fire | Swell, Hex, Serrated | widepulse, ruin | 4.3 | 1042 | Colossus, Overcharge, Serrated | 80% |
| Pulse Obelisk | boss, arcane | Swell, Hex, Serrated | widepulse, ruin | 4.7 | 936 | Swell, Longshot, Fracture | 91% |
| Pulse Obelisk | swarm, fire | Detonator, Colossus, Overcharge | widepulse, ruin | 3.4 | 15315 | Catalyst, Overcharge, Serrated | 85% |
| Pulse Obelisk | swarm, arcane | Detonator, Hasten, Hasten | widepulse, resonantpulse | 2.8 | 11495 | Detonator, Colossus, Overcharge | 92% |
| Pulse Obelisk | mixed, fire | Detonator, Colossus, Overcharge | widepulse, ruin | 3.1 | 18495 | Conductor, Detonator, Hasten | 79% |
| Mine Layer | boss, fire | Hex, Serrated, Spin-Up | shapedcharge, ruin | 3.2 | 1251 | Detonator, Colossus, Hex | 88% |
| Mine Layer | boss, arcane | Longshot, Serrated, Spin-Up | sharpshooter, ruin | 7.7 | 1051 | Hex, Residue, Serrated | 95% |
| Mine Layer | swarm, fire | Colossus, Volley, Overcharge | shapedcharge, ruin | 3.3 | 17507 | Detonator, Longshot, Overcharge | 84% |
| Mine Layer | swarm, arcane | Detonator, Colossus, Volley | shapedcharge, clustermine | 7.1 | 11343 | Residue, Volley, Spin-Up | 77% |
| Mine Layer | mixed, fire | Colossus, Volley, Overcharge | shapedcharge, ruin | 3.2 | 14676 | Detonator, Hex, Volley | 79% |
| Familiar Kiln | boss, fire | Swell, Hex, Lance | pack, ruin | 4.2 | 355 | Hex, Serrated, Spin-Up | 77% |
| Familiar Kiln | boss, arcane | Swell, Hex, Serrated | pack, ruin | 8.8 | 391 | Ramjet, Swell, Spin-Up | 62% |
| Familiar Kiln | swarm, fire | Swell, Longshot, Overcharge | pack, ruin | 4.3 | 6555 | Colossus, Hex, Overcharge | 66% |
| Familiar Kiln | swarm, arcane | Ricochet, Volley, Volley | sharpshooter, brood | 3.5 | 3630 | Residue, Volley, Overcharge | 97% |
| Familiar Kiln | mixed, fire | Conductor, Swell, Resonance | pack, ruin | 7.4 | 5386 | Ramjet, Hex, Resonance | 97% |
| Sky Anchor | boss, fire | Conductor, Hex, Hasten | sharpshooter, ruin | 3.2 | 1438 | Hex, Serrated, Spin-Up | 83% |
| Sky Anchor | boss, arcane | Residue, Hasten, Spin-Up | sharpshooter, crater | 2.3 | 794 | Conductor, Residue, Residue | 94% |
| Sky Anchor | swarm, fire | Colossus, Volley, Overcharge | sharpshooter, crater | 2.6 | 20359 | Detonator, Colossus, Longshot | 79% |
| Sky Anchor | swarm, arcane | Volley, Hasten, Brittle | sharpshooter, crater | 2.2 | 11430 | Colossus, Residue, Volley | 97% |
| Sky Anchor | mixed, fire | Colossus, Volley, Overcharge | sharpshooter, crater | 2.5 | 17398 | Detonator, Colossus, Longshot | 91% |
| Harpoon Gun | boss, fire | Mitosis, Hex, Serrated | sharpshooter, ruin | 4.6 | 3930 | Longshot, Hasten, Serrated | 80% |
| Harpoon Gun | boss, arcane | Mitosis, Hex, Serrated | sharpshooter, ruin | 4.4 | 5790 | Mitosis, Longshot, Overcharge | 86% |
| Harpoon Gun | swarm, fire | Longshot, Hasten, Event | sharpshooter, ruin | 2.0 | 692 | Longshot, Overcharge, Brittle | 97% |
| Harpoon Gun | swarm, arcane | Hasten, Hasten, Fracture | sharpshooter, winch | 3.0 | 786 | Residue, Lance, Hasten | 78% |
| Harpoon Gun | mixed, fire | Hex, Resonance, Serrated | sharpshooter, ruin | 2.1 | 2843 | Residue, Longshot, Resonance | 99% |

Different set at 83% or more: **30 of 45** (boss 9 of 18, swarm 14 of 18, mixed 7 of 9)

| Rune | In best sets | of cases where it does something | boss | swarm | mixed | In any set within 5% of the best |
|---|---|---|---|---|---|---|
| Hex Mark | 42% | 19 of 45 | 16 | 0 | 3 | 22 |
| Volley | 33% | 13 of 40 | 0 | 10 | 3 | 13 |
| Serrated Edge | 31% | 14 of 45 | 13 | 0 | 1 | 16 |
| Swell | 23% | 7 of 30 | 4 | 2 | 1 | 7 |
| Ramjet | 20% | 4 of 20 | 3 | 1 | 0 | 5 |
| Overcharge | 20% | 9 of 45 | 1 | 5 | 3 | 16 |
| Hasten | 20% | 9 of 45 | 3 | 6 | 0 | 10 |
| Colossus | 20% | 9 of 45 | 0 | 5 | 4 | 10 |
| Event Horizon | 20% | 6 of 30 | 0 | 4 | 2 | 6 |
| Spin-Up Barrels | 17% | 5 of 30 | 3 | 1 | 1 | 7 |
| Detonator | 16% | 7 of 45 | 0 | 5 | 2 | 8 |
| Longshot Scope | 16% | 7 of 45 | 5 | 2 | 0 | 9 |
| Conductor | 13% | 6 of 45 | 2 | 3 | 1 | 8 |
| Mitosis | 12% | 3 of 25 | 2 | 0 | 1 | 3 |
| Lance Tip | 10% | 2 of 20 | 1 | 0 | 1 | 3 |
| Ricochet | 10% | 1 of 10 | 0 | 1 | 0 | 1 |
| Brittle Hex | 9% | 4 of 45 | 0 | 3 | 1 | 5 |
| Resonance Crystal | 7% | 3 of 45 | 0 | 0 | 3 | 3 |
| Fracture | 3% | 1 of 40 | 0 | 1 | 0 | 1 |
| Residue | 2% | 1 of 45 | 1 | 0 | 0 | 4 |
| Boomerang | 0% | 0 of 5 | 0 | 0 | 0 | 0 |
| Halo | 0% | 0 of 15 | 0 | 0 | 0 | 1 |
| Seeker | 0% | 0 of 10 | 0 | 0 | 0 | 0 |
| Rail Slug | 0% | 0 of 5 | 0 | 0 | 0 | 0 |
| Catalyst | 0% | 0 of 45 | 0 | 0 | 0 | 0 |

| Pair in the best set | Cases | boss | swarm | mixed | Weapons |
|---|---|---|---|---|---|
| Hex, Serrated | 13 | 12 | 0 | 1 | 7 |
| Colossus, Volley | 7 | 0 | 4 | 3 | 3 |
| Colossus, Overcharge | 6 | 0 | 3 | 3 | 3 |
| Longshot, Serrated | 5 | 5 | 0 | 0 | 3 |
| Detonator, Colossus | 5 | 0 | 3 | 2 | 3 |
| Hex, Longshot | 4 | 4 | 0 | 0 | 2 |
| Detonator, Volley | 4 | 0 | 3 | 1 | 2 |
| Swell, Hex | 4 | 4 | 0 | 0 | 2 |
| Volley, Overcharge | 4 | 0 | 2 | 2 | 2 |
| Conductor, Hasten | 3 | 1 | 2 | 0 | 3 |
| Hasten, Brittle | 3 | 0 | 3 | 0 | 3 |
| Ramjet, Hex | 3 | 3 | 0 | 0 | 2 |
| Volley, Volley | 3 | 0 | 3 | 0 | 2 |
| Swell, Serrated | 3 | 3 | 0 | 0 | 2 |

| Crowd weapon on a boss, per gold | fire: of the Lens | of the Harpoon | arcane: of the Lens | of the Harpoon |
|---|---|---|---|---|
| Gatling | 51% | 39% | 50% | 45% |
| Siege Orb | 33% | 25% | 14% | 13% |
| Tesla Coil | 49% | 37% | 40% | 36% |
| Pulse Obelisk | 35% | 27% | 18% | 16% |
| Mine Layer | 42% | 32% | 20% | 18% |
| Familiar Kiln | 12% | 9% | 7% | 7% |
| Sky Anchor | 49% | 37% | 15% | 14% |

Over 8 times the bare tower: Gatling boss fire 11.9 (Hex, Longshot, Serrated); Gatling swarm arcane 11.5 (Conductor, Hasten, Brittle); Gatling mixed fire 90.0 (Hex, Spin-Up, Event); Siege Orb boss arcane 10.0 (Ramjet, Hex, Serrated); Tesla Coil boss fire 24.2 (Hex, Longshot, Serrated); Tesla Coil boss arcane 33.7 (Hex, Longshot, Serrated); Tesla Coil swarm arcane 8.2 (Volley, Volley, Event); Tesla Coil mixed fire 24.5 (Mitosis, Brittle, Event); Familiar Kiln boss arcane 8.8 (Swell, Hex, Serrated)
