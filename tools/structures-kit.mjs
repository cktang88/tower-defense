#!/usr/bin/env node
// Structures asset pipeline: fetch the CC0 KayKit packs (git, shallow), pick the pieces the tower /
// fortress builders use, and optimise each into public/assets/models/structures/<id>.glb with
// gltf-transform (webp textures, 1k cap, no mesh compression so the stock GLTFLoader reads them).
//
//   node tools/structures-kit.mjs [--kits <cacheDir>] [--only id1,id2]
//
// Credits for every piece are listed in docs/research/assets.md and the README.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const KITS = resolve(opt('--kits', '.cache/kits'));
const ONLY = opt('--only', '')?.split(',').filter(Boolean) ?? [];
const OUT = resolve('public/assets/models/structures');

const REPOS = {
  hex: 'KayKit-Medieval-Hexagon-Pack-1.0',
  dun: 'KayKit-Dungeon-Remastered-1.0',
  hal: 'KayKit-Halloween-Bits-1.0',
  adv: 'KayKit-Character-Pack-Adventures-1.0',
};
// zip packs (OpenGameArt mirrors of CC0 packs): key -> [dir name, url]
const ZIPS = {
  ken: ['kenney-castle-kit', 'https://opengameart.org/sites/default/files/kenney_castle-kit.zip'],
};
const ROOT = {
  hex: 'addons/kaykit_medieval_hexagon_pack/Assets/gltf',
  dun: 'addons/kaykit_dungeon_remastered/Assets/gltf',
  hal: 'addons/kaykit_halloween_bits/Assets/gltf',
  ken: 'Models/GLB format',
  adv: 'addons/kaykit_character_pack_adventures/Characters/gltf',
};
// rigged characters (skins + bundled CC0 animation clips kept): id -> [pack, path]; out: public/assets/models/units
export const UNITS = {
  knight: ['adv', 'Knight.glb'],
};
const UNIT_CLIPS = 'Idle,2H_Melee_Idle,Walking_A,Running_A,1H_Melee_Attack_Stab,1H_Melee_Attack_Chop,Block,Hit_A,Death_A,Cheer';

