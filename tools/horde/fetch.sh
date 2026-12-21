#!/usr/bin/env bash
# Fetch the CC0 source models for the horde bake into tools/horde/.cache (gitignored).
# Only the baked public/assets/models/horde/*.glb are committed. Licences: docs/research/assets.md.
#   KayKit Character Pack: Skeletons 1.0 + Adventurers 1.0 (Kay Lousberg, CC0)  github.com/KayKit-Game-Assets
#   KayKit Mystery Series 4/5 characters (Kay Lousberg, CC0, kaylousberg.itch.io/kaykit-series-4|5), via the
#   CC0 mirror github.com/series-ai/jam-ready-assets (licence file kept next to each pack)
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p .cache && cd .cache
if [ ! -d kaykit-skeletons ]; then git clone -q --depth 1 https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0.git kaykit-skeletons; fi
if [ ! -d kaykit-adventurers ]; then git clone -q --depth 1 https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0.git kaykit-adventurers; fi
M="https://media.githubusercontent.com/media/series-ai/jam-ready-assets/main"
R="https://raw.githubusercontent.com/series-ai/jam-ready-assets/main"
mkdir -p mystery
get() { # $1 = path in the mirror, $2 = local name
  [ -s "mystery/$2" ] && return 0
  local u; u="$M/$(python3 -c 'import urllib.parse,sys;print(urllib.parse.quote(sys.argv[1]))' "$1")"
  for _ in 1 2 3 4; do curl -sfL -o "mystery/$2" "$u" && [ -s "mystery/$2" ] && return 0; sleep 2; done
  echo "failed: $1" >&2; return 1
}
get "kaykit-mystery-monthly-5/3D/misc/8 - February 2025 - Caveman/characters/Caveman.glb" Caveman.glb
get "kaykit-mystery-monthly-5/3D/misc/12 - June 2025 - Tiefling/characters/Tiefling.glb" Tiefling.glb
get "kaykit-mystery-monthly-5/3D/misc/4 - October 2024 - Vampire/characters/Vampire.glb" Vampire.glb
get "kaykit-mystery-monthly-5/3D/misc/3 - September 2024 - Black Knight/characters/BlackKnight.glb" BlackKnight.glb
get "kaykit-mystery-monthly-5/3D/misc/7 - January 2025 - FrostGolem/characters/FrostGolem.glb" FrostGolem.glb
get "kaykit-mystery-monthly-4/3D/misc/4 - October 2023 - Werewolf/characters/gltf/Werewolf_Wolf.glb" Werewolf_Wolf.glb
get "kaykit-skeletons/3D/characters/characters/gltf/Necromancer.glb" Necromancer.glb
get "kaykit-skeletons/3D/characters/characters/gltf/Skeleton_Golem.glb" Skeleton_Golem.glb
get "kaykit-adventurers/3D/characters/Characters/gltf/Barbarian_Large.glb" Barbarian_Large.glb
for p in kaykit-mystery-monthly-5 kaykit-mystery-monthly-4; do
  [ -s "mystery/LICENSE-$p.txt" ] || curl -sfL -o "mystery/LICENSE-$p.txt" "$R/$p/3D/misc/License.txt"
done
[ -s mystery/LICENSE-kaykit-skeletons-v4.txt ] || curl -sfL -o mystery/LICENSE-kaykit-skeletons-v4.txt "$R/kaykit-skeletons/3D/characters/License.txt"
echo "sources ready in $(pwd)"
