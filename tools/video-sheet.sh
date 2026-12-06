#!/bin/bash
# Раскадровка видео: длительность, размер кадра и лист из 12 кадров.
#   tools/video-sheet.sh <video> <out-dir>
set -euo pipefail
IN="$1"; OUT="${2:-.}"; mkdir -p "$OUT"
BASE="$(basename "${IN%.*}")"
DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$IN")
ffprobe -v error -select_streams v:0 -show_entries stream=width,height,r_frame_rate,codec_name -of default=nw=1 "$IN" > "$OUT/$BASE.info.txt"
echo "duration=$DUR" >> "$OUT/$BASE.info.txt"
STEP=$(python3 -c "print(max(float('$DUR')/12, 0.05))")
ffmpeg -v error -y -i "$IN" -vf "fps=1/$STEP,scale=480:-2,tile=4x3" -frames:v 1 "$OUT/$BASE.sheet.png"
cat "$OUT/$BASE.info.txt"; echo "sheet: $OUT/$BASE.sheet.png (кадр каждые ${STEP}s)"
