# Cataclysm Foundry — Art Bible (v1)

Dark-fantasy ARPG/TD look, inspired by (not copied from) Diablo IV, Path of Exile 2, Grim Dawn,
Torchlight, Kingdom Rush Vengeance, Thronefall, Warcraft III and Monster-Manual creature archetypes.
All geometry is procedural (Lathe / Extrude / Tube / Capsule / beveled Box, merged, with a per-vertex
`bone` attribute driving vertex-shader animation on instanced enemies). Units: meters. Colors: sRGB hex
(convert to linear before feeding TSL `color()` if the pipeline expects linear).

Labels: **[S]** = stated by a cited source. **[R]** = our recommendation / derived convention.

---

## 1. Pillars (what the references teach)

1. **Darkness is shaped, not dim** [S] — Diablo IV's environment team used two pillars, "old masters"
   (Rembrandt-like controlled detail and palette) and "a return to darkness"; darkness should not mean
   "turn the lights down until things are black". Lots of shadows, physically based lights, volumetric
   scattering of dust/particles, emissive props that highlight interactables.
2. **Gameplay pieces pop, the world recedes** [S] — Tempest Tower (top-down TD): bolder colors and higher
   contrast on small enemies, low-contrast backgrounds checked against a grayscale value chart, an
   artist-controlled rim light independent of the key light, emissive patches on weak points.
3. **Two-tone readability over detail** [S] — Thronefall: high-contrast, two-tone, low-poly, palette swaps
   per level; the minimalist read stays clean during chaotic night waves.
4. **Hero-scale exaggeration** [R] — Warcraft III / Kingdom Rush: oversized hands, weapons, heads and
   shoulders so a 40-px unit reads; towers are chunky with a bright "crown" (the emissive top).
5. **Uniformity is the enemy** [S] — Grim Dawn is criticized for biomes that look the same; each of our
   biomes must change palette, fog, key-light hue, prop set and ground texture.

## 2. Camera

| Param | Value | Notes |
|---|---|---|
| Projection | Perspective, FOV 35° vertical (32-40 range) | Narrow FOV = less distortion, ARPG feel [R] |
| Pitch | 55° below horizon (default), zoom range 48°→62° | Lower pitch when zoomed in shows silhouettes; higher when zoomed out shows lanes [R] |
| Yaw | 45° fixed (diagonal "isometric" read), Q/E snaps 90° | Grim Dawn / D4 classic angle [S: Grim Dawn isometric] |
| Distance | 28 m default, 16-44 m zoom | Goblin (1.0 m) ≈ 36-48 px tall at 1080p default zoom |
| Near/Far | 0.5 / 220 | keeps depth precision for fog |
| Shake | trauma model, max 0.35 m / 2.5°, decay 1.8/s | boss slam, tower nova only |

Rule: at default zoom, the smallest enemy must be ≥ 28 px tall at 1920x1080. Test in the rubric.

## 3. Lighting & post-processing

### 3.1 Global recipe (all biomes)
- **Key**: one DirectionalLight with shadows (cascaded or single 2048 map fit to camera frustum), angle
  ~40° elevation, azimuth from upper-left of screen so shadows fall down-right (readable contact).
- **Fill**: HemisphereLight sky/ground (cool sky, warm-dark ground) at low intensity; no ambient-only flatness.
- **Rim**: Fresnel term in TSL on units only: `rim = pow(1 - dot(N, V), 3.0) * rimColor * rimStrength`
  (strength 0.6 enemies, 0.9 elites, 1.2 bosses). Rim color is per faction, NOT per light [S: Tempest
  Tower MatCap rim technique].
- **Local**: brazier/torch PointLights — hard budget 8 dynamic lights; everything else faked with
  emissive + bloom + additive ground decals (light "pools"). Flicker: `I * (0.85 + 0.15*noise(t*7))`.
- **Tonemapping**: ACESFilmic (or AgX). Exposure 1.0 default. D4 found that lifted blacks ruin the mood
  and their HDR curve pushed orange glow redder [S] — keep a black floor at ≤ #0A0A0C after tonemap.
- **Bloom** (threshold on HDR luminance): threshold 0.85, strength 0.55, radius 0.45. Only emissives
  (> 1.0 intensity) and VFX should bloom; ground and armor must never cross the threshold.
