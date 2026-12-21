#!/usr/bin/env bash
# Safe commit for a tree shared by many agents. Never touches the shared index, and can't undo a
# commit that lands while you are committing: the tree is always built on the commit it is parented to.
#
#   tools/commit.sh -F msg.txt file...            commit whole files from the working tree
#   tools/commit.sh -F msg.txt -p my.patch        commit only the hunks in a patch
#
# Whole files carry whatever is in your working tree, so use -p when a file also holds someone else's
# hunks. A file is refused if it lacks lines main gained since -b <base> (default: HEAD, no check).
set -euo pipefail
msg='' patch='' base=''
while getopts 'F:p:b:' o; do
  case $o in F) msg=$(realpath "$OPTARG");; p) patch=$(realpath "$OPTARG");; b) base=$OPTARG;; *) exit 2;; esac
done
shift $((OPTIND - 1))
[ -s "$msg" ] && { [ -n "$patch" ] || [ $# -gt 0 ]; } || { sed -n '2,10p' "$0"; exit 2; }
files=(); for f in "$@"; do files+=("$(realpath -ms --relative-to="$(git rev-parse --show-toplevel)" "$f")"); done
cd "$(git rev-parse --show-toplevel)"

idx=$(mktemp -u); trap 'rm -f "$idx" "$idx.lock"' EXIT
for _ in $(seq 20); do
  parent=$(git rev-parse HEAD)
  if [ -n "$base" ] && [ ${#files[@]} -gt 0 ] && ! git diff --quiet "$base" "$parent" -- "${files[@]}"; then
    echo "refused: these changed on main since $base, merge them first:" >&2
    git diff --name-only "$base" "$parent" -- "${files[@]}" >&2; exit 1
  fi
  rm -f "$idx"; GIT_INDEX_FILE=$idx git read-tree "$parent"
  [ -z "$patch" ] || GIT_INDEX_FILE=$idx git apply --cached --3way "$patch"
  [ ${#files[@]} -eq 0 ] || GIT_INDEX_FILE=$idx git add -A -- "${files[@]}"
  # a conflict marker inside a template string passes both tsc and the tests
  if GIT_INDEX_FILE=$idx git diff --cached -U0 "$parent" | grep -nE '^\+(<<<<<<<|>>>>>>>) '; then
    echo 'refused: conflict markers' >&2; exit 1
  fi
  tree=$(GIT_INDEX_FILE=$idx git write-tree)
  [ "$tree" != "$(git rev-parse "$parent^{tree}")" ] || { echo 'nothing to commit' >&2; exit 1; }
  new=$(git commit-tree "$tree" -p "$parent" -F "$msg")
  # moves HEAD only if nobody else has moved it since we read it; otherwise rebuild on the new HEAD
  if git update-ref -m "commit: $(head -1 "$msg")" HEAD "$new" "$parent" 2>/dev/null; then
    mapfile -t changed < <(git diff --name-only "$parent" "$new")
    git reset -q -- "${changed[@]}" || true
    git show --stat --format='%h %s' "$new"
    exit 0
  fi
  sleep 0.$((RANDOM % 5))
done
echo 'HEAD kept moving, try again' >&2; exit 1
