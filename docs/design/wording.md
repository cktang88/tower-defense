# Wording

One thing has one name, and it is the plainest one. `tests/wording.test.ts` fails when player-facing text uses a word from the right-hand column, or when a card uses a word that is neither in the glossary (`src/ui/glossary.ts`) nor in `tests/plain-words.txt`.

## The words

| Thing | Write | Not |
|---|---|---|
| What the Heart loses | lives: "costs 2 lives", "+15 lives" | integrity |
| What towers, enemies, militia and barricades lose | health | HP, hit points, structure |
| What pays for spells | mana | Cataclysm charge, charge |
| Meteor Storm, Collapse, Tempest, Freeze | the four spells | Cataclysms, abilities, Absolute Zero |
| What marches on you | enemy, enemies; "the horde" for all of them | foe (lore only) |
| Damage over time spent | damage per second | DPS, dmg/sec |
| Lucky strong hit | critical hit | crit |
| How often it fires | fire rate | speed, rate alone |
| Any part you win and fit into a tower | rune. Its kinds, only where they stand side by side: Weapon, Element, Shot rune, Trigger, Bonus effect | modifier; "rune" in a tower's name (Gatling, Mine Layer); Delivery, bonus cast, bonus spell |
| Where a rune goes | slot. The slots on a tower: Element, Runes, Bonus, Keystones | socket, Stones |
| Keystones | "goes into one tower", "rules the whole run" | Socket, Law, Core |
| Elements | fire, frost, lightning, poison, gravity, arcane, gold | venom, blight, plague |
| Ice block | frozen, statue; it can shatter | entombed |
| Shots breaking up | split, copies | fracture, fragments, shatter |
| Pushing | knock back; gravity throws | hurl, fling, shove |
| Damage in a circle | blast | splash |
| What stays on the road | burning, icy or poisoned ground | field |
| Light through a Prism | a Prism bends shots | refract, lens, attuned |
| Choice after a wave | reward cards | draft, spoils |
| Choice after an act | oath. "Road" is only what enemies walk on, or part of an oath's name (Road of Embers) | road, path |
| The Heart's rescue at 35% | Last Stand. A Warlord below a third raises a Bone Shield | last stand for enemies |
| What a hit loses | stopped by its armour, its resistance, its gear, its ward | shrugged off, soaked |
| Runes not in a tower | your runes | satchel |
| What enemies wear against an element | gear | counter-trait, equipped |
| One tower taking in another | Absorb | Graft |
| Strong single enemies | champions, with traits; "elites" for champions, juggernauts and bosses | affixes |
| Your wall | barricade | palisade |
| The drop beside a road | chasm | abyss, ledge |
| How hard a run is, 0 to 16 | Danger; one step of it is a hardship | Heat ("heat" is a tower overheating), Pact, Ascension, difficulty |

An element rune is called by its element everywhere: Fire, not Ember Core. Tower names too: Fire Gatling. The old names are flavour, kept as `lore` in `src/sim/components.ts` and shown only in the Codex.

## How to write an effect

- Start with what happens: "Towers fire 20% faster". Then the limit, then the price.
- Numbers: "+20% damage", "×2 damage", "−10%" with a real minus sign, "4s", "14m". The number comes first, then the thing.
- Short sentences. No abbreviations, and no jokes in rules. Atmosphere belongs in lore lines, which this guide does not touch.
- Say what a thing does, never which runes suit it: a specialisation card does not name runes. Finding that out is the game.
- Explain by linking: `gloss(esc(text))` underlines the known words, and each opens its explanation.

## A new word

No two things share a name: a rune, weapon, evolution, specialisation, spell, power, Keystone, relic, enemy or title needs a name nothing else has (the test checks). A title may carry the name of the goal it is won with.

Prefer a word that is already here. If the game really needs a new one, add it to `src/ui/glossary.ts` with one or two sentences and, where it helps, the player's own number.

Ids in code and in saves keep their old names (`integrity`, `heat`, `delivery`, `modifier`, `palisade`, `law`): changing them would break saved games.
