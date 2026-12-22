# Elements: seven verbs, seven layers (as built)

**The problem.** Fire, frost, venom and gold were all "damage plus a tint". You picked one by reading a resistance
table, never by looking at the map.

**The rule.** Each element owns one **verb**, and each verb acts on a **different layer of the game**. So the
question is never "which colour does this monster dislike?" but "what do I want to happen, and where on this road?"

| Element | Verb | Layer it acts on | Build it | Never build it for |
|---|---|---|---|---|
| Fire | **Ignite** | the horde's nerve | at a choke, upwind of grass | flyers, undead, snow maps |
| Frost | **Entomb** | the shape of the road | at a bend or beside the chasm | killing anything by itself |
| Lightning | **Conduct** | your own towers' tempo | between the road and your slow guns | thin, spread-out lanes |
| Venom | **Infect** | the size of the crowd | far up the road, near the rift | undead, lone bosses |
| Gravity | **Throw** | where bodies are | at bridges and chasm edges, under flyers | heavies |
| Arcane | **Rewind** | time | close to the gate | clearing crowds |
| Gold | **Tempt** | what the horde wants | beside the road, next to a killing tower | a lane that already leaks |

## What each element does

Numbers live in `VERB` (`src/sim/surface.ts`), and the forge and Codex read them from there.

### Fire: Ignite
- A hit sets the ground alight, and a blast lights its whole circle. Fire creeps up to 6 cells over **fuel**: Barrows
  grass burns well, Inferno scrub fairly, Frost snow hardly, the trodden road a little. Bridge decks have none.
- **Balk.** Foes that are not burning stop at a fire line. A lone foe holds for about 3.5 s; every body in its cell
  shortens that (4 s / (1 + 0.15 x bodies)), so a crowd pushes through.
- **Panic.** When fresh ground lights under a foe it runs back up the road and to one side for 0.8 s.
- **Feed.** Each foe that dies in the flames makes that cell 35% hotter (up to 10 bodies), keeps it burning and
  leaves fuel for the next fire. A dense horde is what turns a fire into a wildfire.
- **Hard weakness:** flyers never touch it; undead and heavies (mass 6+) feel no fear; bridges are bare.

### Frost: Entomb
- On **ice** foes steer at a fifth of normal, so they overshoot bends and slide off ledges. Knockback carries three
  times as far. Burrowers are forced up.
- Five chills make a **statue** for 3 s: one per cell, and per road 12 or a tenth of the crowd, whichever is more.
  Beyond that foes just freeze for 1.8 s. A statue blocks its cell and the horde squeezes round it.
- The ice **stores** every blow and lets it land at thaw. **Force** (knockback, gravity, a throw) shatters the statue:
  the foe dies, and the stored damage plus 30% of its max HP bursts over 3 m, breaking other statues in turn. Towers
  stop shooting a statue once the ice holds its death.
- **Hard weakness:** it cannot finish the job without force; heavies freeze for only 0.8 s; flyers never touch the ice.

### Lightning: Conduct
- Chains hop 5 m and gain a jump for every 2 bodies in the cell they land in, up to +6. Lightning ignores armour.
- **Jolt.** A chain passing within 7 m of one of your towers makes it work twice as fast for 0.8 s (once a second).
- **Hard weakness:** thin lanes and buried foes.

### Venom: Infect
- An infected foe sheds 65% of its dose into its cell, and clean foes there catch it. A corpse leaves a patch for 6 s.
- The infection lasts until the host dies and grows 20% a second, up to 6 times the dose received (and at most 20 +
  15% of max HP a second), so the place to infect is the far end of the road.
- **Hard weakness:** the undead take 80% less; heavies and bosses shake it off in 5 s and never carry it.

### Gravity: Throw
- Hits shove foes back up the road (once per 0.5 s), or over the edge beside a drop, for double gold.
- **Crush.** A thrown body deals 25% of **its own** max HP to up to 5 foes it lands on, three
  times that to anything too heavy to move: brutes are ammunition.
- **Ground.** Flyers are dragged down to walk for 3 s; over the chasm they fall.
- **Hard weakness:** ogres, juggernauts and warlords do not move.

### Arcane: Rewind
- Ignores resistances and armour, and strips wards at triple rate.
- The 5th hit sends a foe back to where it stood 4 s ago, wounds and all, once per foe (a boss slips back 1 s).
- **Hard weakness:** one foe at a time.

### Gold: Tempt
- The first gold hit shakes a fifth of a foe's own bounty loose, and a gold kill drops the Midas bonus. Coins land 4 m
  towards the tower that made them, so the lure works before the tower can kill anything. Living, light foes within 9 m leave the
  road for them, once each, and stoop 2 s to loot, taking 30% more damage. What is left after 5 s goes to your vault.
- A looter carries its share. Kill it and half spills again; if it reaches the gate it takes as much again from you.
- **Hoard.** Damage grows 1% for every 25 gold you keep. The bounty multiplier stops at x3.
- **Role:** support. It pays for the rest of the defence. In tower-for-tower tests, swapping half of a six-tower group
  for gold stopped more in only 2 of 54 lanes, so it earns its place through income.
- **Hard weakness:** it is the worst element at stopping anything, and its lure does nothing at the gate; the undead and heavies ignore coins.

