#!/usr/bin/env bash
# The whole test suite, one run at a time on this machine: six at once took 20 minutes each and failed their own speed limits.
# With file names it runs just those, at once: tools/test.sh tests/game.test.ts
cd "$(dirname "$0")/.." || exit 1
if [ $# -gt 0 ]; then exec node --import tsx --test "$@"; fi
if command -v flock >/dev/null; then
  exec 9>"${TMPDIR:-/tmp}/cataclysm-tests.lock"
  flock -n 9 || { echo "another full test run is going, waiting for it (run single files meanwhile)" >&2; flock 9; }
fi
node --import tsx --test tests/*.test.ts
