# Game UI References: Dark-Fantasy and TD HUDs

The goal is to replace our "Tailwind SaaS" look (pills, rounded cards, flat gradients) with diegetic, forged-object UI. Most traits below come from the shipped games themselves. Public write-ups of these HUDs are thin, so treat the specifics as observations to check against screenshots on gameuidatabase.com and interfaceingame.com. The palette matches `art-bible.md` §4.

## 1. Reference traits

**Diablo II Resurrected / Diablo IV**
- The HUD is anchored to the bottom centre. Two liquid orbs (red life on the left, class resource on the right) sit in heavy carved stone or iron housings. Small sculpted figures (angels or demons) sit beside the orbs and frame the hotbar between them.
- The liquid surface has a meniscus line, inner shadow, specular glint and a slow swirl. The number is hidden or appears on hover.
- Skill sockets are square with bevelled metal rims. Hotkey glyphs are engraved in a corner. Cooldown is a dark radial sweep over the icon, never a progress bar.
- Tooltips are built as: a header band tinted by rarity, the item name in a serif display face, the item type in small italics, a thin ornamental divider, stat lines, and flavour text in desaturated italics. The frame is a dark translucent slab with a 1px light inner line and ornate corner caps.
- What they avoid: rounded corners, saturated UI colour (colour is reserved for rarity and resources), and sans-serif in headers.

**Path of Exile 2 / Last Epoch / Grim Dawn**
- PoE has bronze and brass filigree with asymmetric orbs and a flask belt of vertical vials. The resource readout is a short serif number above each orb.
- Last Epoch uses cleaner gunmetal plates with gold hairlines and diamond corner rivets. Grim Dawn uses weathered iron with stitched-leather backing.
- Tooltips use a header ornament: the name is set between two horizontal flourishes that taper to points.
- Boss bars are a wide, thin bar at the top centre in a long iron rail with end-cap ornaments. The boss name sits above it in spaced caps.

**Darkest Dungeon**
- Panels are parchment and blackened wood, with ragged ink-wash edges and torn-paper silhouettes. Banners and corner pieces look like crude woodcut or crowquill drawings.
- Big events get huge centred serif text with heavy drop shadow and a red or bone tint ("DEATH'S DOOR"), plus a screen-edge vignette.
- Restraint: one display face (gothic), body text in a readable serif, and a palette held to bone, oxblood, soot and brass.

**Kingdom Rush (Alliance/Vengeance)**
- The build menu is radial and contextual. Clicking a slot opens a ring of round icon buttons around it, each with a small gold price plaque below. Locked options are greyed and carry a padlock.
- The upgrade ring has the same shape. Sell is a coin icon at the bottom and the rally flag at the side.
- The top-left strip holds hearts, gold and the wave counter. Each sits on a small wooden or metal plaque with a chunky icon that overlaps the plaque's edge.
- Wave start is a skull button pulsing on the path entrance, showing the incoming enemy types.

**Thronefall / Cataclismo / Against the Storm / They Are Billions**
- Thronefall is minimal: a few large numerals with icons and no frames, so the world carries the mood.
- Cataclismo and Against the Storm use parchment and wood plates with stamped icons. Against the Storm's "Blightrot / Hostility" meter is a segmented gauge with thresholds.
- They Are Billions uses a riveted steampunk bronze frame along the bottom, square sockets and an amber LED-style numeric readout. Wave warnings are a centred red banner plus a minimap arrow.

**Hades**
- The boon-choice modal shows three vertical columns or cards with heavy god-coloured ornate frames. The rarity border glows.
- Number readouts are bold serif with an outline and drop shadow. Text hits the screen with scale-punch.
- The boss bar is top centre, ornate and tinted by the boss's god. The name is in caps with a subtitle.

**GemCraft / Warcraft III**
- WC3 has a full-width bottom console carved in faction materials. The command card is a 4x3 grid of square sockets with hotkey letters. The portrait sits in a recessed window. Resources are top right as icon plus number with no box.
- GemCraft uses gem sockets: faceted, glowing slots on a dark stone slab, with mana as a long horizontal pool.

