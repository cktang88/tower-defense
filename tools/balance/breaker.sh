#!/bin/bash
# Which runes are best per weapon: 45 cases, nine weapons x (one boss, a swarm; fire, arcane) plus a mixed crowd with fire.
# tools/balance/breaker.sh 0|A|B|2 out-folder [jobs at once]   0: every switch off; A: slots, Volley and Longshot switches; B: every rune and element switch too; 2: RUNES2, the whole package
# DIST=0.667 fights at two thirds of each weapon's range instead of 7 m away; ONLY='boss|arc' runs the cases that match; TEAM=1 adds a boss with three neighbours
# OFF='LONGSHOT CATALYST' leaves switches out (not with 2); WALK=1 lets the swarm and the boss walk past the tower instead of standing. The RESCORE pass measures each set's paths; the search takes them from paper
O=${2:?folder}; mkdir -p "$O"
[ "$1" = 2 ] && export RUNES2=1
[ "$1" = 0 ] || [ "$1" = 2 ] || export SLOTS=1 VOLLEY=1 LONGSHOT=1
[ "$1" = B ] && for k in CONDUCTOR DETONATOR FRACTURE RICOCHET MITOSIS RESONANCE RAMJET CATALYST SEEKER HALO SEAR BRITTLE GAP RANSOM CRUSH; do export $k=1; done
for k in $OFF; do unset $k; done
for c in "fire mixed" "fire swarm" "arcane swarm" "fire boss" "arcane boss" ${TEAM:+"fire team"}; do for d in bolt cannon beam arc nova mine summon meteor harpoon; do echo "$d $c"; done; done | grep -E "${ONLY:-.}" |
xargs -P ${3:-3} -L1 bash -c 'timeout 900 node --import tsx tools/balance/breaker.mts $1 $3 $2 6 3 '"$O"'/$1-$2-$3.json > '"$O"'/$1-$2-$3.txt 2>&1 || echo "failed: $1 $2 $3"' _