- **Vignette** 0.35 darkness, offset 1.1. **Color grade**: slight S-curve, shadows tinted to biome
  shadow hex, highlights to key hex. **SSAO/GTAO** if budget allows (radius 0.6 m, intensity 1.2);
  otherwise baked blob shadows under every unit (radial gradient decal, opacity 0.55).
- **Fog**: `FogExp2` in world, with height falloff faked in TSL (fog *= exp(-max(y,0)*0.08)) so spires
  poke out of ground mist. Add volumetric-looking light shafts via additive cards (cheap).

### 3.2 Biome table

| Biome | Key light | Key I | Hemi sky / ground | Fog color | Fog density (Exp2) | Exposure | Bloom str/thr | Shadow tint | Accent |
|---|---|---|---|---|---|---|---|---|---|
| Verdant Barrows | #FFD9A0 (late sun) | 2.4 | #8FA6B8 / #2A2417 @0.55 | #3B4A3E | 0.012 | 1.05 | 0.45 / 0.9 | #1C2A24 | torch #FF8A2B, wisp #9CFF6E |
| Frostbitten Wastes | #CFE3FF (pale moon/overcast) | 2.0 | #A9C4E6 / #3A4250 @0.7 | #8FA3B8 | 0.018 | 0.95 | 0.55 / 0.85 | #22304A | rune #6FE8FF, brazier #FF9A3C |
| Infernal Rift | #FF6A2A (from below/lava) | 1.6 + red uplights | #3A1E2A / #5A1A08 @0.5 | #2A0F0C | 0.022 | 1.1 | 0.75 / 0.8 | #140608 | lava #FF4A10→#FFC040, void #B04CFF |

Infernal rule: ground lava cracks are the main light source; put the key light low (25° elevation) and
red; add a second weak cool backlight #4A5CFF at 0.3 to keep silhouettes separable from lava.

### 3.3 Material roughness / metalness (MeshStandardNodeMaterial)

| Material | Base hex | Rough | Metal | Notes |
|---|---|---|---|---|
| Dirty steel / armor | #6E7078 | 0.45 | 0.9 | edge highlight via curvature fake (bevel normals) |
| Blackened iron | #2B2B30 | 0.6 | 0.85 | tower bands, demon horns caps |
| Gold trim | #C9962E | 0.3 | 1.0 | sparing: crowns, upgrade tiers |
| Worn stone (gothic) | #7A7468 | 0.85 | 0 | towers; darker variant #4E4A44 |
| Bone | #D9CBA8 | 0.7 | 0 | skeletons, totems |
| Leather | #5A3B24 | 0.75 | 0 | |
| Cloth (banners) | faction hex | 0.9 | 0 | vertex wave in shader |
| Goblin skin | #6F8F3A | 0.65 | 0 | SSS fake: wrap lighting 0.3 |
| Orc skin | #4E6B38 | 0.6 | 0 | |
| Ogre skin | #9A8466 | 0.7 | 0 | |
| Demon hide | #5A1414 | 0.5 | 0 | emissive cracks |
| Crystal (runic) | #3FD0FF | 0.1 | 0 | emissive 2.5, transmission optional |
| Wood | #4A3424 | 0.8 | 0 | |

Never use roughness < 0.25 on large surfaces (specular sparkle kills readability at distance) [R].

## 4. Palette

Core (UI + world): Ink #0B0A0D · Soot #1A1719 · Ash #3A3436 · Parchment #D8C7A0 · Bone #E8DCC0 ·
Ember #E0661F · Blood #8E1B1B · Gold #C9962E / Gold-hi #F2D27A · Rune-cyan #5FE1FF · Fel-green #7CFF4F ·
Void #8A3CFF.

Faction rim colors: Greenskins (goblin/orc/ogre/shaman) #C8FF6A · Undead #9FE7FF · Demons #FF5A2A ·
Burrowers #E8C26A · Elites (any) #FFD35A double-rim · Boss #FF2A2A pulse.

Damage-number / element colors (must be consistent across VFX, UI icons, damage numbers):
Physical #E8E0D0 · Fire #FF7A1E · Frost #7FD8FF · Lightning #F4F06A (core #FFFFFF) · Poison #8CE03C ·
Arcane #C46BFF · Void/Gravity #6A3CFF (core #12081F) · Gold #FFC93C · Holy #FFF2B0.