## Reactions: five, and each makes a new state

None is a damage multiplier. Each is announced in the world where it happens.

| Reaction | Made by | New state |
|---|---|---|
| **Steam** | fire on ice, or frost on fire | Fog for 4 s. Foes inside are Wet and grope at 60% speed, but towers more than 8 m away cannot see them |
| **Flashfire** | fire on plague | Plague is perfect fuel: the flame races along every infected cell and burns as hot as the venom was |
| **Shatter** | force on a statue | The statue dies, the ice lets go of everything it held, and the gap in the wall opens |
| **Live Wire** | lightning on wet or chilled foes | Hops lose no damage and reach 10 m |
| **Grounding** | gravity on a flyer | A flyer that walks and obeys the ground |

Gauss (lightning on an airborne foe slams it down) stays. The old Steam (+30% damage) and the random venom burst go.

## Adaptation: visible counter-units

When one element deals over 40% of a wave's damage, or its verb touches over 40% of the foes, part of the next wave
arrives **equipped** against it: a sixth of one road in act 1, 30-40% in act 2, up to half in act 3, always the road where that element worked
best. One road carries gear against one element, and in act 1 only one kind appears at a time. The preview names them,
and towers can target Carriers first. An equipped foe takes 80% less damage from the element and ignores its verb.
Nothing in the game stops more than 80% of a hit: skin, gear, armour, shield-wall and phasing share one ceiling
(`MAX_RESIST`, `tests/resist-cap.test.ts`). The wave panel names the gear in plain words and an element that works.

| Against | Carrier | What it does |
|---|---|---|
| Fire | Wet-hide | no fear; puts out the fire it walks on |
| Frost | Grit-boots | cannot be entombed; its grit melts your ice |
| Lightning | Insulated | ends the chain |
| Venom | Plague doctor | cures the sickest foe within 4 m every 3 s |
| Gravity | Chained | cannot be shoved, but thrown off a ledge it drags everyone within 3 m along |
| Arcane | Anchored | time closes Arcane wounds on it, and 60% of those on foes within 4 m; none of them can be rewound. Arcane ignores resistance, so without this it was the one element that won alone. It no longer ignores armour: that belongs to lightning and to the weapons made for big enemies |
| Gold | Tithe-taker | pockets a whole pile without breaking step |

## Shared rules

- One 2 m grid (100 × 100) holds the ground: surface, fuel, plague, fog, and a per-tick count of bodies and statues.
  A foe only ever looks at its own cell and the one in front, so cost is flat per foe.
- Fuel is baked from the biome. Chasm cells hold nothing; bridge decks hold surfaces but no fuel.
- **One delay limit.** Everything that costs a foe time calls `World.delay(i, seconds)`. After 8 s of delay within 20 s
  the foe is Furious for 4 s and nothing can hold it. Black holes are exempt: a deliberate combo may go absurd.
- Verb kills (a fall, a shatter, fire on an infected foe) pay an extra bounty whatever the element.
- Verbs own a foe's motion while they act, so the 6 s "stuck" watchdog is held off during balk, panic and looting.
- The ground resets at the start of every wave, so a loaded save plays out identically.

## Where this comes from, and where it does not

- Taken: hard weaknesses per colour (Magic's colour pie); reacting ground (Divinity: Original Sin 2); position as
  the resource (Into the Breach); a property that demands a capability (Bloons TD 6).
- Ours: the verbs that act on the horde's **behaviour**, which is balking, pressing through, panicking, turning back
  for coins. They need a crowd of thousands with a will of its own, which is what this game has.

## What draws it

`src/render/elements/`, one `ElementFx` owned by main.ts. Each verb has its own shapes: fire tongues and coals, cut ice,
zigzag hoops, blobs and spores, dark crescents and chevrons, dials and beads, round gold.

- `ground.ts` packs the grid into two textures that the terrain and bridge shaders read. Add a layer with
  `ground.setLayer(layer, cell, 0..1)` and draw it at `LAYER HOOK`; the corpse layer has its slot.
- `units.ts` hangs signs on single foes where HordeRenderer drew them. Nothing is painted on a monster's skin.
- `resist.ts` answers the sim event `resist` (a blow against worn gear): the element's symbol lands on an iron cap over
  the foe's head, cracks and falls off in two. Matte with a dark outline, because hits glow and this did nothing. At most
  6 on screen, one start per 0.13 s, 4.5 m apart, only in view, with a dead knock at most every 0.6 s.
- A new counter-trait needs an entry in `TRAIT_PROPS` (`props.ts`); a new reaction needs one in `callouts.ts` and a row in
  `tools/pack-callouts.py`.
- Look at it with `SHOW=statue|gold|verbs|props|react|resist` on `tools/lightrender/examples/element-units.mts`, and
  `element-ground.mts` for the ground.

## How we test it

- `tests/elements.test.ts`: one test per rule above.
- `tools/balance/elements.mts`: every element against every lane theme at the rift, beside the chasm and at the gate,
  same budget, each lane tuned so an average pick stops about half. It prints the best and worst picks, and with
  COMPARE=1 what each verb adds. The bar: no element is the best pick in more than 40% of cells.
- `World.verbsOff` switches single verbs off for such runs.
- The judge's mono-element runs over full games, before and after.