// id -> [pack, path inside the pack's gltf folder]
export const PIECES = {
  // --- Medieval Hexagon Pack: buildings (blue roofs are re-tinted at runtime per element)
  castle: ['hex', 'buildings/blue/building_castle_blue.gltf'],
  tower_a: ['hex', 'buildings/blue/building_tower_A_blue.gltf'],
  tower_b: ['hex', 'buildings/blue/building_tower_B_blue.gltf'],
  tower_base: ['hex', 'buildings/blue/building_tower_base_blue.gltf'],
  tower_catapult: ['hex', 'buildings/blue/building_tower_catapult_blue.gltf'],
  blacksmith: ['hex', 'buildings/blue/building_blacksmith_blue.gltf'],
  mine: ['hex', 'buildings/blue/building_mine_blue.gltf'],
  barracks: ['hex', 'buildings/blue/building_barracks_blue.gltf'],
  church: ['hex', 'buildings/blue/building_church_blue.gltf'],
  archery: ['hex', 'buildings/blue/building_archeryrange_blue.gltf'],
  well: ['hex', 'buildings/blue/building_well_blue.gltf'],
  windmill: ['hex', 'buildings/blue/building_windmill_blue.gltf'],
  wall: ['hex', 'buildings/neutral/wall_straight.gltf'],
  wall_gate: ['hex', 'buildings/neutral/wall_straight_gate.gltf'],
  wall_corner_a: ['hex', 'buildings/neutral/wall_corner_A_outside.gltf'],
  wall_corner_b: ['hex', 'buildings/neutral/wall_corner_B_outside.gltf'],
  wall_corner_gate: ['hex', 'buildings/neutral/wall_corner_A_gate.gltf'],
  destroyed: ['hex', 'buildings/neutral/building_destroyed.gltf'],
  scaffolding: ['hex', 'buildings/neutral/building_scaffolding.gltf'],
  fence_wood: ['hex', 'buildings/neutral/fence_wood_straight.gltf'],
  fence_stone: ['hex', 'buildings/neutral/fence_stone_straight.gltf'],
  boulder: ['hex', 'buildings/neutral/projectile_catapult.gltf'],
  // props
  barrel: ['hex', 'decoration/props/barrel.gltf'],
  crate: ['hex', 'decoration/props/crate_A_big.gltf'],
  flag: ['hex', 'decoration/props/flag_red.gltf'],
  weaponrack: ['hex', 'decoration/props/weaponrack.gltf'],
  target: ['hex', 'decoration/props/target.gltf'],
  stone_pile: ['hex', 'decoration/props/resource_stone.gltf'],
  rock_a: ['hex', 'decoration/nature/rock_single_A.gltf'],
  rock_b: ['hex', 'decoration/nature/rock_single_B.gltf'],
  rock_c: ['hex', 'decoration/nature/rock_single_C.gltf'],
  // --- Dungeon Remastered: masonry, columns, torches, rubble
  d_wall: ['dun', 'wall.gltf.glb'],
  d_wall_broken: ['dun', 'wall_broken.gltf.glb'],
  d_wall_cracked: ['dun', 'wall_cracked.gltf.glb'],
  d_wall_arched: ['dun', 'wall_arched.gltf.glb'],
  d_wall_window: ['dun', 'wall_window_closed.gltf.glb'],
  d_wall_gated: ['dun', 'wall_gated.gltf.glb'],
  d_wall_corner: ['dun', 'wall_corner.gltf.glb'],
  d_wall_half: ['dun', 'wall_half.gltf.glb'],
  d_wall_pillar: ['dun', 'wall_pillar.gltf.glb'],
  d_pillar: ['dun', 'pillar.gltf.glb'],
  d_pillar_deco: ['dun', 'pillar_decorated.gltf.glb'],
  d_column: ['dun', 'column.gltf.glb'],
  d_stairs: ['dun', 'stairs_wide.gltf.glb'],
  d_rubble: ['dun', 'rubble_large.gltf.glb'],
  d_rubble_half: ['dun', 'rubble_half.gltf.glb'],
  d_torch: ['dun', 'torch_mounted.gltf.glb'],
  d_barrier: ['dun', 'barrier.gltf.glb'],
  d_barrier_col: ['dun', 'barrier_column.gltf.glb'],
  d_crossbow: ['dun', 'crossbow_2handed.gltf'],
  d_chest: ['dun', 'chest.glb'],
  d_keg: ['dun', 'keg.gltf.glb'],
  d_banner: ['dun', 'banner_patternA_red.gltf.glb'],
  d_banner_thin: ['dun', 'banner_thin_red.gltf.glb'],
  // --- Halloween Bits: shrine, crypt, lanterns, gate arch
  h_shrine: ['hal', 'shrine.gltf'],
  h_crypt: ['hal', 'crypt.gltf'],
  h_arch_gate: ['hal', 'arch_gate.gltf'],
  h_pillar: ['hal', 'pillar.gltf'],
  h_lantern: ['hal', 'lantern_standing.gltf'],
  h_post_skull: ['hal', 'post_skull.gltf'],
  h_fence: ['hal', 'fence.gltf'],
  // --- Kenney Castle Kit (CC0): siege engines, modular towers and curtain walls
  k_ballista: ['ken', 'siege-ballista.glb'],
  k_ballista_wreck: ['ken', 'siege-ballista-demolished.glb'],
  k_catapult: ['ken', 'siege-catapult.glb'],
  k_trebuchet: ['ken', 'siege-trebuchet.glb'],
  k_hex_base: ['ken', 'tower-hexagon-base.glb'],
  k_hex_mid: ['ken', 'tower-hexagon-mid.glb'],
  k_hex_top: ['ken', 'tower-hexagon-top.glb'],
  k_hex_roof: ['ken', 'tower-hexagon-roof.glb'],
  k_sq_base: ['ken', 'tower-square-base.glb'],
  k_sq_mid: ['ken', 'tower-square-mid.glb'],
  k_sq_mid_win: ['ken', 'tower-square-mid-windows.glb'],
  k_sq_mid_door: ['ken', 'tower-square-mid-door.glb'],
  k_sq_top: ['ken', 'tower-square-top.glb'],
  k_sq_roof: ['ken', 'tower-square-top-roof-high.glb'],
  k_sq_arch: ['ken', 'tower-square-arch.glb'],
  k_tower_top: ['ken', 'tower-top.glb'],
  k_wall: ['ken', 'wall.glb'],
  k_wall_half: ['ken', 'wall-half.glb'],
  k_wall_corner: ['ken', 'wall-corner.glb'],
  k_wall_pillar: ['ken', 'wall-pillar.glb'],
  k_wall_doorway: ['ken', 'wall-doorway.glb'],
  k_wall_narrow_wood: ['ken', 'wall-narrow-wood.glb'],
  k_gate: ['ken', 'gate.glb'],
  k_metal_gate: ['ken', 'metal-gate.glb'],
  k_stairs: ['ken', 'stairs-stone.glb'],
  k_flag: ['ken', 'flag-banner-long.glb'],
  k_pennant: ['ken', 'flag-pennant.glb'],
  k_rocks: ['ken', 'rocks-large.glb'],
  k_rocks_small: ['ken', 'rocks-small.glb'],
};

