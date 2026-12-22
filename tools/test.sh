#!/usr/bin/env bash
# The whole test suite, one run at a time on this machine: six at once took 20 minutes each and failed their own speed limits.
# tools/test.sh --changed runs only the tests your change touches; with file names it runs just those. Neither waits.
cd "$(dirname "$0")/.." || exit 1
if [ "$1" = --changed ]; then shift; set -- $(node tools/test-for.mjs "$@"); echo "$# test files: $*"; [ $# -gt 0 ] || exit 0; fi
if [ $# -gt 0 ]; then exec node --import tsx --test "$@"; fi
if command -v flock >/dev/null; then
  exec 9>"${TMPDIR:-/tmp}/cataclysm-tests.lock"
  flock -n 9 || { echo "another full test run is going, waiting for it (run single files meanwhile)" >&2; flock 9; }
fi
node --import tsx --test tests/*.test.ts
