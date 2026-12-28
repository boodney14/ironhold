#!/bin/bash
# Measures every flac in a folder: length, loudness, peak, silent gaps; draws spectrogram + waveform.
# bash tools/checkmusic.sh DIR OUTDIR
D=${1:?dir}; O=${2:?outdir}; mkdir -p "$O"
for f in "$D"/*.flac; do
  n=$(basename "$f" .flac)
  ( d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f")
    l=$(ffmpeg -hide_banner -nostats -i "$f" -af ebur128=peak=true -f null - 2>&1 | grep -E "^ +(I|LRA|Peak):" | tr -s ' \n' ' ')
    s=$(ffmpeg -hide_banner -nostats -i "$f" -af silencedetect=noise=-50dB:d=0.7 -f null - 2>&1 | grep -c "silence_start")
    ffmpeg -v error -y -i "$f" -filter_complex "[0]showspectrumpic=s=900x200:legend=0:scale=log:fscale=log[a];[0]showwavespic=s=900x80:split_channels=0[b];[a][b]vstack" "$O/$n.png"
    echo "$n len=$d $l gaps=$s" ) &
done; wait
