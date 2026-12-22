#!/bin/bash
# Plays the runs of tools/balance/job.json whose variant is named, on this machine, one per processor and without GitHub's time limit:
#   [PART=1/2] tools/balance/machine.sh harder1 [harder2 ...]      (PART: the first of two halves, for two machines)
# Every finished run is one log in tools/balance/results/<commit>/; a run that is there already is not played again.
# Finished logs are ready to be committed at any time (`tools/commit.sh -F msg.txt tools/balance/results/<commit>/*.txt`).
set -e
cd "$(dirname "$0")/../.."; at=$(git rev-parse --short=7 HEAD); out=tools/balance/results/$at; mkdir -p "$out"; tmp=$(mktemp -d)
export out tmp LIMIT=${LIMIT:-240}
node tools/balance/job.mjs list | sed 's/^matrix=//' | node -e '
  const want = process.argv.slice(1), all = JSON.parse(require("fs").readFileSync(0, "utf8")).include;
  const [k, n] = (process.env.PART ?? "1/1").split("/").map(Number);
  for (const r of all.filter((r) => want.includes(r.variant)).filter((_, i) => i % n === k - 1)) console.log(r.mode, r.seed, r.layout, r.variant);' "$@" |
xargs -P "$(nproc)" -L 1 bash -c '
  f=$0_$1_$2_$3.txt; [ -s "$out/$f" ] && exit 0; mkdir -p "$tmp/$f"
  MODE=$0 SEED=$1 LAYOUT=$2 VARIANT=$3 node tools/balance/job.mjs run "$tmp/$f/result.json" > "$tmp/$f/log" 2>&1 < /dev/null; grep -v "^TELL Runes tried" "$tmp/$f/log" > "$out/$f.part"; mv "$out/$f.part" "$out/$f"
  grep "^RESULT LINE" "$out/$f" || echo "no result: $f"'
