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
- Three pairs said the same thing (enemy health, enemy speed, fewer cards) and are now one step each. The old last tier did three things and is now two steps.
- Danger 0 is the normal game and does not change. Enemy health, numbers, speed and the price of a leak grow from nothing in wave 1 to full in wave 9, as before.
- Goals double: **Glutton for Ruin** (hold the first act) and **The Long Climb** (win) both ask for Danger 1, 2, 4, 8, 16. The Spring Plate stays on "hold the first act at Danger 1". Nothing on the ladder makes the player stronger.

| Step | | Step | |
|---|---|---|---|
| 1 | Enemies have 30% more health | 9 | Smelters cannot be built |
| 2 | Waves are 15% larger | 10 | 2 extra champions every wave |
| 3 | Start with 20% less gold | 11 | A further 60% health |
| 4 | Enemies that get through cost 50% more lives | 12 | Keystone finds offer one choice fewer |
| 5 | Enemies move 10% faster | 13 | The treasury pays no interest |
| 6 | Reward cards cannot be rerolled | 14 | 25 fewer lives |
| 7 | The horde learns your elements twice as fast | 15 | Waves a further 40% larger, enemies 10% faster |
| 8 | One reward card fewer after each wave | 16 | A further 60% health |

## Old saves
- Ascension 1 to 10 become Danger 1, 2, 3, 4, 5, 7, 8, 11, 13, 16: the step that holds the same hardships.
- Danger carried with Pacts (0 to 11) becomes the step at the same mark of the goal: 1, 3, 5, 8, 11 are now 1, 2, 4, 8, 16.
- The better of the two counts. Goal levels, rewards and everything opened stay. A run under way keeps exactly the hardships it began with.
- The first win used to open Ascension; now it gives a tale, The Morning After.

Code: `src/game/danger.ts` (steps, rules, old saves), `carryDanger` in `src/game/goals.ts`, the row in `src/ui/danger.ts`. Tests: `tests/danger.test.ts`.
