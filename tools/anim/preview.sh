#!/usr/bin/env bash
# One walk-cycle strip per monster type (side view, footprints = heel strikes), stacked into one sheet.
#   tools/anim/preview.sh <out-dir> [frames=6]
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT="${1:?out dir}"; NF="${2:-6}"; mkdir -p "$OUT"
for k in goblin orc skeleton shaman burrower ogre juggernaut boss imp wraith; do
  T=$(node -e "const d=require('./public/assets/anim/manifest.json').types['$k'];const w=d.clips.walk;const v={goblin:4.6,orc:3,skeleton:3.4,shaman:2.6,burrower:3.2,ogre:1.9,juggernaut:1.4,boss:1.3,imp:5.2,wraith:4}['$k'];const c=w.strideN?w.strideN*d.renderHeight/v:1/2.4;console.log((c/$NF).toFixed(4))")
  ANIM_TYPES=$k ANIM_FRAMES=$NF ANIM_DT=$T timeout 300 node --import tsx tools/lightrender/shot.mts tools/anim/preview.mts "$OUT/$k.png" 240 240 | tail -1
done
ffmpeg -loglevel error -y $(for k in goblin orc skeleton shaman burrower ogre juggernaut boss imp wraith; do printf -- '-i %s ' "$OUT/$k.png"; done) -filter_complex vstack=inputs=10 "$OUT/sheet.png"
echo "$OUT/sheet.png"
