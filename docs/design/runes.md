# Runes: different towers want different runes

A player who wants the strongest tower used to put the same six runes in every tower. This page says why, what we change, what we expect of it and when we take it back.

## Why it was so
- A winning tower carried 6 runes. The run owned about 8, the same starters every time, and 2 to 3 of the 8 did nothing on a given weapon. There was nothing to choose.
- With only the starters to pick from, a search gives every weapon nearly the same five. With every rune to pick from, eight weapons want eight different sets.
- But then two others lead. Chosen when owned (40 cases, 14 of 25 runes owned): Volley 74%, Longshot 56%, Overcharge 45%, Hasten 13%. More runes alone would bring the complaint back under new names.

## The four changes
Each has a switch, off in the game until full games have been played with it. The texts follow the switch.

| Switch | Change | Take it back if |
|---|---|---|
| `SECOND=1` | A part card brings a second rune, shown on the card. | the second rune stays unused in most runs, or cards run dry before wave 16 |
| `SLOTS=1` | Slots at levels 4 and 7: five at most, not seven. A merged tower gets one more, not two. | competent wins fall by more than 10 points with `SECOND` on. First remedy: more damage a level, not a slot |
| `VOLLEY=1` | Three shots at 60% (five at 44%), each at a different enemy; a lone enemy takes one. Barrage adds 15% for every extra shot, not 30%. | Volley is chosen in fewer than 20% or more than 50% of the builds that could have it |
| `LONGSHOT=1` | One enemy takes the full shot. Blasts, jumps, ground and further shots deal 40% to the others. A line keeps its full force. The burn counts the slower fire rate, and a familiar loses a bite even when it kills. | it leaves the best boss sets of all but one weapon |

Runes in saved towers stay where they are, also when there are more of them than slots.

## Goals
At least six seeds a plan, the same seeds before and after. Use is counted only where the run owned the rune.

| | before | goal |
|---|---|---|
| highest use of a rune in wins | to be measured | 50% |
| chosen when owned: Volley, Longshot, Overcharge | 74, 56, 45% | under 50% each |
| cases where a clearly different set reaches 83% of the best | 31 of 40 | 32 or more |
| competent wins | to be measured | the same |

## What the sim says so far
One tower at one spot, few seeds: good for a direction, not for a balance figure.
- A search over 45 cases (nine weapons, armour emulated as a share of the hit): chosen when owned, Volley 74 to 44%, Longshot 56 to 22%; the highest is now Ramjet with 51%. Volley is in none of 18 best boss sets. A clearly different set reaches 83% in 30 of 45 cases, short of the goal.
- The best sets do 25 to 30% less damage than before, part of it from the armour. So the switches stay off until win rates are compared.
- Volley alone against an empty slot, six crowd weapons, median of three seeds: with fire 1.70 before, 1.27 after; with lightning 2.18 before, 1.79 after. At 50% a shot it was worse than an empty slot with fire (0.96).
- Gatling in a mixed group, five seeds: with lightning 2.2 before, 1.4 after. With fire it rose from 3.0 to 3.6, because three different enemies burn instead of one.
- Longshot alone, fire, a crowd: Siege Orb 1.67 before, 0.81 after; Mine 1.69 before, 1.21 after.
- Longshot's fifth is taken off after a tower's damage is thinned out for a crowd (`World.spread`). Taken off before, the thinning gave it all back.

## The second round: runes that do something the crowd limit does not swallow
A tower deals about three of its own hits in full to a crowd (`World.spread`). Every rune that only adds enemies ran into that limit and did nothing on Orb, Obelisk and Mine. The limit stays, because it ended the wins with one weapon. These runes now do something beside it. All switched off.

Each number is the damage with the rune over the damage without it: alone / beside two other runes. Level 5, fire and arcane, against the enemies the rune is meant for, two seeds.

