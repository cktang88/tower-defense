# Monster look and animation: references, gait numbers, horde techniques, mocap sources

2026-12-21. Covers the ten kinds in `src/sim/enemies.ts`, seen at 30–120 m (goblin ≈ 60 px, ogre ≈ 150 px).
"Black Wings" is a wave theme of imps and wraiths.

## 1. Look references

Rules from the WC3 Reforged and SC2 art talks and Diablo IV's "gothic, not cartoon" direction: one unique
shape per type (test as a black fill at 64 px); head and hands 1.3–1.6× realistic; three value blocks (dark
body, mid gear, one light accent where the eye should land); saturation on the accent only; every body a value
step off the ground.

| Type | References | Silhouette and proportions | Value blocking | Read feature at 60 px |
|---|---|---|---|---|
| Goblin (1.1 m) | WC3 sappers; Total War: Warhammer (TWW) Night Goblins; Diablo IV Fallen | Hunched; head about 1/4 of height; ears in a swept "V"; arms to the knees; bowed legs; weapon longer than the body | Olive skin lighter than the dirt; dark rags; **yellow eye glints** | The ears, hunch and oversized weapon triangle. En masse they read as a texture of bobbing V-shapes, like They Are Billions' infected |
| Tusk Brute | TWW Black Orcs; WC3 and WoW grunts; 40k Ork Boyz | Shoulders 2.2× hip width; head sunk below the shoulder line; short legs; slab pauldrons | Grey-green skin; rusted black plate; **ivory tusks** | The shoulder wedge and tusks |
| Bone Legionary | Diablo IV skeletons; TWW Skeleton Warriors; AoM Retold Hades units | Thin ribcage; tower shield; crested helm; gaps between the limbs | **The brightest value in the roster**: bone against dark ground; bronze shield; cyan eye sockets | Negative space, the shield rectangle and the crest |
| Cinder Imp | Diablo imps; HoMM imps | Tiny body; wings 2.5× body width; long tail; horns | Charcoal with **emissive orange cracks** | The wing "M" shape and an ember trail |
| Hex Shaman | WC3 witch doctors; TWW goblin shamans; Darkest Dungeon cultists | Tall headdress; staff 1.4× its height with a skull on top; flared robe | Dark robe; bone mask; **violet staff tip and aura** | A vertical glowing staff that says "kill first" |
| Delve Maw | Dune sandworm; WC3 Nerubians; SC2 Roach; Elden Ring crayfish | Longer than tall; forward ring mouth of teeth; segmented back; digging forelimbs | Dark chitin; **pale fleshy mouth**; wet specular | The open mouth and a dirt plume; the mound while it is buried |
| Rime Wraith | Diablo IV wraiths; WC3 banshees; the Nazgûl | Inverted teardrop with no feet; tattered robe; claws | Translucent pale blue; **dark hood interior**; the only cool-lit enemy | A floating taper and trailing rags |
| Mountain Ogre | TWW Ogre Kingdoms; Diablo IV ogres; Elden Ring trolls | Dominant belly; tiny head; arms to mid-shin; club | Tan skin; a **mid-value gut plate** band across the middle | A pear-shaped mass and the club |
| Siege Juggernaut | TWW Hellcannon and Stonehorn; AoM Retold Colossus; 40k Defiler | Wedge ram prow; layered plates; four legs; low head | Black iron with **molten seams**, which suits the burn-off armour mechanic | The prow and glowing seams |
| Abyssal Warlord | Diablo IV Lilith and Duriel; TWW Bloodthirster; Elden Ring Radahn | Crown of horns; cape; oversized weapon; shoulders 3× head width | The darkest body with the **strongest emissive** (crown and runes) | The crown and the weapon arc |

A goblin reads as a goblin from an RTS camera through the ears, hunch and weapon triangle plus its **cadence**:
fast, low, bouncing feet.

## 2. Animation for weight and size

**Dynamic similarity (Alexander & Jayes 1983).** Animals of different size move alike at equal Froude number,
Fr = v² / (gL), where L is hip height.
- Bipeds walk below Fr ≈ 0.5 and run above it.
- Quadrupeds walk below 0.5, trot from 0.5 to 2.5, and gallop above that.
- Relative full stride follows λ/L ≈ 2.3·Fr^0.3.
- At equal Fr, cadence scales with √(g/L), so a creature 4× as tall steps at half the rate. Played fast, a giant
  reads as a toy.

**Heavy (ogre, juggernaut, boss):** duty factor 0.65–0.75; CoM low point just after contact (the "down"
position, Williams' *Animator's Survival Kit* walks chapter); knee flex on impact with a 2–4 frame hold, dust
and slight camera shake; pelvis and shoulders counter-rotate; belly, gut plate, chains and cape lag 2–6 frames
and overshoot (follow-through, overlap and slow-in/out from the 12 principles); 0.3–0.6 s anticipation before a
short strike.

