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
| `LONGSHOT=1` | One enemy takes the full shot. Blasts, jumps, ground and further shots deal a fifth to the others. A line keeps its full force. The burn counts the slower fire rate, and a familiar loses a bite even when it kills. | it leaves the best boss sets of all but one weapon |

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
- Detonator without its damage penalty, and stronger Fracture pieces.
- Ricochet on the Siege Orb, Boomerang on the Pulse Obelisk, Lance on the Mine: runes that do nothing there today.

## Rejected
- Neighbours with different runes help each other: two cheap towers full of odd runes pay for ten identical ones.
- A cap or a price on the same rune in many towers: a finished tower costs so much that a bearable price moves nothing. Path of Exile 2 tried a cap and withdrew it.
- Hasten as two weaker shots: Hasten is in no weapon's best three.
