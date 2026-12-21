# Meta progression that matters after a lost run

The question is what a player should carry out of a lost run so that wave 1 feels new again. The aim is to avoid a grind toward +5%.

## What the references do

**Hades.** The Mirror of Night is mostly a set of sideways choices. Each mirror slot holds two talents, and the player swaps between them freely, so it reads as a loadout rather than a grind. Weapon Aspects change what a weapon *is*. Keepsakes are one equipped rule per region. The Pact of Punishment (Heat) lets players pick their own difficulty modifiers in exchange for rewards and story. Every death also advances the story in the House, so losing pays off in plot rather than numbers.

**Slay the Spire.** Losing still unlocks cards, relics and characters through per-character score thresholds, and those add *options* to the reward pool. Ascension stacks one named rule per level, so mastery has a ladder without inflating the player. Mega Crit's GDC talk on metrics shows the card pool was tuned through win-rate data. Breadth was the progression.

**Dead Cells.** Blueprints drop in a run and are paid for with Cells at the Collector. That adds weapons to the *drop pool*. The game also has a "reset to legacy" option, because a bloated pool dilutes builds. Lesson: unlocks should stay curated and few.

**Balatro.** Decks change the rules of a run (for example, Abandoned has no face cards). Stakes stack difficulty per deck, and the Collection tracks every Joker discovered. Joker discovery is the codex, and it is the real long-term goal.

**Rogue Legacy 2.** The Manor is the vertical stat grind that players now criticise ("I'd have won if I'd ground more"). It is redeemed by House Rules (player-set difficulty) and by heirlooms, which unlock traversal and therefore new routes.

**Vampire Survivors.** PowerUps are flat stats, but players remember the *unlocks*: characters, weapons, arcanas and stages, each tied to an in-run challenge such as "survive 10 minutes with X". The challenge list is a to-do list that teaches the systems.

**Into the Breach.** Squads and pilots unlock through achievements and coins. A pilot's skill is a rule. A failed timeline lets one pilot carry forward, which is the story told through mechanics.

**Monster Train.** Clans unlock through clan level, and there are 25 Covenant ranks. Each run pairs two clans, so unlocks multiply rather than add.

**Ravenswatch.** Heroes and talents unlock through per-hero progression. Talents add choices but no raw power.

**Rogue Tower and Kingdom Rush.** Rogue Tower's meta is mostly stat-based (+% damage), and it is the most criticised part of an otherwise good TD roguelike. Kingdom Rush's star upgrades are also stats, but heroes and stage challenges (Iron and Heroic modes) supply the real replay value.

## Principles we take

