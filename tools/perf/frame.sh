#!/usr/bin/env bash
# tools/perf/frame.mts as the game is shipped: bundled into one file. Compare two commits by turns, at least four runs each: the machine's speed drifts.
#   ALIVE=4600 tools/perf/frame.sh [waves=9,15,19] [frames=120]
cd "$(dirname "$0")/../.." || exit 1
out=tools/perf/_frame$$.mjs; trap 'rm -f "$out"' EXIT
npx esbuild tools/perf/frame.mts --bundle --platform=node --format=esm --target=es2022 --packages=external --log-level=error --outfile="$out" && node --expose-gc "$out" "$@"