| Switch | What the rune does now | Best when | before | after |
|---|---|---|---|---|
| `DETONATOR` | on weapons that already explode: +6% damage for every further enemy in the blast, up to +50%, and no penalty; nothing at all on Tesla and Kiln, and marked so | enemies stand close together | Orb 0.98/0.97, Obelisk 0.96/0.95, Mine 1.01/0.96 | 1.32/1.39, 1.43/1.40, 1.30/1.37 |
| `CONDUCTOR` | who it hits by an arc or a blast takes 25% more from every tower for 4 s | many towers fire at one crowd | Orb 1.03/1.03, Obelisk 1.00/1.02, Mine 1.05/1.04, Kiln 1.08/1.07, Tesla 1.18/1.15, Gatling 1.36/1.50, Lens 1.35/1.12 | 1.09/1.19, 1.19/1.19, 1.16/1.22, 1.27/1.27, 1.37/1.40, 1.57/1.70, 1.45/1.20 |
| `FRACTURE` | who a piece hits walks half as fast for 2 s | the crowd must stay in range longer | way 1 to 6 | way 7 to 33 (see below) |
| `RICOCHET` | keeps 80% a bounce, and that is not thinned out | loose groups | Gatling 1.15/1.22, Kiln 1.10/1.10 | 1.24/1.33, 1.26/1.27 |
| `MITOSIS` | half the shots come twice and count as shots; a familiar splits once, after two hits | the enemies are too tough for a familiar to kill | Orb 1.15/1.06, Tesla 1.17/1.04, Gatling 1.08/1.15, Kiln 1.04/1.01 | 1.36/1.19, 1.35/1.13, 1.27/1.29, 1.32/1.18 |
| `RESONANCE` | neighbours +35% damage, and its own tower loses nothing | the tower stands among three others | Gatling 1.08/1.08, Orb 1.15/1.02, Mine 1.03/1.02, Obelisk 1.04/1.01 | 1.22/1.21, 1.31/1.21, 1.20/1.20, 1.21/1.17 |
| `RAMJET` | a hit gains with the square of its distance from the tower, at the end of the range +130%, on a Focus Lens +260%; nothing else | the tower stands far from the road | Lens 1.68/1.62, Gatling 1.17/1.22, Orb 1.27/1.33, Kiln 1.32/1.48 | Lens 1.40/1.30. At +100%: Gatling 1.19/1.24, Orb 1.09/1.12, Kiln 1.14/1.12 |
| `HALO` | a Focus Lens keeps its beam, and a wheel of light round its head burns the three nearest enemies within 8 m | the tower stands close to the road | Lens 0.84/0.69 | 1.37/1.10 |
| `CATALYST` | bursts only an enemy with two of burn, poison and bleed; x1.5 for two, x2.25 for three | several afflictions meet on one enemy | alone, fire and arcane: Gatling 1.51/1.64, Orb 1.21/1.32 | alone: 1.00 on purpose; with fire and Serrated as before |
| `SEEKER` | an orb lands where most enemies are, within 8 m of the one picked | enemies come in clumps | Orb 1.00/1.15 | 1.11/1.27 |

Fracture keeps its damage (Orb 0.97/1.02, Mine 1.22/1.18, Obelisk 1.02/1.00, Kiln 1.12/1.13, Gatling 1.38/1.55, Lens 1.60/1.23). "Way" is how much less far the crowd gets, as `contracts.mts` counts it. On the Obelisk, where it is weakest, it is still close to nothing. These were measured before arcs stopped making enemies limp, which only matters together with Conductor.

The Orb was measured again after it began to fire every 3 seconds. It hits rarely now, so a mark of 4 seconds helps it little by itself.

Conductor has a mark that helps every tower, so its own figure is the lower bound.

### Three relics and a Keystone that did almost nothing
One tower at level 6 of the kind the card is for, with the card over without it, two seeds. All switched off.

| Switch | Card | What it does now | before | after |
|---|---|---|---|---|
| `CENSER` | Plague Censer | whoever dies poisoned bursts: a third of its full health to each of the six nearest within 3.5 m. The crowd limit does not count it. What the burst itself kills does not burst again: with that, a dense swarm went up all at once (1.56) | swarm 1.00, brutes 1.00, ogres 1.03 | 1.24, 1.27, 1.18 |
| `PYRE` | Eternal Pyre | a fire never goes out before the enemy is dead; then it leaps 5 m as before | swarm 1.02, undead 1.02, boss 1.00 | 1.08, 1.20, 1.22 |
| `TWINS` | Twin Souls | every familiar leaves its Kiln with a twin; no more splitting on a kill | swarm 1.06, undead 1.03, boss 1.42 | 1.30, 1.59, 1.50 |
| `ECHO` | Echo Chamber (Keystone) | as today, and bonus effects hit twice as hard | swarm 1.16, undead 1.10, boss 0.85 | 1.56, 1.42, 0.99 |

