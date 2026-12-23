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
- The first Warlord's fall brings Danger as a gift, as it brought Pacts. Later steps open the same way: by holding the first act (7 waves) at the highest open step. One step a run, won or lost.
- Every step costs about the same, and no two in a row only add health.
- Danger 0 is the normal game and does not change. Enemy health, numbers, speed and the price of a leak grow from nothing in wave 1 to full in wave 9, as before.
- Goals double: **Glutton for Ruin** (hold the first act) and **The Long Climb** (win) both ask for Danger 1, 2, 4, 8, 16. The Spring Plate stays on "hold the first act at Danger 1". Nothing on the ladder makes the player stronger.

| Step | | Alone, lives lost against Danger 0 |
|---|---|---|
| 1 | Enemies have 20% more health | ×1.27 |
| 2 | Waves are 25% larger | ×1.23 |
| 3 | Start with half the gold | ×1.24 |
| 4 | Enemies that get through cost 40% more lives | ×1.36 |
| 5 | A further 25% more health | ×1.39 |
| 6 | Kills pay 20% less gold | ×1.10 |
| 7 | Enemies move 15% faster | ×1.15 |
| 8 | One reward card fewer after each wave | ×1.16 |
| 9 | A further 25% more health | as 5 |
| 10 | Smelters cannot be built | not felt by the simple bot |
| 11 | No lives back after a wave | 18 lives by wave 10 |
| 12 | Tower levels cost 20% more | ×1.24 |
| 13 | A further 25% more health | as 5 |
| 14 | 25 fewer lives at the start | a quarter of the Heart |
| 15 | Waves are a further 25% larger | as 2 |
| 16 | A further 25% more health | as 5 |

## How the steps were weighed
`tools/balance/hardships.mts` plays every hardship alone: the simple bot (`naive`), waves 1 to 10, seeds 1 to 3, against the same horde
without it. All games use 1.5 times the health and 1000 extra lives, so that every run bleeds and none ends early. Danger 0 loses 140 lives there.
Three seeds are coarse: taking 25% of the gold from kills instead of 20% moved that step from ×1.10 to ×1.71. Read the numbers as "small, middling, cliff", not to the percent.

- **Were nearly free, now changed or gone:** waves 15% larger (×1.05), 20% less starting gold (×1.06), 10% faster (×1.10), 2 extra champions (×0.96; even 5 only ×1.01,
  because they bring gold), learning twice as fast (×0.79, noise), no interest (×0.78, noise), no rerolls and fewer Keystone choices (the simple bot does neither).
- **Were cliffs, now split:** a further 60% health (×2.17), waves 40% larger and faster (×2.18). Extra health comes in five small steps, never two in a row: ×2.9 in all, where it was ×3.3.
- **Smelters** stay although the simple bot builds none: `smart` with `THRIFTY=1` builds two, and without them earned 24% less gold by wave 10. Its lives
  scatter too much to weigh anything: three seeds did not even tell +30% health from none.
- No step touches resistances (nothing resists more than 80%). With each step alone the ten waves took between 4% less and 4% more time than at Danger 0.
- **Stacked**, at the game's own health: 64 lives lost at Danger 0, 138 at 4, 341 at 8, 492 at 12, 827 at 16 (waves 1 to 10, 1100 lives, so the last ones are near the ceiling).
  Up to 8 that is about ×1.2 a step.
- **To do when the harder horde is live:** the same command again, and this table.

## Old saves
- Ascension 1 to 10 become Danger 1, 2, 3, 4, 5, 7, 8, 11, 13, 16 (a fixed table).
- Danger carried with Pacts (0 to 11) becomes the step at the same mark of the goal: 1, 3, 5, 8, 11 are now 1, 2, 4, 8, 16.
- When the steps were weighed again (see above), nobody's step changed: Danger 5 stays Danger 5.
- The better of the two counts. Goal levels, rewards and everything opened stay. A run under way keeps exactly the hardships it began with.
- The first win used to open Ascension; now it gives a tale, The Morning After.

Code: `src/game/danger.ts` (steps, rules, old saves), `carryDanger` in `src/game/goals.ts`, the row in `src/ui/danger.ts`. Tests: `tests/danger.test.ts`.