1. **Unlocks add options, not power.** A lost run unseals runes, Keystones and Masters into the *pool*, Slay the Spire and Dead Cells style. A veteran run is wider, not easier.
2. **Goals are the to-do list.** Vampire Survivors and Balatro show that a visible list of concrete challenges ("Reach wave 8", "Shatter 250 frozen foes in one run") teaches the systems and gives every run a target, including runs that lose.
3. **Alternate starts beat stat sliders.** Hades Aspects, Balatro decks and Slay the Spire characters all work because each start has a *rule and a ban*. That makes the player play differently from wave 1.
4. **Player-chosen difficulty.** Heat (Hades) and Covenants (Monster Train) let mastery buy reward and story. Ascension (Slay the Spire, which we already had) stays as the win ladder.
5. **The currency buys rules.** Keepsakes (Hades) cost Essence and are picked one per run, so the shop is a choice, not a ratchet.
6. **Losing tells you something.** One Chronicle page is revealed per finished run (Hades). The defeat screen always shows what changed and what is nearest.
7. **Keep the pool curated.** Few, strong, distinct unlocks (Dead Cells' bloat lesson). No +5% entries.

## What we built (game/meta.ts, ui/meta.ts)

- **Goals (14).** Each unseals concrete content:
  - Runes such as Sky Anchor, Familiar Kiln, Midas Ingot, Event Horizon, Mitosis, Resonance, On Shatter and Singularity. These start *sealed* and never appear in drafts until a Goal unseals them.
  - Keystones (8 of 20 start sealed).
  - Masters, the Pact board and a second Keepsake slot.
  - Progress is lifetime or best-of-run, so losses count.
- **Foundry Masters (6).** These are alternate loadouts, each with a rule and a ban:
  - Pyrewright: fire kit plus Eternal Pyre; frost is forbidden.
  - Rimewarden: shatter kit; fire is forbidden.
  - Usurer: gold, with a weaker Heart.
  - Voidwright: gravity kit; lightning is forbidden.
  - Tinkerer: +1 modifier slot; only Gatling and Tesla can be forged.
  - Engineer: the default kit.
- **Pacts of Ruin (8).** Player-picked Heat, +15% Essence per point, and the only route to the "Glutton for Ruin" goal. One pact (Champion's Tithe) also means more Keystone rolls.
- **Keepsakes (6).** Bought with Essence, one equipped per run (two after a Goal). Each is a rule:
  - Ember Locket: start each run with a Keystone choice.
  - Loaded Die: flat reroll cost.
  - Surveyor's Map: four roads at each act's end.
  - Founder's Notes: start with one random rune you do not own.
  - Keystone Crucible: Keystone finds offer one more choice.
  - Merchant's Scale: scrapping a draft pays double gold.
- **Codex.** New tabs for Keystones (seen or sealed), Masters and the Chronicle. These sit beside the existing evolutions, relics and runes tabs.
- **Chronicle.** Thirteen lore pages, one per finished run; the last page needs a win.
- **Recap.** The defeat and victory screen lists Essence (with the Heat multiplier), the Goals completed with what they unsealed, the new Chronicle page, and the three nearest Goals with progress bars.

The existing Essence shop for starting runes stays as a sink: it buys convenience, never power.

## Sources

- Hades: [Mirror of Night](https://hades.fandom.com/wiki/Mirror_of_Night), [Weapon Aspects](https://hades.fandom.com/wiki/Weapon_Aspects), [Pact of Punishment](https://hades.fandom.com/wiki/Pact_of_Punishment), [Keepsakes](https://hades.fandom.com/wiki/Keepsakes); [Supergiant on failure in roguelikes (Tom's Guide)](https://www.tomsguide.com/features/hades-exclusive-interview-supergiant); [PC Gamer on how Hades softens failure](https://www.pcgamer.com/au/how-hades-and-going-under-soothe-the-sting-of-failure); [Hades meta-progression breakdown](https://saschb2b.github.io/game-mechanics/games/hades/meta-progression)
- Slay the Spire: [Ascension](https://slay-the-spire.fandom.com/wiki/Ascension), [Unlocks](https://slay-the-spire.fandom.com/wiki/Unlocks); [GDC 2019, Metrics-Driven Design and Balance](https://www.gdcvault.com/play/1025731/-Slay-the-Spire-Metrics)
- Dead Cells: [Blueprints](https://deadcells.fandom.com/wiki/Blueprints), [The Collector](https://deadcells.fandom.com/wiki/The_Collector)
- Balatro: [Stakes](https://balatrogame.fandom.com/wiki/Stakes), [Decks](https://balatrogame.fandom.com/wiki/Decks), [Collection](https://balatrogame.fandom.com/wiki/Collection)
- Rogue Legacy 2: [House Rules](https://roguelegacy.fandom.com/wiki/House_Rules), [Manor](https://roguelegacy.fandom.com/wiki/Manor_(Rogue_Legacy_2))
- Vampire Survivors: [Unlocks](https://vampire-survivors.fandom.com/wiki/Unlocks)
- Into the Breach: [Squads](https://intothebreach.fandom.com/wiki/Squads), [Pilots](https://intothebreach.fandom.com/wiki/Pilots)
- Monster Train: [Covenant](https://monster-train.fandom.com/wiki/Covenant)
- Ravenswatch: [official site](https://ravenswatch.com/)
- Rogue Tower: [Steam page and reviews](https://store.steampowered.com/app/1843760/Rogue_Tower/); Kingdom Rush: [Upgrades](https://kingdomrushtd.fandom.com/wiki/Upgrades)
- Meta progression in general: [GameBrief glossary](https://www.gamebrief.net/glossary/meta-progression); [player discussion on unrewarding meta progression](https://scribe.disroot.org/comment/9255518)