## 5. Silhouette rules (all units)

1. Each archetype gets ONE dominant shape language: goblin = triangle (ears, hood, dagger), orc =
   inverted trapezoid (shoulders), skeleton = thin verticals + gaps (ribs, negative space), imp =
   wings/zig-zag, ogre = big circle (belly) + club, burrower = dome with mandibles, shaman = tall staff +
   headdress, demon lord = crown of horns + huge wings/cape.
2. Head-to-body: small units 1:2.5–1:3 (big heads), brutes 1:5 with tiny heads, bosses 1:6.
3. Weapon length ≥ 0.6 × body height; weapons are 1.3× realistic thickness.
4. Squint test: units must be identifiable as solid black silhouettes at 32 px (rubric item).
5. Every unit has one **emissive "tell"** (eyes, rune, staff gem) at intensity 2-4 so it reads in fog.
6. Value contrast: unit average luminance must differ from local ground by ≥ 25% (L* in Lab).
7. Elites: +15% scale, gold rim, floating affix glyph; bosses: ground ring decal + name plate.

## 6. Unit modeling specs (procedural)

Y-up, origin at feet. "Bones" = values of the `bone` vertex attribute (0 root, 1 spine, 2 head, 3 L arm,
4 R arm, 5 L leg, 6 R leg, 7 tail/wings L, 8 wings R/extra, 9 weapon).

### 6.1 Goblin (fast, swarm) — total height 1.0 m
- Legs: 2 capsules r 0.07, len 0.28, bent forward (digitigrade hint), bone 5/6. Feet: beveled box 0.12×0.05×0.16.
- Torso: lathe pear, height 0.34, max r 0.17 at belly, hunch 20° forward. Skin #6F8F3A.
- Head: sphere r 0.16 (oversized), jaw box 0.18×0.06×0.1 with 2 tiny tusk cones #E8DCC0.
- Ears: 2 extruded triangles 0.28 long, swept back 35°, tips slightly down — THE signature.
- Nose: cone 0.07 long. Eyes: 2 spheres r 0.025, emissive #FFD23A ×3.
- Hood/rag: lathe cone half-open #5A3B24. Weapon: rusty dagger (box 0.03×0.02×0.3, #6E7078) bone 9.
- Anim: fast skitter (stride 0.25 m, 4 Hz), head bob ±0.03.

### 6.2 Orc brute — 1.9 m
- Legs: capsules r 0.12 len 0.55, bone 5/6; boots box 0.2×0.12×0.3 #2B2B30.
- Pelvis: box 0.45×0.2×0.3 with loincloth extrude #5A3B24.
- Torso: inverted trapezoid (extrude) top 0.75 wide, waist 0.45, h 0.6. Skin #4E6B38.
- Pauldrons: 2 half-lathe domes r 0.2, iron #2B2B30 with 3 spike cones each (0.12 long).
- Head: small, sphere r 0.14, sitting low (neck hidden, head top at 1.78), underbite jaw box, 2 tusks
  (cones 0.09, upward curve via tube) #E8DCC0. Eyes emissive #FF3A1A ×2.5.
- Arms: long, knuckles at 0.75 m; forearm capsule r 0.1. Weapon: cleaver extrude 0.6×0.3, bone 9.
- Anim: heavy lumber 1.6 Hz, shoulders roll ±6°.

