#!/bin/bash
# Source mp3s (creatorchords.com, Alexander Nakarada, CC BY 4.0) -> sfx/music/<moment>.mp3
# bash tools/build-music.sh SRCDIR     One loudness, silent ends cut, 44.1 kHz stereo 112 kbit/s.
R=$(cd "$(dirname "$0")/.." && pwd); S=${1:?srcdir}; mkdir -p "$R/sfx/music"
one() { bash "$R/tools/master-music.sh" "$S/$1" "$R/sfx/music/$2.mp3" "$3" "Alexander Nakarada" 112k; }
one Kingsfall.mp3 map "Kingsfall" &
one together-we-stand.mp3 build "Together We Stand" &
one the-wandering-king.mp3 battle "The Wandering King" &
one nightmare.mp3 north "Nightmare" &
one unsafe-roads.mp3 boss "Unsafe Roads" &
wait; du -ch "$R"/sfx/music/*.mp3
