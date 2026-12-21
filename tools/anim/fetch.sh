#!/usr/bin/env bash
# Fetch the animation sources into tools/anim/.cache (gitignored). Only baked outputs are committed.
#   CMU mocap BVH (Hahne 2010 MotionBuilder-friendly conversion, mirrored on GitHub): only the trials we use
#   KayKit Character Pack: Skeletons (CC0, Rig_Medium + 90 clips)
#   Quaternius Universal Animation Library 1+2 Standard (CC0): pass the folder holding the zips as $1
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p .cache && cd .cache
TRIALS="035/35_01 035/35_17 008/08_05 008/08_11 077/77_19"
if [ ! -d cmu ]; then git clone -q --depth 1 --filter=blob:none --no-checkout https://github.com/meshula/cmu-mocap.git cmu; fi
(cd cmu && for t in $TRIALS; do git checkout HEAD -- "data/$t.bvh"; done)
if [ ! -d kaykit-skeletons ]; then git clone -q --depth 1 https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0.git kaykit-skeletons; fi
UAL_ZIPS="${1:-${UAL_ZIPS:-}}"
if [ -n "$UAL_ZIPS" ] && [ ! -d ual ]; then
  mkdir -p ual
  unzip -q -o "$UAL_ZIPS/Universal Animation Library[Standard].zip" -d ual
  unzip -q -o "$UAL_ZIPS/Universal Animation Library 2[Standard].zip" -d ual
fi
echo "sources ready in $(pwd)"