### Elements against armour
| Switch | Change |
|---|---|
| `SEAR` | armour counts at half its weight against burns, poison and bleeding |
| `BRITTLE` | armour stops 25% less on a chilled enemy, for every tower |
| `GAP` | arcane critical hits ignore half of armour |
| `RANSOM` | a heavy enemy that gold has touched drops 5% of its bounty for every tenth of its health it loses |

The table below was measured with stronger values (armour 40% less on a chilled enemy, arcane critical hits past all of it), so frost and arcane now gain less than it says.

Damage to one juggernaut by a tower without runes, before and after, three seeds:

| | fire | poison | frost | lightning | gravity | arcane | gold |
|---|---|---|---|---|---|---|---|
| Siege Orb | 2348 to 1900 | 1913 to 1671 | 159 to 307 | 771 | 287 | 485 to 1195 | 152 |
| Gatling | 1178 to 978 | 5278 to 3749 | 666 to 1287 | 1807 | 955 | 1294 to 2493 | 445 |
| Tesla Coil | 583 to 420 | 1341 to 908 | 122 to 236 | 465 | 188 | 281 to 707 | 88 |

`CRUSH`: every other enemy caught in the same gravity blast adds 10% to the damage a heavy one takes, up to +150%. A heavy enemy alone takes nothing more. Ransom is small: with the Gatling 12 to 14 coins on a juggernaut it does not kill.

### Two limits, checked with every switch of this round on
- **No crowd weapon passes 60% of the Focus Lens per gold on one tough enemy**, level 5, with the best pair of runes a greedy search found for each element. An arcane Gatling comes closest to it on the Juggernaut (55%; 39% of the Harpoon Gun), a fire Orb on the Warlord (50%). With three runes the best Lens itself loses a fifth to the new Ramjet, because a second one is worth only half: 5775 to 4706 per 1000 gold.
- **Mitosis, Volley and Ricochet together stay below the weapon's best three runes of today** in a crowd (times the bare weapon): Gatling 4.6 against 7.3, Orb 3.1 against 3.2 without Ricochet, Kiln 3.3 against 26.9.

### Tried and dropped: a reason for more hits with fire
Only the hottest burn counts, so more shots add nothing to a fire tower. Three ideas, each with Hasten, Conductor and Volley on a fire Gatling:
- the fire leaps to a neighbour that is not burning: 1.18 to 1.17, 1.10 to 1.09, 1.40 to 1.42
- every hit makes the burn last longer (up to 10 s): 1.18 to 1.17 with Hasten, the only pair that was finished
- a burn starts at 40% and builds up over five hits: 1.18 to 1.18, 1.10 to 1.12, 1.40 to 1.43
In a crowd everybody burns all the time already, and new hits come long before a burn ends. So this is unsolved.

## The package: `RUNES2=1`
One switch for exactly what would go live; in the browser `?runes2=1`. It turns on slots, Volley, Longshot, every rune and element switch of the second round, and seven rules that came out of [the search](rune-search.md). The relics (`CENSER`, `PYRE`, `TWINS`, `ECHO`) and `SECOND` stay apart. Each rule also has its own switch.

| Switch | Rule | Why |
|---|---|---|
| `RUIN` | Ruin counts burn, poison, chill and freeze. Bleed and Hex Mark no longer count. | the same two runes fed it on every weapon |
| `JOLT` | A Tesla Coil's first jump stays weak with a Longshot. | the exemption made it 7.8 times a bare one on a boss, now 2.7 |
| `LINE` | A Rail Slug keeps 92% after each enemy, not 75%. | Gatling in a swarm 1.19 to 2.15 |
| `AGAIN` | With no other enemy within 6 m, Fracture's pieces hit a heavy one again: +50%. | it did nothing on a boss |
| `SEEK` | Seeker +35%, not +10%. | swarm: Orb 1.14 to 1.43, Gatling 1.23 to 1.60 |
| `LONE` | Volley with Seeker: each shot needs its own enemy, so a lone boss takes one. | together they put all three shots on him |
| `WANE` | Each further lap of the same Halo shot does half as much to an enemy as its last, never under 10%. | with the ring where the enemy stands, an arcane Gatling came to 80% of the Focus Lens on a boss. Counted for the whole ring instead of each shot, Halo was worse than an empty slot (0.41) |
| `CATALYST` | (as before, and) a tower sets off the same enemy at most once every half second; the count of hits waits. | a fire Gatling with Serrated and Spin-Up came to 81% of the Focus Lens on a boss, now 51% |

