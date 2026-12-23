# Danger: one ladder of harder runs

Replaces Ascension (ten tiers, opened by winning, chosen on the title screen) and Pacts (eight hardships with Danger points, in the Foundry).

**In one sentence:** Danger goes from 0 to 16. Each step adds one hardship to those before it and pays 15% more Essence. Hold the first act at your highest Danger and the next one opens.

## What others do, and what we take
- **Slay the Spire, Ascension:** one number; each level keeps the earlier ones and adds a named rule; a win opens the next. *Taken:* the number, and one new rule to read at a time. This is what a new player gets in ten seconds.
- **Balatro, stakes:** the same ladder, drawn as a row of chips beside the deck you start with. *Taken:* the row, on the screen where a run starts, with done, open and closed steps in sight.
- **Monster Train, Covenant:** the same again with 25 ranks, chosen as a run begins. *Taken:* the choice stays free, any open step, every time. *Not taken:* the length.
- **Hades, Pact of Punishment (Heat; Fear in Hades II):** a board of conditions to mix, and rewards that ask for a total. *Taken:* goals ask for "Danger n or more". *Not taken:* the board. It asks a new player to read and weigh every line before the first harder run, and most would pick the cheapest points. Our board had that fault: "no rerolls" paid as much as 20% more enemy health.

Lost with the board: choosing which hardship. Masters and Keepsakes still shape a run by choice.

## Rules
- The first Warlord's fall brings Danger as a gift, as it brought Pacts. The first win opens it at once if it still waits among the gifts. Later steps open the same way: by holding the first act (7 waves) at the highest open step. One step a run, won or lost.
- Every step costs about the same, and no two in a row only add health.
- Danger 0 is the normal game and does not change. Enemy health, numbers, speed and the price of a leak grow from nothing in wave 1 to full in wave 9, as before.
- Goals double: **Glutton for Ruin** (hold the first act) and **The Long Climb** (win) both ask for Danger 1, 2, 4, 8, 16. The Spring Plate stays on "hold the first act at Danger 1". Nothing on the ladder makes the player stronger.

| Step | | Alone, lives lost against Danger 0 |
|---|---|---|
| 1 | Enemies have 15% more health | ×1.40 |
| 2 | Waves are 15% larger | ×1.41 |
| 3 | Start with half the gold | ×0.96, not felt by the simple bot |
| 4 | Enemies that get through cost 40% more lives | ×1.39 |
| 5 | A further 15% more health | as 1 |
| 6 | Kills pay 20% less gold | ×1.10 |
| 7 | Enemies move 15% faster | ×1.13 |
| 8 | One reward card fewer after each wave | ×1.11 |
| 9 | A further 15% more health | as 1 |
| 10 | Smelters cannot be built | not felt by the simple bot |
| 11 | No lives back after a wave | not felt: the count is of lives lost |
| 12 | Tower levels cost 20% more | ×1.06 |
| 13 | A further 15% more health | as 1 |
| 14 | 15 fewer lives at the start | a fifth of the Heart |
| 15 | Waves are a further 15% larger | as 2 |
| 16 | A further 15% more health | as 1 |

## How the steps were weighed
`LIVES=6000 PUSH=1.5 node --import tsx tools/balance/hardships.mts naive 1,2,3,4,5,6` plays every hardship alone: the simple bot, waves 1 to 10, six seeds,
against the same horde without it, on the harder horde (23 December, 128cce5). All games use 1.5 times the health and 6000 extra lives, so that every run bleeds and
none ends early. Danger 0 loses 320 lives there. Without the 1.5 four of six seeds lose almost nothing and one decides the mean.
Read the numbers as "small, middling, cliff": one seed can move a step by a third, and nothing between ×0.95 and ×1.15 can be told from the next.

- **The harder horde made its own steps heavy.** Waves 25% larger went from ×1.23 to ×1.82, a further 25% health from ×1.39 to ×1.83. At 15% both are ×1.4.
- **Stacked**, at the game's own health, mean of six seeds, lives lost in waves 1 to 10:

| Danger | 0 | 1 | 2 | 4 | 6 | 8 | 12 | 16 |
|---|---|---|---|---|---|---|---|---|
| 25% (20% in step 1) | 66 | 146 | 307 | 483 | 935 | 1097 | 1838 (3 seeds) | 3860 (3 seeds) |
| 15%, as it is now | 66 | 169 | 245 | 296 | 469 | 601 | 906 | 1769 |

- Extra health comes in five small steps, never two in a row: ×2.0 in all.
- **Smelters** stay although the simple bot builds none: `smart` with `THRIFTY=1` earned 24% less gold by wave 10 without them (old horde).
- No step touches resistances (nothing resists more than 80%).
- The simple bot loses more than a whole Heart on some seeds at Danger 0. How a good player fares is not measured.
- **To do when the rebuilt specialisations are live:** the same command again, and this table.

## Old saves
- Ascension 1 to 10 become Danger 1, 2, 3, 4, 5, 7, 8, 11, 13, 16 (a fixed table).
- Danger carried with Pacts (0 to 11) becomes the step at the same mark of the goal: 1, 3, 5, 8, 11 are now 1, 2, 4, 8, 16.
- When the steps were weighed again (twice, see above), nobody's step changed: Danger 5 stays Danger 5.
- The better of the two counts. Goal levels, rewards and everything opened stay. A run under way keeps exactly the hardships it began with.
- The first win used to open Ascension; now it gives a tale, The Morning After.

Code: `src/game/danger.ts` (steps, rules, old saves), `carryDanger` in `src/game/goals.ts`, the row in `src/ui/danger.ts`. Tests: `tests/danger.test.ts`.
