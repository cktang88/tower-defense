# Cataclysm Foundry

A 3D roguelike horde tower defense for the browser. You build absurd magical towers out of
modular rune parts, then hold the Foundry Heart against armies that grow from a few dozen to
tens of thousands. Discovering broken combos is the point, and nothing is nerfed.

![Gameplay](docs/screenshots/fx-game-lighthouse.png)

## Run it

```bash
npm install --legacy-peer-deps
npm run dev          # http://localhost:5173
npm run build        # static build in dist/
npm test             # headless simulation tests
npm run typecheck
```

It uses WebGPU where available and falls back to WebGL2. Useful URL flags:

| Flag | Effect |
|---|---|
| `?fast=1` | Lower quality, no bloom or shadows |
| `?seed=N` | Fixed seed (the seed also picks the road layout) |
| `?wave=N` | Start at wave N |
| `?demo=showcase` / `blackhole` / `gatling` / `cluster` / `frost` / `lighthouse` / `circuit` | Pre-built showcase towers |
| `?speed=3` | Start at 3× speed |
| `?skipMenu=1` | Skip the main menu |

## How to play

- **Blueprints** (keys 1–6) are tower recipes. Click open ground to build. High ground adds +3% range per metre.
- **Arcane Forge** (F) builds a tower from four kinds of part:
  - **Delivery**: gatling rune, siege orb, beam, tesla arc, pulse nova, mines, familiars, meteor, prism lens.
  - **Element**: fire, frost, lightning, gravity, venom, arcane, gold.
  - **Modifiers** (up to 18): split, chain, orbit, return, vortex, shatter, duplicate…
  - **Trigger**: an event plus a bonus cast, for example "on kill → singularity".

  **Order matters**: modifiers placed after a Split form the fragments' *payload* (+25% strength, fragments only), so [Explosive, Split, Homing] and [Split, Explosive, Homing] are different weapons. Mixing elements causes reactions: Steam, Gauss, Combustion, Midas Rot.
- **Refraction Circuits** let one tower's shots pass through others: see [below](#refraction-circuits).
- **Evolutions** are 18 secret combos, such as Stormgun, Cluster Sun, Event Horizon and Lighthouse of Ruin. Each gives +25% damage and a codex entry.
- **Living towers**:
  - Towers gain XP and level up from kills.
  - At levels 3, 6 and 9 a tower picks a **specialisation**: Sharpshooter or Barrage, Ruin or Tempest, Apotheosis or Cataclysm Engine.
  - **Overclock** (O) doubles fire rate until the tower overheats.
  - **Graft** fuses two towers into a dual-element hybrid.
  - **Mutate** adds a random modifier.
- **Foundry Golem** (G, then click): a hero that slams and knocks foes flying, levels up, and reforms if it falls. R = Earthshatter, H = Hold the Line.
- **Palisades** (B, then click a road): spiked timber walls that hold the horde in your kill zones. They mend between waves.
- **Militia posts** (M, then click a road): three spearmen hold a rally point, fight, and return after falling (Kingdom Rush barracks).
- **Last Stand**: once per run, when the Heart first falls to 35% it erupts, blasting the foes at the gate and frenzying every tower (+60% fire rate) for 15 s, a comeback swing instead of a death spiral.
- **Smelters** (K, then click open ground): economy buildings that pour gold after every wave (Thronefall houses, BTD farms).
- **Siege**: ogres, juggernauts and warlords stop to smash towers built hard against the road. A wrecked tower falls silent until the golems rebuild it after the wave.
- **Resonance Crystal**: an amplifier modifier that buffs every tower within 14 m (GemCraft amplifiers).
- **Branching roads**: after each act you choose one of three roads (Embers, Ossuary, Forgefire, Hollow, Blood), an oath that bends the whole next act.
- **Enemy harvesting**: elite champions drop affix **Cores** (Molten, Hasted, Splitter…). Socket two into any tower.
- **Physics and destruction**:
  - Gravity lifts and flings the horde; knockback throws enemies off cliffs.
  - Anything that falls into the abyss is worth double gold.
  - Big blasts crack the stone bridges. A collapsed span drops everything on it, and the horde piles up at the edge until it is rebuilt.