`BESIDE` (Longshot's share for the others) and `WANE` in `src/sim/components.ts` are the numbers that may still change; the cards follow them.

The best sets take about 43% less from a boss than those of today. Swarms are not more varied yet.

## Builds each weapon should have
Goals to test against. A star marks sets that a search before the final numbers found to be best or close to it.

| Weapon | For a crowd | The other build | What decides |
|---|---|---|---|
| Gatling | Conductor, Lance, Brittle Hex * | Catalyst, Spin-Up, Hasten * | many weak, or one tough |
| Siege Orb | Overcharge, Colossus, Volley * | Ramjet, Colossus, Overcharge * | crowd or boss |
| Focus Lens | Residue, Overcharge, Event Horizon | Ramjet, Hex, Swell or Serrated * | does another weapon handle crowds? |
| Tesla Coil | Volley, Event Horizon, Conductor | Longshot, Hex, Serrated | crowd or champions |
| Pulse Obelisk | Overcharge, Colossus, Swell | Hasten, Hex, Residue | kills itself, or helps the guns |
| Mine | Volley, Colossus, Residue | Catalyst, Spin-Up, Hex | wide road or tough enemies |
| Kiln | Volley, Conductor, Mitosis | Ramjet, Swell, Hex * | crowd or boss |
| Sky Anchor | Volley, Overcharge, Colossus * | Residue, Hex, Serrated * | loose crowd or boss |
| Harpoon Gun | Volley, Hasten, Hex: opens several tough enemies for the crowd weapons | Longshot, Overcharge, Serrated: one great blow | a column of ogres, or one Warlord |

## After that, if the numbers ask for it
- Another opening every run: Volley, Fracture and Lance stay, three more are dealt.
- Boomerang on the Pulse Obelisk, Lance on the Mine: runes that do nothing there today.

## Rejected
- Neighbours with different runes help each other: two cheap towers full of odd runes pay for ten identical ones.
- A cap or a price on the same rune in many towers: a finished tower costs so much that a bearable price moves nothing. Path of Exile 2 tried a cap and withdrew it.
- Hasten as two weaker shots: Hasten is in no weapon's best three.

## The new tower paths (`PATHS2`): in the game since 23 December 2026, balance still open

**The user switched them on before they were balanced ("we can balance more in the future").** `PATHS2=0` or `?paths2=0` brings the old ones back for comparisons. Everything below about `PATHS2` being off is how it stood just before; the table and the next steps still hold.

The user paused all balance work until they ask for it again. `PATHS2` is off, so players still have the old paths. The code is complete: every weapon has its paths (`src/sim/paths.ts`), its tests (`tests/paths2.test.ts`, `tests/paths3.test.ts`) and keeps the old ids, so saves work. To play with them: `?paths2=1` in the browser, `PATHS2=1` in Node.

### Rules agreed

- A path changes how a tower is used, in one plain sentence, and has a price where it is strong.
- Crowd weapons stay weak against bosses: under 0.4 of a Focus Lens for the same gold on one big enemy, and what their paths add to a hit counts a quarter on anyone big (`TOUGH`).
- No path may be right for every tower. Lookout and Vulture were, before their prices.
- The best new set of a weapon should do 1 to 1.5 times the best old set in whole waves.

### Where each weapon stands

Whole waves 15 and 18, maps 0 and 5, one seed, one tower at level 9 beside five plain ones. Numbers are times the same tower without paths; one seed is noisy, so differences under about 20% mean little.

| Weapon | Best old set | Best new sets measured | Verdict |
|---|---|---|---|
| Gatling | 3.8 | 5.7 Sweep, Vulture, Storm of Steel; 4.6 Close Quarters, Vulture, Storm of Steel; 2.3 Lookout, Vulture, Cataclysm | Storm of Steel a little strong |
| Tesla | 3.3 | 3.5 Live Wire, Vulture, Cataclysm; 3.1 Live Wire, Long Arc, Thunderhead | good, its own paths are worth taking |
| Siege Orb | 5.6 | **19.3 Crater, Cluster Shells, The Big One**; 7.6 Crater, Vulture, The Big One | Cluster Shells with The Big One far too strong |
| Focus Lens | 9.0 | 5.1 Lookout, Vulture, Cataclysm; 3.5 Weld, Vulture, Solar Lance | too weak since Vulture lost strength |
| Harpoon Gun | 1.4 | **3.4 Barbs, Winch, Whaler** | too strong since Whaler shares 1.4 |

Alone in whole waves: Lookout 1.3 to 1.4, Vulture 1.4 to 1.7 (1.1 on a Lens), Close Quarters 1.7 to 1.8, Ambush 1.5 (0.8 on a Siege Orb, where it does nothing useful), Cataclysm Engine 1.7 on a Gatling and 1.8 on a Siege Orb. Cataclysm on a Tesla (2.3) and on a Lens (8.8) was measured before its last change and not since.

Obelisk, Mine, Kiln, Sky Anchor, Boulder, Spring Plate, Wrecking Ball and Prism are only measured in small scenes (`tools/balance/paths2.mts`): there each path does at least what the old one did in the situation it is made for. They have not been in whole waves since the last changes, and the Cataclysm Engine's strength on them (`TOLLS.by`) is an estimate.

### Next steps, in this order

1. Siege Orb: `RAIN.harder` 3.3 to about 1.4. Harpoon: `TIE.share` 1.4 to about 0.9. Gatling: `STORM.share` 0.3 to 0.26. None of the three is measured yet.
2. Focus Lens and Harpoon Gun: let Vulture hit twice as hard for these two, and nobody weaker. Tried on the Lens, not committed: Weld, Vulture, Solar Lance came to 5.3, and Weld, Vulture, Lone Giant to 6.7, or 9.2 with no other tower near. Solar Lance needs a little more as well.
3. Ambush on slow weapons.
4. The other eight weapons and the Cataclysm Engine on all of them in whole waves.
5. The same tables once more by somebody who did not write the paths.
6. 48 games on GitHub, both sides on the same commit: in `tools/balance/job.json` the variants `{"now": {"PATHS2": "0"}, "paths": {"PATHS2": "1"}}`. The planning player picks from fixed lists of paths (`tools/balance/synergy.mts`), so look at them first. The short check (`tools/balance/quick.mts`) said on 23 December, before the last changes: the horde comes 623 of 1000 of the way instead of 634, the boss 1212 instead of 1349.
7. Each level 9 must be recognisable from the play camera. (The paths themselves are on since 23 December; the steps above are balance, which is paused.)

Whole waves: `node --import tsx tools/balance/paths.mts <weapon> wave <old|new> <a+b+c, or none> - 15,18 0,5`.

### What each level 9 looks like

`PATHS2=1 LEVEL=9 GUN=nova SPECS=heartquake START=quake FOLLOW=1 LR_SEED=5 NEAR=8,9,10 T=0.15,0.45 LR_ACES=1 node --import tsx tools/lightrender/shot.mts tools/fx-scenes/siege.mts out.png 640 360`

- `src/render/fx/paths3.ts`. Seen in pictures and clear: Minefield, Standing Stone, Extinction Event, Relay, Full Circle, White Light. Seen, but easy to miss in a crowd: Heartquake, Powder Kegs. Not seen in a picture yet: the rubble of a Landslide.
- `src/render/fx/paths2.ts` has Gatling, Siege Orb, Focus Lens, Tesla, Harpoon Gun and Lone Giant.

### Frame cost

2,500 enemies and 16 towers, one step of the simulation, on a busy machine: median 1.5 to 4.0 ms for the 13 paths measured, Storm of Steel the highest. White Light is not measured.
