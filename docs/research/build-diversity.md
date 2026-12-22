# How games keep different builds optimal

Question: why do the same runes end up on every tower, and how do games famous for build variety avoid that, even for players who optimise?
Sources were opened and read unless they stand under "Not confirmed". Lines marked **Ours** are our conclusions, not claims from a source.

## What widens diversity

- **Carrying a small part of the pool.** Path of Exile 1 lists [274 support gems](https://poedb.tw/us/Support_Gems) and speaks of
  ["a fully six-linked skill"](https://gamebanshee.com/af448): one skill and five supports, about 2% of the pool.
  **Ours:** in our winning runs a tower ended with about 6 runes and the run owned about 8, so any two builds had to share at least 4 runes.
- **Drawbacks that only some builds feel.** In 3.15, Melee Physical Damage got 10% less attack speed, and GGG noted that
  [Earthquake Bleed is "barely affected"](https://gamebanshee.com/af448). **Ours:** a drawback every weapon feels alike sorts nothing.
- **Closing the hole that makes one part best everywhere.** GGG stopped projectiles fired at once from hitting the same target, and wrote that
  multiple-projectile supports ["aren't absolutely mandatory any more"](https://www.pathofexile.com/forum/view-thread/1248617) (their announcement, quoted by a player).
- **Effects scaled by the weapon's rhythm.** Risk of Rain 2 scales on-hit items by a proc coefficient: a fast nailgun has 0.6, a slow railgun 3.0,
  and [one bleed lasts 1.8 s or 9 s](https://riskofrain2.wiki.gg/wiki/Proc_Coefficient).
- **Prices in a fixed unit.** Noita's Heavy Shot gives [+43.75 damage for +0.17 s of cast delay](https://noita.wiki.gg/wiki/Heavy_Shot), and such
  [delays add up](https://noita.wiki.gg/wiki/Cast_Delay). **Ours:** that is dear on a quick wand and cheap on a slow one; "-20% rate" costs both the same.
- **Weapons that make a part worth more.** A guide to Hades calls the quick Adamant Rail
  ["the best weapon to build stacking effects on"](https://gamerant.com/hades-best-boons-every-weapon/) and gives other weapons other boons. Each ability holds
  [only one boon](https://hades.wiki.fextralife.com/Boons).
- **Parts that change the skill.** Last Epoch has skill tree nodes that [turn Volcanic Orb and Lightning Blast to cold](https://forum.lastepoch.com/t/beta-0-7-8-patch-notes/20271/2).
- **Looser synergies.** Diablo II: Resurrected 2.4 cut synergy costs so that points were free for other skills, with the stated aim of
  ["expanding more skill build variety"](https://news.blizzard.com/en-gb/article/23765907/diablo-ii-resurrected-patch-2-4-balance-ptr).

## What narrows it

- **Plain multipliers.** GGG on its own supports: ["by far the correct choice is just to stack on all the multiplicative damage bonuses"](https://gamebanshee.com/af448)
  and ignore the interesting ones.
- **A stat everyone needs.** Blizzard saw critical and Vulnerable damage in Diablo 4
  ["often viewed as a hard requirement"](https://www.gamesradar.com/diablo-4-season-1-patch-nerfs-vulnerable-to-make-it-less-of-a-hard-requirement-for-builds).
- **One card that eats its neighbours.** Balatro's maker sometimes finds a card ["just too good"](https://rogueliker.com/balatro-interview/), so that it "cannibalises all the adjacent strategies".
- **A part nobody picks.** In Slay the Spire such a card is ["basically not a card in our game"](https://www.gamedeveloper.com/design/how-i-slay-the-spire-i-s-devs-use-data-to-balance-their-roguelike-deck-builder).

## What each game got wrong

- **Path of Exile 1:** the 3.15 cut took [20 to 40% of the damage](https://gamebanshee.com/af448) from full damage setups. Bow and trap supports were left alone, and GGG says
  bows and traps came out strong. Earlier, the projectile fix left overlapping blasts able to hit twice, [as players in the thread point out](https://www.pathofexile.com/forum/view-thread/1248617).
- **Path of Exile 2:** it allowed one copy of each support per character, to stop
  ["the same 5 most powerful supports on every skill"](https://www.pathofexile.com/forum/view-thread/3826682). Version 0.3 removed the limit, because the team also wanted
  players to combine skills. **Ours:** a cap spreads parts around; it gives the second skill no reason to want different ones.
- **Slay the Spire:** one change took Dual Wield from ignored to ["totally broken"](https://www.gamedeveloper.com/design/how-i-slay-the-spire-i-s-devs-use-data-to-balance-their-roguelike-deck-builder).
  They found both by comparing how often a card is picked with how often it wins.
- **Vampire Survivors:** a weapon evolves with [one paired item](https://www.digitaltrends.com/gaming/vampire-survivors-evolution-guide/).
  **Ours:** pairs differ by weapon, but each has one answer, so it becomes a checklist.

## The ladder: how diverse is Path of Exile really?

GGG published [shares for the Synthesis league in 2019](https://www.pathofexile.com/forum/view-thread/2504049). Among PC characters of level 90 and up, Trickster had 21.6%,
Occultist 19.3% and Elementalist 14.5%: three of 19 ascendancies held 55%. Berserker had 0.26%.

Limits: one league, seven years old. It counts ascendancies, not skills or supports, so very different builds can hide in one share, and popularity is not strength.
We found no usable shares for support gems; poe.ninja, which collects them, blocks automated reading. So we cannot say which supports were everywhere.
**Ours:** even a game famed for variety has a steep ladder. Aim for weapons that want different runes, not for equal shares.

## What it means for us

1. Runes on a tower must be a small part of those owned. No balance number helps before that.
2. Then the runes that are good everywhere need a drawback only some weapons or enemies feel. In our own test with every rune owned, Volley was in 21 and Longshot
   in 20 of 40 best sets, Hasten in none: more choice alone would only swap the favourites.
3. A lower number leaves a must-have a must-have. Change what the rune does, one rune at a time, and measure use only where it was owned and works.
4. No caps or taxes on the same rune across towers.
5. Give runes that do nothing on a weapon an effect of their own there.

## Not confirmed

Known only from search summaries; the pages could not be opened. Do not build on these without checking.

- Diablo 4 1.2.0 gave critical, Vulnerable and Overpower damage a fixed multiplier and made the rest additive ([overview](https://vulkk.com/2023/10/11/diablo-4-update-1-2-0-season-of-blood-changes-overview-and-patch-notes/)).
- After Diablo 2 1.10, sorceresses with three elements became rare ([wiki](https://diablo2.diablowiki.net/Synergy)).
- A GemCraft gem in a trap deals 80% less damage and has an 80% stronger special ([old wiki page](https://gemcraft.fandom.com/wiki/Traps?oldid=7723)).
- Grim Dawn's top builds lean on items that change a skill ([guide](https://www.gameskinny.com/tips/grim-dawn-best-builds-of-2019/)).
- Bloons TD 6 strengthens less-favoured crosspaths on purpose ([43.0 notes](https://www.bloonswiki.com/Update_history:Bloons_TD_6/Version_43.0)).
- In Path of Exile 1 poison stacks ([wiki](https://pathofexile.fandom.com/wiki/Ailment)) and ignite does not ([forum](https://steamcommunity.com/app/238960/discussions/0/1620599015875471466)).

Nothing trustworthy turned up for Magicraft, Backpack Hero or the reasons behind Path of Exile 2's Spirit.

The decided plan will be linked here.