- **The horde adapts**: an element dealing more than 40% of your damage earns them resistance to it. Elites roll Diablo-style affixes.
- **Bosses** have three phases: War Cry at 66% health silences nearby towers, and Last Stand at 33% raises a bone shield and summons wraiths.
- **Between waves**:
  - Draft runes, relics, gold, integrity, or a Crossroads bargain: Blood Altar, Elite Bounty, Forge Tithe or Pact of the Horde.
  - **Greed** adds more foes for more gold.
  - **Call early** for bonus gold.
  - Kills charge four **Cataclysms**: Z Meteor Storm, X Collapse, C Tempest, V Absolute Zero.
- **Meta progression**:
  - Essence unlocks new *components* in the Foundry, never stat boosts.
  - Winning unlocks **Ascension 1–10**.
  - A **Daily Rite** seed is shared by everyone each day.
- **Structure**: three acts of 7 waves each (Barrows, Frostbitten Wastes, Infernal Rift), followed by endless mode. There are four road layouts: Three Roads, Serpent, Funnel and Crossing.

Controls: LMB to place or select, LMB-drag or WASD to pan, RMB-drag to orbit and tilt, Q/E to rotate, the wheel to zoom toward the cursor, Space to pause, Esc for the menu.

## Refraction Circuits

![A fire Gatling routed through a frost Prism and a venom Prism](docs/screenshots/novel-circuit.png)

The **Prism Lens** never fires. Guns routed into it shoot at its crystal, and every shot leaves changed:

- It takes the Prism's **element** and keeps its old one as a second, so a fire gun through a frost Prism makes Steam.
- It gains the Prism's **modifiers**. Fracture splits each shot into three, Detonator makes it explode, Seeker makes it home.
- It deals **20% more damage**, or 50% more if it already had the Prism's element.
- It is aimed by the Prism, from the Prism, so a gun can hit foes it could never reach.

**To route a gun**, drag from it to a Prism on the battlefield, or select it and press **Route** (L), then click the Prism.
A refused route says why. A gun built near a Prism routes into it by itself, and the build preview shows which lines
you will get. Prisms can feed other Prisms, up to four in a row. A circuit with nothing to shoot at falls back to
direct fire, so a routed gun is never idle.

Vary the Prisms in a chain. Each one hits harder for every different modifier the shot already carries, and for bringing a
new element, so put the Prism with the most modifiers first.

Gatlings, Siege Orbs, Tesla Coils and Focus Lenses can be routed. Each keeps its own trigger, crits and kill credit.
Bending 2,000 shots in one run unlocks **The Lenswright** and the **Law of Refraction**.

![A shot bending at the crystal](docs/screenshots/novel-prism.png)

## Code map

| Path | Contents |
|---|---|
| `src/sim/` | Deterministic simulation, independent of rendering: SoA horde for up to 20k enemies, spatial hash, projectiles, fields, recipes, waves, specs, cores, bridges |
| `src/game/` | Run controller, relics, evolutions, drafts, meta, Ascension, saves |
| `src/render/` | three.js WebGPU / TSL renderers: `horde/` (instanced, bone-animated), `structures/`, `fx/`, `environment/` |
| `src/ui/` | HTML/CSS interface |
| `src/audio.ts` | Procedural adaptive score and sound effects |
| `tools/` | Per-module preview pages and `balance/bot.mts`, a headless bot that plays full runs |
| `docs/` | Brief, research notes, art bible, credits, screenshots |

## Credits

See [docs/CREDITS.md](docs/CREDITS.md). Fonts are Cinzel, Alegreya Sans SC and IM Fell English SC
(SIL Open Font License, self-hosted via @fontsource). Big spell casts use rollshade (MIT). Tower and fortress
kit meshes are KayKit packs by Kay Lousberg and the Kenney Castle Kit (CC0; list in docs/research/assets.md).
Enemy models are original procedural SDF sculpts made for this project (`tools/monsters/`, CC0), each on its own
adult-proportioned rig.
Monster animation is retargeted from the CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu, free for
use; BVH conversion by B. Hahne), KayKit Character Pack: Skeletons (CC0) and the Quaternius Universal Animation
Library 1 and 2 (CC0); only baked clips are shipped (src/render/horde/anim/README.md).
UI icons are from [game-icons.net](https://game-icons.net) (CC BY 3.0) by Lorc, Delapouite, Skoll, Guard13007,
Willdabeast, Sbed, Carl Olsen and Caro Asercion, plus Zeromancer (CC0), recoloured and embossed by
`tools/ui/bake.py`. The UI skin bitmaps are baked by the same script from ambientCG scans (CC0). Display fonts
Pirata One and IM Fell English italic are SIL OFL (licence files in public/assets/ui/fonts).
