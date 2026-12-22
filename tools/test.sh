#!/usr/bin/env bash
# The whole test suite, one run at a time on this machine: six at once took 20 minutes each and failed their own speed limits.
# tools/test.sh --changed runs only the tests your change touches; with file names it runs just those. More than three files wait their turn.
cd "$(dirname "$0")/.." || exit 1
if [ "$1" = --changed ]; then shift; set -- $(node tools/test-for.mjs "$@"); echo "$# test files: $*"; [ $# -gt 0 ] || exit 0; fi
if [ $# -gt 0 ]; then
  # up to three files start at once; larger picks take turns, two files at a time, so several agents don't starve each other
  if [ $# -gt 3 ] && [ -z "$CI" ] && command -v flock >/dev/null; then
    exec 8>"${TMPDIR:-/tmp}/cataclysm-changed.lock"
    flock -n 8 || { echo "another run of changed tests is going, waiting for it" >&2; flock 8; }
    exec nice -n 5 node --import tsx --test --test-concurrency=2 "$@"
  fi
  exec node --import tsx --test "$@"
fi
if command -v flock >/dev/null; then
  exec 9>"${TMPDIR:-/tmp}/cataclysm-tests.lock"
  flock -n 9 || { echo "another full test run is going, waiting for it (run single files meanwhile)" >&2; flock 9; }
fi
node --import tsx --test tests/*.test.ts