**Light (goblin, imp):** duty factor 0.3–0.4 with a flight phase; big bounce with squash and stretch;
asymmetric skitter; head bob instead of torso sway; 8–12 frame cycles at 30 fps (the ogre uses 24–32).

**Wingbeats.** Pennycuick (1990, revised 1996) gives f ∝ m^⅓ g^½ b⁻¹ S^-¼ ρ^-⅓. Under isometric scaling that
is f ∝ m^-1/6. Bats scale at about M^-0.27.
- Pigeons beat at 6–7 Hz, crows at 4 Hz, ravens at 3.5 Hz, and swans and vultures at 2–3 Hz.
- A 20 kg imp extrapolates to about **2.4 Hz**, with ±60° strokes and a downstroke that takes 60% of the cycle.

**Talks.** Rosen, *An Indie Approach to Procedural Animation* (GDC 2014 Animation Bootcamp): key poses,
springs and a stride wheel. Rain World (Jakobsson, GDC 2016): procedural limbs, useful for the Maw. Clavet,
*Motion Matching* (GDC 2016, For Honor). The Last of Us Part II and Spider-Man locomotion talks: starts, stops and
foot locking. Bereznyak, *IK Rig* (GDC 2016). Total War and Age of Empires share a few clips per unit type and
add per-soldier phase and speed offsets.

**Per-type targets.** L is hip height, taken as 0.5 h, or 0.45 h for the ogre and boss. Speeds are the sim
speeds. Stride λ = 2.3·Fr^0.3·L. Cadence is in steps/s. Bob is the peak-to-peak CoM travel, exaggerated 1.5–2×
for distance.

| Type | v (m/s) | L (m) | Fr | Gait | λ (m) | Cadence | CoM bob | Lean | Arm swing |
|---|---|---|---|---|---|---|---|---|---|
| Goblin | 4.6 | 0.50 | 4.3 | scurry-run | 1.78 | **5.2** | 0.07 m | 20–25° hunch | ±45°; weapon arm locked |
| Tusk Brute | 3.0 | 0.95 | 0.97 | heavy jog | 2.16 | **2.8** | 0.10 m | 12° | ±25°; wide elbows |
| Bone Legionary | 3.4 | 0.90 | 1.3 | march-jog, in step | 2.24 | **3.0** | 0.06 m (stiff) | 5° | ±15°; shield fixed |
| Hex Shaman | 2.6 | 0.80 | 0.86 | hurried shuffle; staff plants every 2nd step | 1.76 | **2.9** | 0.04 m | 8° | staff arm ±10°, free arm ±30° |
| Delve Maw (quadruped) | 3.2 | 0.70 | 1.5 | trot, diagonal pairs | 1.81 | **3.5** pair contacts/s (1.77 Hz cycle) | 0.05 m plus a spine wave | head down 10° | forelimbs dig ±50° |
| Mountain Ogre | 1.9 | 1.70 | 0.22 | heavy walk | 2.47 | **1.5** | 0.14 m | 10°; gut leads | ±30°; club drags |
| Siege Juggernaut (quadruped) | 1.4 | 1.90 | 0.11 | lateral-sequence walk | 2.22 | **2.5** footfalls/s (0.63 Hz cycle) | 0.12 m plus plate rattle | 0° | none |
| Abyssal Warlord | 1.3 | 3.40 | 0.05 | stately walk | 3.19 | **0.8** | 0.30 m | 5° back | ±20°; weapon arm still |
| Cinder Imp (flying) | 5.2 | n/a | n/a | flap and glide (30% glide) | n/a | **2.4 Hz** wingbeat | 0.15 m heave | 15° nose down | n/a |
| Rime Wraith (flying) | 4.0 | n/a | n/a | hover drift | n/a | robe sway **0.6 Hz** | 0.20 m at 0.4 Hz | 10° | claws trail |

Haste (+60%): scale cadence ×1.26 and stride ×1.27, not cadence ×1.6, which looks fast-forwarded.

## 3. Horde-scale techniques

- **Bone-matrix textures.** Bake each clip offline to a texture of frames × bones × 3 texels holding 3×4
  matrices in RGBA16F or RGBA32F.
  The vertex shader reads per-instance `clip`, `phase` and `rate`, lerps two frames and skins 4 weights: one
  draw per type, no CPU skinning, cheap additive layers. Used by Unity Animation Instancing and the Latios
  Kinemation and Rukhanka DOTS packages; maps onto a TSL `textureLoad`.
