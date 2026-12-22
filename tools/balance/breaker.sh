#!/bin/bash
# Which runes are best per weapon: 45 cases, nine weapons x (one boss, a swarm; fire, arcane) plus a mixed crowd with fire.
# tools/balance/breaker.sh A|B out-folder [jobs at once]   A: slots, Volley and Longshot switches; B: every rune and element switch too
export SLOTS=1 VOLLEY=1 LONGSHOT=1; O=${2:?folder}; mkdir -p "$O"
[ "$1" = B ] && for k in CONDUCTOR DETONATOR FRACTURE RICOCHET MITOSIS RESONANCE RAMJET CATALYST SEEKER HALO SEAR BRITTLE GAP RANSOM CRUSH; do export $k=1; done
for c in "fire boss" "arcane boss" "fire swarm" "arcane swarm" "fire mixed"; do for d in bolt cannon beam arc nova mine summon meteor harpoon; do echo "$d $c"; done; done |
xargs -P ${3:-3} -L1 bash -c 'timeout 900 node --import tsx tools/balance/breaker.mts $1 $3 $2 6 3 '"$O"'/$1-$2-$3.json > '"$O"'/$1-$2-$3.txt 2>&1 || echo "failed: $1 $2 $3"' _
