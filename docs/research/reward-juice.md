# Reward juice: how loot-heavy games present a choice

A one-page technique list for the reward and choice screens: Keystone offer, wave draft, relic, road, spec, evolution and recap.
Each line names the source game and the concrete technique, then how Cataclysm Foundry uses it.

## Rarity at a glance
- **One colour language everywhere** (Diablo, Hades, Hearthstone, PoE). Use grey or bronze, blue, purple, then orange-gold. Hades also adds a red tier.
  The colour sits on the frame, the gem, the glow, the particles, the rarity word and the sound, so the tier is never carried by text alone.
  *Ours:* r0 Common is dark bronze, r1 Rare is steel with blue enamel, r2 Epic is blackened metal with violet enamel, and r3 Legendary is gilt filigree with an amber gem.
  Each tier gets its own baked 9-slice frame (`card-r*`).
- **Frame complexity scales with tier** (Hearthstone's legendary dragon frame, Marvel Snap's frame upgrades).
  Higher tiers get more ornament, more gems and more metal; a common should look plain on purpose. *Ours:* corner gems and the crest are added per tier in `bake.py`.
- **Illustrated backdrop behind the icon** (Hades boon art, Slay the Spire card art window). *Ours:* a baked painterly glow-and-rays art window per tier, tinted by element or road colour.

## Build-up and reveal
- **Face-down deal with staggered timing**: Hearthstone deals five cards and Marvel Snap deals in an arc. *Ours:* cards slide up from the bottom about 90 ms apart, face down.
- **Rarity leaks before the flip**: in Hearthstone, a hovered face-down card glows in its rarity colour, and legendary glows orange-gold with a choir.
  Gacha games add a colour shift during the build-up. *Ours:* the card back pulses in the tier colour. Legendary builds longest (about 0.9 s), adds god rays, and gives a small screen shake when shake is enabled.
- **Flip plus burst scaled by rarity** (Hearthstone: the higher the rarity, the bigger the explosion). *Ours:* a 3D rotateY flip, then a canvas particle burst in the tier colour. Particle count is 0, 18, 36 or 80 by tier.
- **Sound sting per tier** (Diablo's legendary chime and Hearthstone's rarity VO). *Ours:* a synthesized stinger per tier in `audio.ts`.
  Common is a soft click, rare is a two-note chime, epic is a three-note arpeggio with shimmer, and legendary is a bell, choir swell and sub hit.
- **Always skippable** (Hearthstone's "Reveal all", Vampire Survivors chest skip). *Ours:* a click, Space or Enter finishes the reveal at once.
  Number keys pick straight away, and an offer that was already revealed never replays after a re-render.

## Legendary specifically
- **A moving specular sweep across gold foil** (Hearthstone golden cards, Marvel Snap gold foil). *Ours:* a diagonal gradient masked by a baked foil texture with `mix-blend-mode: color-dodge` sweeps every 3.2 s.
- **Light rays and a pulse behind the card** (Hearthstone legendary reveal, the Diablo loot beam). *Ours:* soft additive rays drawn on the shared canvas behind the card, plus a breathing golden glow.
- **A sparkle field**: Diablo's sparkles around the beam, PoE's unique-drop glitter. *Ours:* a low-rate ember and sparkle emitter that rises around legendary cards while they are on screen.

## Hover
- **Tilt toward the cursor** (Balatro, simey's pokemon-cards-css). Pointer position drives `rotateX` and `rotateY` (about ±10°) and the position of the glare and holo layers through CSS variables.
- **Holo layer** (pokemon-cards-css). A rainbow gradient masked by a foil texture, at `color-dodge` or `overlay`, positioned by the pointer. Epic gets purple shimmer and rare gets blue sheen.
- **Lift and focus** (Hades, Slay the Spire). The hovered card scales to 1.05, lifts and gets a stronger glow. The other cards dim to 70% brightness so the eye goes to the one under the cursor.
- **Jiggle on enter** (Balatro). A short wobble keyframe when the pointer enters.

## Selection
- **The pick flies to where it goes** (Slay the Spire cards fly to the deck, Hades boons fly to the boon list). *Ours:* a clone of the card shrinks and flies to the HUD notice chips or the Forge rack.
- **The losers burn away** (Inscryption, Marvel Snap destroy). A baked noise mask animates `mask-position` so the cards dissolve with an ember edge.
- **A confirmation sting**: a low stamp, then a bright tick.
- **The game never waits.** The sim moves on immediately and the flight is a cosmetic overlay.

## Readability on the card (Slay the Spire, Hades, Diablo tooltips)
- Show the type line above, a big icon, the name, then the effect.
- Split the effect into a gain line in green with an up icon and a price line in red with a warning icon.
- Add keyword chips that carry their tooltip (`data-tip`).
- Put the rarity word last, on its own plate, in the tier colour.

## Restraint and performance
- Use one `<canvas>` for every particle and ray, and run its requestAnimationFrame loop only while a reward screen or burst is alive.
- Use CSS transforms only (compositor). Do not animate `filter` on large layers.
- Under `prefers-reduced-motion`, show no deal, flip, tilt or shake: the cards fade in and the stings still play. The settings shake toggle gates camera shake.

Sources: [Hearthstone wiki, card packs](https://hearthstone.wiki.gg/wiki/Card_packs), [PC Gamer on Hearthstone legendaries](https://pcgamer.com/hearthstone-changing-card-packs-so-youll-never-get-duplicate-legendaries),
[pokemon-cards-css shine and glare](https://deepwiki.com/simeydotme/pokemon-cards-css/3.3-shine-and-glare-effects), [CSS-Tricks holographic card](https://css-tricks.com/holographic-trading-card-effect/),
[Balatro card tilt shader](https://godotshaders.com/shader/balatro-card-tilt/), [80.lv on Balatro's movements](https://80.lv/articles/balatro-s-card-movements-shaders-recreated-in-unity),
[Hades boon rarity](https://www.dbltap.com/posts/hades-boon-rarity-guide-to-standard-and-special-boons-01ek30qqebzt), [Diablo IV loot drops](https://www.gamerguides.com/diablo-iv/guide/equipment/loot-drops).
