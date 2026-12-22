#!/usr/bin/env bash
# Cuts the raw recordings of the war calls (docs/design/war-calls.md) into small mono MP3s for the game.
#   tools/warcalls/bank.sh <folder with v/ (VCSL and VSCO 2 CE) and dl/ (OpenGameArt)>
# name | source | start | seconds | fade out | bit rate. Every source is CC0: docs/research/assets.md
set -euo pipefail
src=$(cd "$1" && pwd); out=$(cd "$(dirname "$0")/../../public/assets/warcalls" && pwd); rm -f "$out"/*.mp3
g=x_goblins_0/goblins m=x_monster-sounds-volume-2/Monster-Sounds-Volume-2 c=x_80-CC0-creature-sfx-2
while IFS='|' read -r n f s d q b; do
  p="$src/v/$f"; [ -e "$p" ] || p="$src/dl/$f"
  gain=$(ffmpeg -v info -ss "$s" -t "$d" -i "$p" -af volumedetect -f null - 2>&1 </dev/null | sed -n 's/.*max_volume: \(.*\) dB/\1/p' | awk '{print -1.5-$1}')
  ffmpeg -v error -y -ss "$s" -t "$d" -i "$p" -af "aformat=channel_layouts=mono,volume=${gain}dB,afade=t=out:st=$(awk "BEGIN{print $d-$q}"):d=$q" -ac 1 -ar 32000 -c:a libmp3lame -b:a "$b" -map_metadata -1 "$out/$n.mp3" </dev/null
done <<LIST
drum|BDrumNew_hit_v7_rr1_Sum.wav|0|2.2|1.4|48k
great|bassdrum_hit_ff.wav|0|4|2.6|48k
hide|HDrumL_Hit_v3_rr2_Sum.wav|0|1.4|0.9|48k
slap|HDrumL_HitMuted_v3_rr1_Sum.wav|0|0.8|0.5|64k
pot|HDrumS_HitMuted_v3_rr1_Sum.wav|0|0.6|0.3|64k
log|LogDrumHi_MedM_v3_rr1_Sum.wav|0|0.9|0.5|48k
gong|gong_fff.wav|0|6|3.5|64k
anvil|Anvil_Hit3_v3_rr1_Mid.wav|0|1.5|0.8|64k
brake|BrakeDrum1_Hammer_v3_rr1_Mid.wav|0|1.4|0.8|64k
clash|cymbal_crash1_short1.wav|0|1.2|0.7|64k
tuba|Tuba3_sus_D#1_v3_rr1_Mid.wav|0|2.9|0.4|48k
bone|tenortbn_sus_D2_v3_1.wav|0|4.5|0.3|64k
horn|MOHorn_sus_D2_v4_1.wav|0|4.5|0.3|64k
low|MOHorn_sus_A0_v1_1.wav|0|4|0.3|48k
didge|Didgeridoo1_Phrase1_Main.wav|0|5|0.3|64k
bark|Didgeridoo1_Bark1_Main_rr3.wav|0|0.55|0.1|64k
rattle|LShaker_Hit_rr1_Mid.wav|0|1|0.4|64k
shake|LShaker_Shake1D_rr2_Mid.wav|0|1|0.3|64k
jaw|vibraslap_rr1.wav|0|2.4|0.8|64k
whis1|x_chant/chant7.wav|0.2|4.6|0.4|64k
whis2|x_chant/chant8.wav|0.1|4|0.4|64k
mutter|x_chant/chant5.wav|0|3.6|0.4|64k
grind|Ratchet1_Slow_rr1_Mid.wav|0|3|0.2|64k
gob1|$g/goblin-3.wav|0|1|0.05|64k
gob2|$g/goblin-9.wav|0|0.6|0.05|64k
gob3|$g/goblin-7.wav|0|0.4|0.05|64k
gob4|$g/goblin-15.wav|0|0.6|0.05|64k
gob5|$g/goblin-14.wav|0|0.4|0.05|64k
gob6|$g/goblin-12.wav|0|0.8|0.05|64k
bat1|x_bat/ogg/bat_01.ogg|0|1.4|0.1|64k
bat2|x_bat/ogg/bat_02.ogg|0|1.7|0.1|64k
bat3|x_bat/ogg/bat_03.ogg|0|1.4|0.1|64k
grunt1|$m/monster-16.wav|0|0.6|0.05|64k
grunt2|$m/Monster-4.wav|0|0.5|0.05|64k
grunt3|$m/monster-10.wav|0|0.4|0.05|64k
grunt4|$c/monster_10.ogg|0|0.55|0.05|64k
troll1|troll-roars_0.ogg|1.7|1.4|0.1|64k
troll2|troll-roars_0.ogg|3.5|1.5|0.1|64k
troll3|troll-roars_0.ogg|7|2|0.1|64k
roar|monster_roar.wav|0|5.5|1|64k
bone1|x_bones_rattle/1.ogg|0|0.2|0.02|64k
bone2|x_bones_rattle/2.ogg|0|0.2|0.02|64k
bone3|x_bones_rattle/6.ogg|0|0.3|0.02|64k
LIST
du -cb "$out"/*.mp3 | tail -1