function sh(cmd, a) { return execFileSync(cmd, a, { stdio: ['ignore', 'pipe', 'pipe'] }).toString(); }

mkdirSync(KITS, { recursive: true });
mkdirSync(OUT, { recursive: true });
for (const [k, repo] of Object.entries(REPOS)) {
  const dir = join(KITS, repo);
  if (!existsSync(dir)) {
    console.log(`clone ${repo}`);
    sh('git', ['clone', '-q', '--depth', '1', `https://github.com/KayKit-Game-Assets/${repo}`, dir]);
  }
  REPOS[k] = dir;
}
for (const [k, [name, url]] of Object.entries(ZIPS)) {
  const dir = join(KITS, name);
  if (!existsSync(dir)) {
    console.log(`fetch ${url}`);
    mkdirSync(dir, { recursive: true });
    sh('curl', ['-sSL', '-o', join(dir, 'pack.zip'), url]);
    sh('unzip', ['-q', '-o', join(dir, 'pack.zip'), '-d', dir]);
  }
  REPOS[k] = dir;
}

let n = 0;
for (const [id, [pack, rel]] of Object.entries(PIECES)) {
  if (ONLY.length && !ONLY.includes(id)) continue;
  const src = join(REPOS[pack], ROOT[pack], rel);
  if (!existsSync(src)) { console.warn(`missing ${id}: ${src}`); continue; }
  const out = join(OUT, `${id}.glb`);
  sh('npx', ['-y', '@gltf-transform/cli', 'optimize', src, out,
    '--compress', 'false', '--instance', 'false', '--texture-compress', 'webp', '--texture-size', '1024', '--simplify', 'false']);
  // atlas colour -> COLOR_0, textures dropped: no runtime image decode, loads in plain Node (lightrender)
  sh('python3', ['-I', 'tools/structures-bake.py', out]);
  console.log(`${id.padEnd(18)} ${(statSync(out).size / 1024).toFixed(0).padStart(5)} kB  <- ${rel}`);
  n++;
}
console.log(`${n} pieces -> ${OUT}`);

const UOUT = resolve('public/assets/models/units');
mkdirSync(UOUT, { recursive: true });
for (const [id, [pack, rel]] of Object.entries(UNITS)) {
  if (ONLY.length && !ONLY.includes(id)) continue;
  const src = join(REPOS[pack], ROOT[pack], rel);
  if (!existsSync(src)) { console.warn(`missing ${id}: ${src}`); continue; }
  const out = join(UOUT, `${id}.glb`);
  sh('npx', ['-y', '@gltf-transform/cli', 'optimize', src, out,
    '--compress', 'false', '--instance', 'false', '--texture-compress', 'webp', '--texture-size', '512', '--simplify', 'false', '--join', 'false', '--flatten', 'false']);
  sh('python3', ['-I', 'tools/structures-bake.py', '--keep-anims', UNIT_CLIPS, out]);
  sh('npx', ['-y', '@gltf-transform/cli', 'prune', out, out]);
  sh('python3', ['-I', 'tools/structures-bake.py', out]);
  console.log(`${id.padEnd(18)} ${(statSync(out).size / 1024).toFixed(0).padStart(5)} kB  <- ${rel}`);
}