## 2. Visual language for Cataclysm Foundry

**Materials (forge theme):** blackened iron plate, hammered bronze trim, riveted straps, ember-lit glass (the orbs), soot-stained parchment (the modals only). Gold appears only on rare, legendary or price elements.

**Palette**
| Role | Hex |
|---|---|
| Ink (backdrop) | `#0B0A0D` |
| Iron plate | `#1E1B1D` (face), `#2B2B30` (lit), `#0E0C0E` (recess) |
| Bronze trim | `#8A5A2B`, hi `#C9962E`, shadow `#3A2414` |
| Gold highlight / numerals | `#F2D27A` |
| Bone text | `#E8DCC0`, secondary `#A89C84` |
| Parchment | `#D8C7A0`, edge burn `#5A3B24` |
| Ember (Heart, danger) | `#E0661F` → `#FFB36A` |
| Blood (damage, boss) | `#8E1B1B` → `#FF2A2A` |
| Mana | `#5FE1FF` core, `#1B3E6B` deep, `#8A3CFF` tint |

**Frame construction in pure CSS plus inline SVG**
- Plate: `background` is a dark linear base plus 2-3 `radial-gradient` noise blotches. `box-shadow: inset 0 1px 0 #ffffff14, inset 0 -2px 0 #0008, 0 4px 12px #000c`. Use no `border-radius`, or 2px at most.
- Bevelled edge: put a `border-image` with a linear-gradient (bronze-hi → bronze → shadow) on a 3px border, then add an inner 1px hairline through `outline` with a negative `outline-offset`.
- Chamfered or broken silhouettes: `clip-path: polygon(...)` with 6-10px corner cuts. This replaces rounded corners everywhere.
- Corner pieces: one reusable inline SVG `<symbol>` (a riveted bronze bracket, an L shape with a diamond stud), placed at four absolute corners and mirrored with `transform: scale(-1,1)`.
- Rivets: `radial-gradient(circle at 35% 35%, #C9962E, #3A2414 70%)` dots, 5px, along the straps.
- Dividers: an SVG line that tapers to a centre lozenge (the PoE/Diablo flourish).
- Glow: use `filter: drop-shadow()` with ember or mana only, on active or ready states.

**Fonts.** Keep **Cinzel** for display, numerals and headers, with tracking `0.08em`. Keep **Alegreya SC** and Alegreya Sans SC for stat lines. Add **IM Fell English** (italic, not SC) for flavour text and tooltip lore. It is already partly in use and gives the Darkest Dungeon woodcut feel. Use **Pirata One** only for the giant event banners ("THE HORDE COMES"). Skip UnifrakturCook (unreadable at speed) and Cormorant (too delicate on dark plate). Numbers get `text-shadow: 0 1px 0 #000, 0 0 6px #000a` and `-webkit-text-stroke: 0.5px #0008`.

**Do / Don't**
- Do: build each widget as a physical object (housing, socket, plaque, rail), keep colour for meaning, use serif numerals with shadow, let icons overlap frame edges, and use radial cooldown sweeps.
- Don't: use pills, rounded cards, flat two-stop gradients, coloured button fills, sans-serif headers, emoji icons, drop-shadow "elevation" cards, or a boxed label above every number.

