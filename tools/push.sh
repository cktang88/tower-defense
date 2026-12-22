#!/usr/bin/env bash
# Push your commits to main without undoing anybody's work:  tools/push.sh [--list]
# Fetches, rebases onto origin/main, then refuses if a file would go back to how it was in one of main's last 60 commits.
# That is what a commit made from an old tree looks like. --list only shows what would be pushed.
# A revert you mean: REVERT="path another/path" tools/push.sh
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
for _ in 1 2 3 4; do
  git fetch -q origin main
  git rebase -q origin/main || { git rebase --abort; echo 'refused: your commits clash with main, merge by hand' >&2; exit 1; }
  main=$(git rev-parse origin/main); [ "$main" != "$(git rev-parse HEAD)" ] || { echo 'nothing to push'; exit 0; }
  echo "from $PWD:"; git log --format='  %h %s' "$main..HEAD"; git diff --stat "$main" HEAD | sed 's/^/ /'
  bad=()
  while read -r f; do
    now=$(git rev-parse -q --verify "HEAD:$f" || echo gone)
    [[ " ${REVERT:-} " != *" $f "* ]] || continue
    for c in $(git log -n 60 --format=%H "$main" -- "$f" | head -8); do
      old=$(git rev-parse -q --verify "$c^:$f" || echo gone)
      if [ "$now" = "$old" ]; then bad+=("$f (undoes $(git log -1 --format='%h %s' "$c" | cut -c1-70))"); break; fi
    done
  done < <(git diff --name-only --no-renames "$main" HEAD)
  if [ ${#bad[@]} -gt 0 ]; then printf 'refused: these files would go back to an older version of main:\n' >&2; printf '  %s\n' "${bad[@]}" >&2; exit 1; fi
  [ "${1:-}" != --list ] || exit 0
  git push -q origin HEAD:main 2>/dev/null && { echo "pushed $(git rev-parse --short HEAD)"; exit 0; }
  sleep 1 # main moved meanwhile
done
echo 'main kept moving, try again' >&2; exit 1
