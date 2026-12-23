# Where things stand, and what is left to do

State of 23 December 2026. This is the one list: details and measurements are in the documents it links to. When something is done, take it off
here and say so in its own document.

## State

| Part | State |
|---|---|
| Battles | Ten opening battles that teach the game, then sieges of three acts with seven waves each, then endless waves. Eight maps, three lands, sixteen steps of Danger |
| Towers | 13 weapons, 7 elements, 25 runes, 23 Keystones. Every weapon has its own paths of specialisation (`PATHS2`, on for everyone, not yet balanced) |
| Look | Light, roads, rock, firs and fire follow the paintings. Towers on slopes stand on a plinth built for the spot; trees and landmarks do not hide the horde |
| Speed | On GitHub's software renderer a full wave costs 1% more to draw than before the new look, near and far. Slow computers give up the dear extras first ([performance.md](design/performance.md)) |
| Freezes | Nearly everything a battle shows is finished behind the loading bar ([loading.md](design/loading.md)) |
| Balance | **Paused at the owner's wish.** No number changes until they ask |

## Waiting for the owner

- A speed test from a real computer with this version: [`?bench=1`](https://cktang88.github.io/tower-defense/?bench=1). The last one is older than the new look. There is no graphics card, phone, Safari or loudspeaker where this is built.
- Whether the last opening battle still freezes, and what was on the screen when it did.
- Whether choosing runes still leads to wrong clicks.
- When balance work goes on.

## Known faults

- Cracks on a damaged bridge do not show from 60 m in a test view. A broken bridge does show. Older than the work of 23 December (`src/render/environment/bridgeDamage.ts`).
- The gorge wall of the Canyon looks a little like masonry from the side (`beds.ts`).
- Skins in full sun are a little pale from a very low camera. `CLEAR` and `EDGE` in `crowdlight.ts` must not go up again: whole crowds burned white. Judge with 300 foes or more.
- Black scorch marks can cover the land between towers by the end of a wave with a fire Siege Orb. Seen before the new roads; look again first.
- About 16,700 foes at wave 31 can hold the game up for more than a second. Hardly reached in real play.
- When Auto quality steps down, trees and rock go simple at the next move of the camera, not gradually.

## Speed

- **Shadow shaders** of a battle's close-ups, boulders and props are still built on first sight: 20 to 60 ms each, mostly in the first seconds.
- **The loading bar** before a new battle grew by about 6 s on the build machine (5 to 11 s for The Warlord). Shorten it by building fewer shaders, not by letting them back into the fight.
- **The sim in a worker.** Planned step by step in [performance.md](design/performance.md); only if the speed test shows that the sim is a large part of slow frames.
- Far firs still use cut-out boughs: about a tenth of the cost of a frame at zoom 120.
- First download: about 960 kB of code against a goal of 945 (it stops at 1050).

## Look

- Still unlike the paintings: the valleys are hillier, few trees stand in the middle, the left cliff is plain. The first two need changes to the maps.
- Not begun: light shafts, an hour of the day for each opening battle, lower opening views for three of them.

## Balance, when it goes on

Notes and first steps: "Paused" in [play-findings.md](play-findings.md) and "Next steps" in [runes.md](design/runes.md).

1. Bots read the warning about flyers and buy for it: `tools/balance/paused-flyers.patch` (`git apply`; written, not yet seen to work in a game).
2. The 24 games again, and 8 with the Orb hitting flyers, to learn why flyers take most of the lives.
3. The new paths in whole sieges. Crawlers with Minefield, and Starfall with Extinction Event, should become good pairs.
4. Satchels as the opening (`SATCHEL`, off), with gentler waves 1 to 5.
5. Wrecking Ball and Spring Plate are weak for their price outside narrow places.
6. The first five steps of Danger ask for something new ([danger.md](design/danger.md), a proposal).

`node --import tsx tools/balance/bot.mts 2 smart` has lost at wave 8 since the horde got harder, so it no longer tells whether a change broke the game. Tests, the Play workflow and `tools/balance/quick.mts` do.

## Ideas, not promised

- More physics weapons: Gibbet Crane, Sluice, Portcullis, Drag Chain, Snowball ([physics-weapons.md](design/physics-weapons.md)).
- Tell a player whose page has been open for long that a newer version is out.