- **Vertex animation textures (VAT).** Store per-vertex positions and normals per frame. Houdini, OpenVAT and
  Blender add-ons can bake them.
  No skeleton, so wings, cloth and deaths bake in; memory is vertices × frames, so keep it to low LODs and short
  loops. Ultimate Epic Battle Simulator reportedly relies on GPU-baked animation like this.
- **They Are Billions** uses pre-rendered sprite sheets: at 60 px, cadence and silhouette beat joint fidelity.
  **Total War** shares skeletal clip sets per entity, with LOD and impostors at range.
- **Speed-matched playback.** Rate = ground speed ÷ clip stride (or a stride wheel), which kills foot sliding
  under slows, haste and pushing. Clamp to 0.7–1.4× and change gait outside it; idle below 0.15 m/s.
- **Desync.** Phase from an id hash, ±8% rate, ±5% size, a mirrored variant. Only legionaries march in sync.
- **Turn-in-place.** Cap yaw at 60°/s for the ogre and 30°/s for the boss. When the heading error exceeds 45°,
  play a step-turn: plant the pivot foot and yaw the pelvis.
- **Animation LOD.** Full clips and secondaries near; half frame rate with secondaries baked beyond 60 m; 4–6
  bones or an 8-frame VAT beyond 120 m; no updates off-screen.
- **Hit reactions.** Add a 0.15 s additive pelvis and spine flinch toward the hit, a spring back, and the
  existing material hit flash.
- **Death ragdoll-lite.** A baked death or 2–3 segment verlet fold, then sink or dissolve within 1 s; big
  types stagger 0.5 s first.

## 4. Free mocap and animation sources (checked 2026-12-21)

| Source | Licence and evidence | Notes |
|---|---|---|
| **Quaternius Universal Animation Library 1 and 2 (Standard)** | **CC0 1.0**. Evidence: `License.txt` in both zips, and the itch page: "Free to use in personal, educational and commercial projects" | About 45 clips each, FBX and GLB, with and without root motion (`_RM`); UAL2 adds a female mannequin. Pro ($9.99, 120+ clips) and Source ($14.99) tiers are also CC0 |
| **KayKit Character Animations** | **CC0**. Evidence: the itch and OpenGameArt pages | Idle, walk, run, hop, jump and defeat, plus 28 tool clips in v1.1, on `Rig_Medium`. A stylised fit for goblins |
| **CMU Graphics Lab Motion Capture** | Custom terms: "you may include this data in commercially-sold products, but you may not resell this data directly, even in converted form". Evidence: mirrors, recorded in 3d-fps; the official site returned 503 today | About 2,500 BVH or ASF/AMC trials. Commit baked clips only, never raw BVH |
| **100STYLE** | **CC BY 4.0**. Evidence: the Zenodo record | Heavyset, Old, Stiff, Zombie and Hunched styles suit the ogre and skeleton. Credit required |
| **Mixamo** | Royalty-free in games, but raw files may not be redistributed. Evidence: Adobe FAQ and staff posts (helpx returned 403) | Clashes with a public repo. Avoid, including Sketchfab models "animated with Mixamo" |
| **Bandai Namco Research Motion dataset 1 and 2** | **CC BY-NC 4.0**. Evidence: the GitHub README; data is BVH | ✗ |
| **Rokoko free packs** | Commercial use allowed; redistribution terms not published | ✗ for the repo |
| **Ubisoft LAFAN1** | CC BY-NC-ND | ✗ |
| **OpenGameArt** | Per item | Use CC0 items only, and beware Mixamo-derived ones |

**The user's 3d-fps repo (MIT):**
- `docs/ANIMATION_RESEARCH.md` (~6,900 words): soldier-bot locomotion plan (IK, dead blending, foot locking,
  turn-in-place, additive hits), a licence table matching this one, and a Blender retarget pipeline.
- `docs/REFERENCE_ENEMIES.md` (~4,200 words): rifle-bot pose spec with QA thresholds; its images were never
  committed.
- The two zips contain only CC0 Quaternius UAL Standard files.

**Pipeline:** BVH or FBX/GLB, then an offline Blender retarget that scales stride to L (use three.js
`SkeletonUtils.retargetClip` for prototypes only, since it resamples at load), then `gltf-transform` `resample`,
`dedup`, `prune` and `quantize`, then a Node bone-texture bake. The Maw, the Juggernaut and the imp's wings need
procedural or hand-keyed clips.

**Blender here:** no `blender` binary and no apt package, but `pip install bpy` resolves to **bpy 5.3.1** (428 MB,
Python 3.13), so headless `import bpy` works.
