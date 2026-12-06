#!/bin/bash
# Раскадровка видео: длительность, размер кадра и лист кадров с временем на каждом.
#   tools/video-sheet.sh <video> <out-dir> [кадров: 12 или 24]
set -euo pipefail
IN="$1"; OUT="${2:-.}"; mkdir -p "$OUT"
N="${3:-12}"; ROWS=$(( (N + 3) / 4 ))
BASE="$(basename "${IN%.*}")"
DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$IN")
ffprobe -v error -select_streams v:0 -show_entries stream=width,height,r_frame_rate,codec_name -of default=nw=1 "$IN" > "$OUT/$BASE.info.txt"
echo "duration=$DUR" >> "$OUT/$BASE.info.txt"
STEP=$(python3 -c "print(max(float('$DUR')/$N, 0.05))")
ffmpeg -v error -y -i "$IN" -vf "fps=1/$STEP,scale=480:-2,drawtext=text='%{pts\\:hms}':x=6:y=6:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.6,tile=4x$ROWS" -frames:v 1 "$OUT/$BASE.sheet.png"
cat "$OUT/$BASE.info.txt"; echo "sheet: $OUT/$BASE.sheet.png (кадр каждые ${STEP}s)"