### Per-widget specs
- **Top resource strip:** a top-left iron rail 36px tall, chamfered right end. Gold is an SVG coin icon (24px) overlapping the rail's left edge plus a Cinzel 20px `#F2D27A` numeral, with no label. Wave is "WAVE 12 / 30" in Cinzel caps on the same rail, separated by a bronze lozenge divider. Gold gains flash `+25` above it and float away.
- **Heart (lives) orb:** bottom left, 120px. A circular bronze housing (SVG ring with 8 rivets and a forge-gear tooth pattern). The interior is ember liquid, made from a `clip-path` circle with the fill height set by a CSS var, a darker `#5A1A08` bottom, a meniscus highlight line, and an `animation` wobble. A glass specular arc is an SVG path at 20% white. When Heart is below 30%: crack overlay SVG, a red edge vignette, and a heartbeat scale pulse. The value appears on the housing's lower plaque.
- **Mana orb:** bottom right and mirrored. Mana liquid, with a cyan-to-violet swirl via `conic-gradient` rotating. Pips for spell thresholds are notches engraved on the housing rim, and they light when reachable.
- **Ability hotbar:** bottom centre between the orbs on a single long iron console with bronze end caps. Spell sockets are 56px squares with chamfered corners, a recessed `#0E0C0E` well and a bronze bevel. The hotkey is engraved in the bottom-left in Alegreya SC 11px. Cooldown is a `conic-gradient` dark sweep plus a Cinzel countdown. On ready, a bronze rim flash and a one-time ember sparkle. A golem hero portrait in a round recessed socket sits at the left end of the console.
- **Blueprint / build rack:** a vertical rack docked to the right edge. Each blueprint is an iron-framed square socket with the part icon, and its price sits on a small gold-stamped plaque hanging below. Unaffordable means desaturated with a red price. Selected means an ember inner glow and a bracket corner piece. Use a Kingdom-Rush-style **radial ring around the clicked build site** for quick placement, with the rack as the full catalogue.
- **Tower inspection panel:** a parchment sheet pinned to an iron backing that slides from the right. The tower name is Cinzel on a bronze title plate. The parts list is small sockets in a row. Stats are two-column Alegreya SC with ornamental dividers. Upgrade and Sell are angular stamped-iron buttons (chamfered, embossed text, no fill colour). Sell shows a coin and the value.
- **Wave banner and boss bar:** the wave start is a centred unfurled cloth or iron banner with "WAVE 13" in Pirata One 64px over a subtitle line ("Ogres and shamans"). It scales from 1.2 to 1 with a shake and fades in 2.5s. The boss bar is top centre, 60% width, 14px tall, set in an iron rail with horned end caps. Fill is blood red with a trailing lighter "recent damage" segment. The name is Cinzel caps above it and the epithet in IM Fell italic.
- **Toasts / announcements:** no stacked cards. Centre-screen text that rises and fades, with outline and shadow, and only a faint horizontal smoke band (`radial-gradient` ellipse `#000a`) behind it. Use the left edge for log-style lines, each with a small bronze bullet.
- **Tooltips:** a Diablo-style slab, `#0B0A0Dee`, with a 1px bronze border plus an inner hairline and SVG corner caps. Structure: name (tinted by rarity) / type (italic, secondary) / divider / stats (numbers in gold) / divider / flavour (IM Fell italic `#A89C84`). Max width 300px.
- **Modal screens:** use a full dark vignette backdrop rather than a white or blurred overlay. Draft choices are three tall parchment-on-iron "blueprint" cards with chamfered tops, a rarity-coloured enamel gem at the top and an icon in a large socket. On hover, lift 6px and add an ember edge glow. Defeat shows the cracked Heart and "THE FOUNDRY FALLS" in Pirata One blood red, with stats on a parchment scroll. The menu is a vertical list of text-only Cinzel entries, and the hovered entry gains flanking bronze flourishes, with no button boxes.

## 3. Anti-patterns to remove
1. Pill chips (`border-radius: 999px`) for resources, tags and buttons. Replace them with plaques or plain icon-plus-number.
2. Rounded-rect cards with soft shadows for lists. Replace them with sockets, rows on a shared plate, or parchment sheets.
3. Flat two-colour gradient buttons (orange→red, purple→blue). Replace them with embossed iron with bevel, where colour signals state only.
4. Tiny tracked all-caps labels in boxes above numbers ("GOLD", "WAVE"). The icon is the label.
5. Uniform 8-12px radii, 1px grey borders and translucent glass blur panels.
6. Sans-serif headings and system fonts anywhere except dense debug text.
7. Progress bars for cooldowns. Use radial sweeps.
8. Toast stacks in a corner. Use spoken-in-world centred text.
9. Bright UI chrome competing with the scene. Chrome stays dark and desaturated, and colour is spent on resources, rarity and danger.
