#!/bin/bash
# Raw flac -> game mp3: cut the silent tail, one loudness (-16 LUFS, peak -1.5 dB), 44.1 kHz stereo 160 kbit/s.
# bash tools/master-music.sh IN OUT.mp3 "Title" ["Artist"] [bitrate] [dB(t)]
set -e
CUT="silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse"
[ -n "$6" ] && CUT="$CUT,asetpts=N/SR/TB,volume='pow(10,$6/20)':eval=frame"  # lift a quiet opening: dB as a function of t
M=$(ffmpeg -hide_banner -nostats -i "$1" -af "$CUT,loudnorm=I=-16:TP=-1.5:LRA=14:print_format=json" -f null - 2>&1 | tail -30)
v() { echo "$M" | grep "\"$1\"" | grep -oE -- '-?[0-9.]+' | tail -1; }
ffmpeg -v error -y -i "$1" -af "$CUT,loudnorm=I=-16:TP=-1.5:LRA=14:measured_I=$(v input_i):measured_TP=$(v input_tp):measured_LRA=$(v input_lra):measured_thresh=$(v input_thresh):offset=$(v target_offset)" \
  -vn -map_metadata -1 -ar 44100 -ac 2 -b:a "${5:-160k}" -metadata title="$3" -metadata artist="$4" -metadata copyright="CC BY 4.0, https://creatorchords.com" "$2"
echo "$2 $(ffprobe -v error -show_entries format=duration,size -of csv=p=0 "$2") $(ffmpeg -hide_banner -nostats -i "$2" -af ebur128=peak=true -f null - 2>&1 | grep -E '^ +(I|Peak):' | tr -s ' \n' ' ')"