### 6.3 Skeleton warrior — 1.75 m
- Bones: Tube/thin capsules r 0.03-0.04 (#D9CBA8) — keep gaps between ribs (negative space reads).
- Ribcage: 5 half-torus tubes, spine tube; pelvis box w/ bevel.
- Skull: sphere r 0.12 + jaw box, eye sockets inset spheres #0B0A0D with emissive pinpoints #9FE7FF ×4.
- Rusted helm (optional variant): half-lathe #6E7078. Round shield: lathe disk r 0.3, #4A3424 with iron rim.
- Sword: blade extrude 0.75 m, crossguard. Anim: jerky, stepped (quantize time to 12 fps in shader).

### 6.4 Imp / gargoyle flyer — 0.9 m body, 1.6 m wingspan, hovers at 2.2 m
- Body: hunched lathe 0.35 h, #5A1414 (imp) or stone #4E4A44 (gargoyle variant, roughness 0.9).
- Head: sphere r 0.12, 2 swept horns (tube, 0.18), pointed ears.
- Wings: 2 extruded bat-wing shapes (3 finger spars as tubes + membrane), bone 7/8, flap 5 Hz ±50°.
- Tail: tube 0.6 m with arrow-head extrude tip. Eyes #FFB02A ×3. Ground shadow blob at y=0 always
  (essential to read altitude).

### 6.5 Ogre / giant — 3.2 m
- Belly-dominant: lathe sphere-ish torso r 0.75, belly forward. Skin #9A8466, loincloth #5A3B24.
- Legs short & thick: capsule r 0.25 len 0.8. Arms long: capsule r 0.22, hands spheres r 0.22.
- Head tiny (r 0.22), one-eye variant (cyclops) with emissive #FFE08A. Unibrow box.
- Club: lathe tapered log 1.6 m, r 0.08→0.22, with 4 iron studs. Ground crack decal on each step.
- Anim: 0.9 Hz stomp; camera micro-shake 0.05 on step when within 12 m.

### 6.6 Burrower (umber-hulk-like) — 2.4 m (AD&D lists ~8 ft tall, 5 ft wide; beetle-ape) [S]
- Carapace: lathe dome 1.4 wide, segmented with 4 ridge tubes, #3A2E22 rough 0.5, chitin sheen metal 0.2.
- Head: "bushel-basket" broad head, 4 eyes (2 large, 2 small) emissive #E8C26A ×3.
- Mandibles: 2 curved extruded hooks 0.45 m, ivory #E8DCC0, bone 2 (open/close 2 Hz while attacking).
- Arms: ape-like, huge claws (3 cones 0.3 m per hand). Grey-topped head #6B6660 [S: grey head, ivory mandibles].
- Burrow state: only dome + dirt ring (particle chunks #4A3A2A) visible, moving with a dust trail;
  surfacing = 0.6 s eruption with debris and screen shake 0.15.

### 6.7 Shaman (support/healer) — 1.5 m
- Goblin/orc body variant, hunched; long robe (lathe cone #3A2A4A or bone-white #D8C7A0).
- Headdress: skull mask + 5 feathers (extrude fins) or antler tubes — adds 0.4 m height (silhouette).
- Staff: tube 1.8 m, top: bound crystal/gem emissive #7CFF4F ×4 + orbiting 3 small totems.
- Aura ring decal r 3 m, #7CFF4F at 0.25 alpha pulsing 1 Hz while buffing. Healing beams = tube splines.

### 6.8 Demon-lord boss — 7.5 m (+ 9 m wingspan)
- Legs digitigrade (3 capsule segments), hooves box #2B2B30.
- Torso: V-taper extrude, chest 2.4 wide, hide #5A1414, emissive crack lines #FF4A10 ×3 (animated
  scrolling noise in TSL, pulse with attack wind-up).
- Head: elongated skull with crown of 6 horns (tubes curving back, 0.6-1.4 m), jaw drops 25° on roar.
- Wings: 2 tattered membranes (extrude with holes) bone 7/8, slow 0.6 Hz.
- Weapon: flaming greatsword 4 m or whip (tube chain of 24 segments). Floating sigil ring behind head.
- Ground: 6 m radius scorched decal + ember particles; health bar is a framed boss bar top of screen.
- Phases: P2 = horns ignite, emissive ×2, fog shifts redder; P3 = wing tears, void cracks #B04CFF.

### 6.9 Towers / fortress architecture
Common base: octagonal beveled plinth 2.2 m wide × 0.6 m, worn stone #7A7468, darker mortar lines via
normal noise; 2-3 iron bands #2B2B30. Height budget 4-6 m. Each tower has a **crown** (emissive top)
in its element color — this is the "tower ID" at zoom-out [R, Kingdom-Rush-like readability].
- **Arrow/Ballista spire**: gothic shaft (tapering lathe) + pointed slate roof cone #3A3A44, 4 gabled
  dormers, banner (cloth plane 0.5×1.4, faction #8E1B1B, vertex wind).
- **Fire brazier tower**: open bowl (lathe) on 4 buttresses, coal emissive #FF7A1E, flame cards + point light.
- **Frost obelisk**: 4-sided obelisk with floating ice crystal shards (6 octahedra orbiting), #7FD8FF.
- **Lightning rod / tesla spire**: twisted iron tube helix, copper coil #B8733A, idle arcs every 1.5 s.
- **Arcane runic crystal**: floating hexagonal crystal 1.2 m, runes on plinth faces (emissive decal) #C46BFF.
- **Void / gravity well**: broken ring of standing stones around a black sphere with lensing (refraction) #6A3CFF.
- **Poison alchemist**: cauldron + glass alembic tubes, bubbling green #8CE03C.
- **Gold mine/treasury**: chest + coin piles (instanced cylinders) #FFC93C, sparkles.
- Tiers: T1 wood+stone, T2 adds iron + banners, T3 adds gold trim + bigger crown + idle particle, T4
  (ultimate) silhouette change (extra spire / floating part). Upgrades must change SILHOUETTE, not just color.
- Fortress (core to defend): 3 spires (12/9/9 m), flying buttresses (extruded arches), rose window
  emissive #FFB24A, braziers at gate, 4 banners. Damage states: 100/66/33% with fire + rubble.

## 7. VFX language per element

Principles [R, informed by D4 noise-texture VFX [S]]: shape (anticipation → impact → dissipation),
core white-hot + colored body + dark edge; one tiling noise texture + flow distortion instead of
flipbooks; all VFX additive except smoke (alpha, dark); max 60% screen coverage at peak.

| Element | Shape language | Core / body / edge | Projectile | Impact | Status on enemy |
|---|---|---|---|---|---|
| Fire | rising, licking, round blobs | #FFF4C0 / #FF7A1E / #8E1B1B smoke #1A1214 | fireball w/ ember trail | radial burst + scorch decal 4 s | emissive flicker overlay orange, ember sparks |
| Frost | sharp shards, hexagons, slow | #FFFFFF / #7FD8FF / #2A5A8A | spinning ice lance | shard ring + frost decal (hex) | blue tint 40%, slowed anim speed, ice crust at feet |
| Lightning | jagged polylines, instant | #FFFFFF / #F4F06A / #6A7CFF | none (instant chain arcs, 3-frame flicker) | spark star + screen flash 0.05 | crackle arcs over body, white flash per tick |
| Gravity/Void | inward spirals, lensing | #12081F core / #6A3CFF / #C46BFF edge | slow dark orb w/ inward particles | implosion then pull, distortion ring | units dragged, purple desaturation |
| Poison | droopy, bubbling, pooling | #D8FF9A / #8CE03C / #2E4A12 | lobbed glob (arc) | splash + lingering cloud (alpha) | green drip particles, sickly skin tint |
| Arcane | geometric, runic circles | #FFFFFF / #C46BFF / #3A1A6A | homing missiles w/ ribbon trail | rune circle stamp | floating glyph above head |
| Gold | coins, sparkles, upward | #FFF8D0 / #FFC93C / #8A5A10 | coin arcs to UI bank | burst of coin quads + "+N" text | golden outline when marked for bounty |
| Physical | streaks, dust | #FFFFFF / #E8E0D0 / dust #6A5A48 | arrow with faint trail | dust puff + blood/bone chips | hit flash white 60 ms |

Universal: enemy **hit flash** = emissive white 0.6 for 60 ms; death = dissolve with element-colored
edge (noise threshold, 0.35 s) then ragdoll-less fall of chunks; gold drops pop with spring scale.

## 8. Terrain & props

- Ground: tri-planar or splat-mapped blend of 3 textures per biome (base, path, accent) by vertex color /
  splat texture; paths are slightly darker + more rough, lighter edges = path readability.
- Height: subtle 0-1.5 m noise, lanes flat. Cliffs as extruded rock wall meshes with darker AO.
- Decals: blood, scorch, frost, cracks, rune circles on build pads (pads emit #5FE1FF 0.6 when buildable).
- Props per biome (instanced, ≤ 2k): Barrows = gravestones, dead oaks (tube branches), barrow mounds,
  mossy standing stones, will-o-wisps; Frost = ice spikes, frozen banners, snowy pines (stacked cones),
  half-buried shields; Infernal = obsidian spires, chains, cages, skull piles, lava geysers, ruined arches.
- Grass: instanced blade cards with wind in vertex shader; trample near units optional.

## 9. UI style guide

- **Fonts (Google Fonts, SIL OFL — free for games, not CC0)**:
  - Display/titles, wave banners: **Cinzel** 700/900 (Roman capitals; closest free cousin of Exocet-style
    Diablo lettering [S: Exocet history]); decorative boss names: **Cinzel Decorative** 700.
  - Flavor/lore: **IM Fell English SC** (old-print feel). Body/tooltips/numbers: **Alegreya Sans SC** 500
    or **Spectral** 400/600. Avoid blackletter except one-off (UnifrakturCook) — poor legibility.
  - PoE uses Fontin (exljbris, freeware but not OFL) [S]; Diablo used Exocet (commercial, Emigre) [S] — don't ship those.
- **Frames**: 9-slice panels from CSS/SVG: dark leather/stone fill #16131A→#0E0C10 vertical gradient,
  2 px outer border #2B2420, 1 px inner gold #8A6A2A, corner ornaments (SVG filigree, gold #C9962E,
  hi #F2D27A). Inner shadow 0 0 24px #000 inset. Panel opacity 0.92.
- **Buttons**: beveled stone; hover = gold glow `0 0 12px #F2D27A66`; pressed = 1px down + darker.
- **Icons**: 64×64, painted-look made procedurally (radial gradient + silhouette + element glow), thick
  dark outline 3 px, framed by rarity border: common #9C9C9C, magic #6A8CFF, rare #FFE05A, legendary
  #FF8A1E, unique #C9962E, set #4CFF4C (ARPG rarity convention [R]).
- **Health bars**: enemy bars only on damaged/elite units; red #B31B1B over #2A0E0E, delayed white
  "chip" bar; boss bar top-center 50% width with Cinzel name + ornate caps. Fortress HP = orb or shield.
- **Damage numbers**: Alegreya Sans SC bold, element colored, crits 1.6× + gold stroke, pop-up arc.
- **Text colors**: primary #E8DCC0, secondary #A89C84, disabled #5A5248, warning #FF5A3A, gold #FFC93C.
- **Motion**: panels slide 180 ms ease-out; wave banner = scale 1.2→1.0 + fade 600 ms + low drum hit.

## 10. Free asset sources (verified reachable from our network, 2026-12-21)

### Poly Haven (CC0) — API `https://api.polyhaven.com/files/<slug>` returns all URLs (verified)
Textures (1k jpg; swap `_diff_` for `_nor_gl_`, `_rough_`, `_arm_`, `_disp_`):
- https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/forest_ground_04/forest_ground_04_diff_1k.jpg (Barrows base)
- https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/rocky_terrain_02/rocky_terrain_02_diff_1k.jpg (path/rock)
- https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/cobblestone_floor_08/cobblestone_floor_08_diff_1k.jpg (roads/pads)
- https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/castle_brick_07/castle_brick_07_diff_1k.jpg (towers/fortress)
- https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/rock_boulder_dry/rock_boulder_dry_diff_1k.jpg
- https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/snow_02/snow_02_diff_1k.jpg (Frost base)
- https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/snow_field_aerial/snow_field_aerial_col_1k.jpg (note `_col_`)
- https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/burned_ground_01/burned_ground_01_diff_1k.jpg (Infernal base)
- https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/aerial_rocks_04/aerial_rocks_04_diff_1k.jpg
- https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/dry_riverbed_rock/dry_riverbed_rock_diff_1k.jpg
HDRIs (env lighting / reflections; use at low intensity 0.2-0.4, not as visible sky):
- https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/moonless_golf_1k.hdr (Infernal/night)
- https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/dikhololo_night_1k.hdr
- https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/satara_night_no_lamps_1k.hdr
- https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/snowy_field_1k.hdr (Frost)
- https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kiara_1_dawn_1k.hdr (Barrows)
- https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kloppenheim_06_puresky_1k.hdr

### ambientCG (CC0) — `https://ambientcg.com/get?file=<ID>_1K-JPG.zip` (verified 200/206, zip)
Lava004, Lava005 (Infernal lava cracks), Ground054, Rock030, Snow006, Ice002, PavingStones070.

### Fonts (OFL) — CSS: `https://fonts.googleapis.com/css2?family=Cinzel:wght@400;700;900&family=Cinzel+Decorative:wght@700&family=IM+Fell+English+SC&family=Alegreya+Sans+SC:wght@500;700&family=Spectral:wght@400;600&display=swap` (verified 200)
Self-host woff2 (latin subsets, verified): https://fonts.gstatic.com/s/cinzel/v26/8vIU7ww63mVu7gtR-kwKxNvkNOjw-jHgfY3lDQ.woff2 ·
https://fonts.gstatic.com/s/imfellenglishsc/v16/a8IENpD3CDX-4zrWfr1VY879qFF05pZ7PIIP.woff2 ·
https://fonts.gstatic.com/s/alegreyasanssc/v26/mtGm4-RGJqfMvt7P8FUr0Q1j-Hf1DrpG4iNhMA.woff2
(github.com raw returns 403 here; raw.githubusercontent.com/google/fonts/main/ofl/cinzel/Cinzel%5Bwght%5D.ttf returns 200.)

### Audio (OpenGameArt, license field = CC0, files verified 200)
- RPG Sound Pack (artisticdude): https://opengameart.org/sites/default/files/rpg_sound_pack.zip (12 MB)
- 80 CC0 creature SFX: https://opengameart.org/sites/default/files/80-CC0-creature-SFX_0.zip
- Magic spell SFX: https://opengameart.org/sites/default/files/magical_1_0.ogg (also magical_2.ogg, magical_3.ogg)
- Dungeon ambience loop: https://opengameart.org/sites/default/files/dungeon002_0.ogg
- Cathedral in the forest ambient loop: https://opengameart.org/sites/default/files/forest_2_0.ogg
- Avoid (attribution/SA required): "Spell Sounds Starter Pack" (CC-BY-SA/GPL), "Fantasy Music and Drum Loops Pack" (CC-BY 4.0).
- Freesound.org: filter license = "Creative Commons 0"; downloads require login → fetch manually.
- itch.io CC0 packs (manual download): lentikula "Druid Spell Impacts", kmontesdev "Fantasy Ambient SFX Pack (CC0)".

### Models (reference / fallback only — we are procedural)
- Quaternius (CC0, quaternius.com reachable; packs are hosted on Google Drive/itch → manual). Kenney: 403 from our network.

## 11. Adversarial judge rubric

Judge compares a 1920×1080 screenshot (and a 10 s clip where noted) of ours vs. a reference frame from
D4 / PoE2 / Kingdom Rush Vengeance / Thronefall. Score each 0-5 (0 absent, 3 = matches indie-TD bar,
5 = matches/exceeds AAA reference). **Ship gate: total ≥ 80/110 and no item below 2.** Judge must
name the reference that beats us on each item < 4 and propose a concrete fix.

| # | Criterion | 5 looks like |
|---|---|---|
| 1 | Silhouette ID | All 8 archetypes identified from pure-black silhouettes at 32 px |
| 2 | Unit/ground value separation | Every unit ≥ 25% luminance delta vs ground; rim light visible |
| 3 | Shape-language consistency | Factions read as families (greenskin/undead/demon) |
| 4 | Proportion appeal | Exaggerated heads/hands/weapons, no "mannequin" capsules |
| 5 | Animation life (clip) | Distinct gait per archetype, anticipation on attacks, no foot sliding at default zoom |
| 6 | Horde density & perf | 2,000+ enemies on screen at ≥ 60 fps desktop with no visual sameness (tint/scale variance ±8%) |
| 7 | Lighting mood | Shaped darkness: deep shadows yet readable; warm/cool contrast present |
| 8 | Black floor & tonemap | No lifted/milky blacks, no clipped white areas except VFX cores |
| 9 | Bloom discipline | Only emissives/VFX bloom; no glowing ground/armor |
| 10 | Fog & depth | Height fog, distance falloff, spires rising out of mist |
| 11 | Biome distinctness | 3 biomes distinguishable from a thumbnail by palette alone |
| 12 | Ground texture quality | No visible tiling at default zoom; paths read clearly vs build areas |
| 13 | Prop dressing | Biome props frame lanes without cluttering them |
| 14 | Tower readability | Each tower type identifiable by silhouette + crown color at max zoom-out |
| 15 | Tower upgrade progression | Each tier changes silhouette; T4 looks "legendary" |
| 16 | Fortress/core hero piece | Gothic landmark with damage states |
| 17 | Element VFX clarity | 8 elements recognizable by shape alone in grayscale |
| 18 | VFX restraint | Peak combat still lets you see enemies; ≤ 60% coverage |
| 19 | Hit feedback | Hit flash, numbers, death dissolve, gold pop, screen shake scaled to impact |
| 20 | Boss presence | Scale, ground decal, phase changes, boss bar, music sting |
| 21 | UI cohesion | Panels, fonts, icons share one gothic language; no default browser widgets |
| 22 | UI legibility | All text ≥ 14 px at 1080p, contrast ≥ 4.5:1 |

Judging procedure: (a) capture the same camera preset per biome; (b) run a grayscale + 32-px downsample
pass for items 1, 2, 17; (c) compare side-by-side with the reference; (d) every score < 4 produces a
ticket with the exact parameter to change (e.g. "bloom threshold 0.85→0.95, armor roughness 0.45→0.55").

## 12. Sources

- Blizzard, "Peeling Back the Varnish: The Graphics of Diablo IV": https://news.blizzard.com/en-us/article/23964183/iv
- Blizzard Quarterly Update March 2022 (pillars): https://news.blizzard.com/en-us/article/23788294/diablo-iv-quarterly-updatemarch-2022
- GameSpot, D4 art direction: https://gamespot.com/articles/diablo-4s-art-direction-emphasizes-hand-crafted-details-plenty-of-customization-and-just-enough-realism/1100-6493411/
- TechRadar, D4 "like a painting": https://techradar.com/features/diablo-4-feels-like-a-painting-thanks-to-its-classical-influences
- Unity blog, Half Past Yellow — Tempest Tower enemy visuals: https://unity.com/blog/half-past-yellow-creating-enemy-visuals-tempest-tower
- GamesRadar, Thronefall two-tone art: https://gamesradar.com/games/strategy/this-gorgeous-lightweight-strategy-game-with-over-15-000-glowing-steam-reviews-is-finally-officially-out
- Kotaku, Thronefall: https://kotaku.com/thronefall-islanders-tower-defense-strategy-steam-pc-1850701534
- CGM, Kingdom Rush Vengeance review: https://www.cgmagonline.com/reviews/kingdom-rush-vengeance-mobile-review
- PC Gamer, Grim Dawn review: https://www.pcgamer.com/grim-dawn-review/ ; Game-Wisdom: https://game-wisdom.com/analysis/grim-dawn-review
- PC Gamer, PoE2 preview (lighting/particles): https://pcgamer.com/path-of-exile-2-preview
- Exocet / Diablo font: https://madegooddesigns.com/diablo-font/ ; D4 font change: https://www.wowhead.com/diablo-4/fr/news/blizzard-announces-diablo-iv-in-game-font-change-332477
- Fontin (PoE): https://www.curseforge.com/wow/addons/sharedmedia_fontin
- Umber hulk (AD&D 2e size, appearance): https://discmaster.textfiles.com/file/30444/AD&D%20Core%20Rules%202.0%20Expansion.iso/webhelp/mm/dd04080.htm?html=true ; https://www.enworld.org/threads/monster-encyclopedia-umber-hulk.683377/
- Poly Haven API: https://api.polyhaven.com ; ambientCG: https://ambientcg.com ; Google Fonts: https://fonts.google.com
- OpenGameArt: https://opengameart.org/content/rpg-sound-pack , https://opengameart.org/content/80-cc0-creature-sfx ,
  https://opengameart.org/content/magic-spell-sfx , https://opengameart.org/content/dungeon-ambience ,
  https://opengameart.org/content/cathedral-in-the-forest-ambient-loop
- itch.io CC0: https://lentikula.itch.io/druid-spell-impacts , https://kmontesdev.itch.io/fantasy-ambient-sound-effects-pack-cc0
