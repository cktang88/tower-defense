# Elements: seven verbs, seven layers (design v2)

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
- A hit sets the ground alight. Fire creeps to neighbouring cells that hold **fuel**: Barrows grass burns well,
  Inferno scrub burns fairly, Frost snow hardly burns, and nothing over the chasm burns. A burnt cell is spent until
  the next wave, so a front crosses a field once.
- **Balk.** Foes that are not burning stop dead at a fire line. Their nerve lasts 2.5 s. A press of 8 or more
  bodies in one cell shoves the front rank through early, so a big enough horde breaks the line.
- **Panic.** When ground catches light under a foe, it bolts 3 m back the way it came and off to one side. It never
  speeds towards your gate.
- **Hard weakness:** flyers never touch it, and undead and heavies (mass 6+) feel no fear.

### Frost: Entomb
- A hit glazes the ground. On **ice** foes keep their momentum: they steer at a fifth of normal, overshoot bends and
  slide off ledges. Knockback carries three times as far. Burrowers cannot dig through ice and are forced up.
- Five chills turn a foe into a **statue** for 3 s: one statue per cell, 12 per road. It blocks its cell and the
  horde squeezes round it.
- A statue takes **no damage while it stands**. Hits are stored in the ice at +50% and land when it thaws. **Force**
  (knockback, gravity, a fall) shatters it: the foe dies and 30% of its max HP flies out as shards within 3 m.
- **Hard weakness:** it shapes the fight but cannot finish it. It needs a tower with force behind it. Heavies rime
  over for 0.8 s and never become statues, and flyers never touch the ice.

### Lightning: Conduct
- Chains hop 5 m, so a thin lane starves them. Every hop into a cell holding 4 or more foes adds a jump, up to +6.
- Lightning ignores armour. Wet, chilled and armoured foes are a **Live Wire**: the hop loses no damage and reaches
  10 m.
- **Jolt.** When a chain hops within 7 m of one of your towers, it arcs into the tower and reloads it on the spot
  (once a second per tower). A Gatling gains little; a Sky Anchor or a Siege Orb gains a lot.
- **Hard weakness:** sparse waves and buried foes.

### Venom: Infect
- An infected foe sheds plague into the cell it stands in, and clean foes there catch half of it. Dead hosts leave a
  patch for 6 s.
- **Incubate.** Venom grows 10% a second inside a living host, so the place to infect is the far end of the road.
- **Pandemic.** Venom deals +1% for every 10 foes infected right now, up to double.
- Each foe holds at most 20 + 15% of its max HP per second of venom.
- **Hard weakness:** the undead neither sicken nor carry it, and one boss is a crowd of one.

### Gravity: Throw
- Hits shove foes back up the road (once per 0.5 s per foe). Beside a drop they go over the edge, for double gold.
- Blasts drag bodies into one spot, which is what lightning, venom and Siege Orbs want.
- **Ground.** Flyers hit by gravity are dragged down to walk for 3 s, so fire, ice, plague, mines and militia can
  reach them.
- Any gravity hit shatters a statue.
- **Hard weakness:** ogres, juggernauts and warlords do not move.

### Arcane: Rewind
- Arcane ignores resistances and armour and strips wards at triple rate.
- Every 5th hit on a foe returns it to where it stood 2 s ago, **with the health it had then** (once per 6 s; a
  boss goes back a quarter as far). In the middle of your killing ground that undoes your own work. At the gate it
  buys 2 s and a second trip through everything you built.
- **Hard weakness:** one foe at a time, and it heals what it saves.

### Gold: Tempt
- A Midas kill throws its bounty on the ground as a **coin pile**, 4 m towards the tower that made it. Living, light
  foes within 6 m leave the road, turn back if they must, and stop 1.2 s to loot. You choose where the crowd gathers
  by choosing where the tower stands.
- What is left after 5 s goes to your vault. A looter **carries** its share: kill it and the coins spill again, let
  it reach the gate and that much more is taken from your vault.
- **Hoard.** Damage grows 1% for every 25 gold you keep.
- **Hard weakness:** the undead and heavies are not greedy, and a leaking lane is robbed.

## Reactions: five, and each makes a new state

None is a damage multiplier. Each is announced in the world where it happens.

| Reaction | Made by | New state |
|---|---|---|
| **Steam** | fire on ice, or frost on fire | Fog for 4 s. Foes inside are Wet and grope at 60% speed, but towers more than 8 m away cannot see them |
| **Flashfire** | fire on plague | Plague is perfect fuel: the flame races along every infected cell and burns as hot as the venom was |
| **Shatter** | force on a statue | The statue dies in a burst of shards, and the gap in the wall opens |
| **Live Wire** | lightning on wet, chilled or armoured foes | Free, long hops |
| **Grounding** | gravity on a flyer | A flyer that walks and obeys the ground |

Gauss (lightning on an airborne foe slams it down) stays. The old Steam (+30% damage) and the random venom burst go.

## Adaptation: visible counter-units

The horde used to gain an invisible resistance to your favourite element, which only told you to rotate colours.
Now, when one element deals over 40% of a wave's damage, part of the next wave arrives **equipped** against it
(10% more each time, at most half; it fades by 5% a wave). The preview names them and they wear a sigil. An equipped
foe resists the damage and ignores the verb. Everyone else is unprotected, so the answer is a second tower that
kills the carriers rather than a new colour every wave.

| Against | Carrier | What it does |
|---|---|---|
| Fire | Wet-hide | no fear; puts out the fire it walks on |
| Frost | Spiked boots | grips ice, cannot be entombed |
| Lightning | Insulated | ends the chain |
| Venom | Plague doctor | cures foes within 4 m every 3 s |
| Gravity | Chained | cannot be thrown or grounded |
| Arcane | Anchored | cannot be rewound |
| Gold | Honest | ignores coins |

## Shared rules

- One 2 m grid (100 × 100) holds the ground: surface, fuel, plague, fog, and a per-tick count of bodies and statues.
  A foe only ever looks at its own cell and the one in front, so cost is flat per foe.
- Fuel is baked from the biome. Chasm cells hold nothing; bridge decks hold surfaces but no fuel.
- Verbs own a foe's motion while they act, so the 6 s "stuck" watchdog is held off during balk, panic and looting.
- The ground resets at the start of every wave, so a loaded save plays out identically.

## Where this comes from, and where it does not

- Taken: hard weaknesses per colour (Magic's colour pie); reacting ground (Divinity: Original Sin 2); position as
  the resource (Into the Breach); a property that demands a capability (Bloons TD 6).
- Ours: the verbs that act on the horde's **behaviour**, which is balking, pressing through, panicking, turning back
  for coins. They need a crowd of thousands with a will of its own, which is what this game has.

## How we test it

- `tests/elements.test.ts`: one test per rule above.
- `tools/balance/elements.mts`: every element against every lane theme, at the rift, at a chasm edge and at the gate,
  with the same budget. The bar is that no element is the best pick in more than 40% of cells, and every element is
  best somewhere and among the worst somewhere else.
- The judge's mono-element runs over full games, before and after.
