#!/usr/bin/env bash
# Turn the film's clips into the scroll-scrubbed frame sequence the site plays.
#
# Usage: npm run frames -- clip1.mp4 clip2.mp4 clip3.mp4 [frames_per_clip]
#
# The three clips are joined end to end: clip 1 ends on scene 2, clip 2 ends on
# scene 3, clip 3 ends on scene 4. Writes public/media/film/{lg,sm}/f_0001.webp ...
# and manifest.json. Fails loudly: any missing tool, missing input or short
# output stops the script before the manifest is written.
set -euo pipefail

[ "$#" -ge 3 ] || { echo "ERROR: give three clips: npm run frames -- a.mp4 b.mp4 c.mp4 [frames_per_clip]" >&2; exit 1; }
CLIPS=("$1" "$2" "$3")
PER="${4:-44}"
OUT="public/media/film"
# Size and quality of the frames. Lower numbers mean a smaller download.
LG_W="${LG_W:-1440}"; LG_Q="${LG_Q:-54}"
SM_W="${SM_W:-800}";  SM_Q="${SM_Q:-48}"

command -v ffmpeg >/dev/null || { echo "ERROR: ffmpeg is not installed" >&2; exit 1; }
command -v ffprobe >/dev/null || { echo "ERROR: ffprobe is not installed" >&2; exit 1; }
for c in "${CLIPS[@]}"; do
  [ -f "$c" ] || { echo "ERROR: file not found: $c" >&2; exit 1; }
done

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
rm -rf "$OUT"
mkdir -p "$OUT/lg" "$OUT/sm"

N=0
KEYS="0"
for i in 0 1 2; do
  SRC="${CLIPS[$i]}"
  DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$SRC")
  FPS=$(awk -v c="$PER" -v d="$DUR" 'BEGIN { printf "%.5f", c / d }')
  mkdir -p "$TMP/$i"
  ffmpeg -v error -y -i "$SRC" -vf "fps=${FPS}" -frames:v "$PER" "$TMP/$i/%04d.png"
  GOT=$(ls "$TMP/$i" | wc -l | tr -d ' ')
  [ "$GOT" -ge $((PER - 2)) ] || { echo "ERROR: $SRC gave $GOT frames, expected about $PER" >&2; exit 1; }
  for f in "$TMP/$i"/*.png; do
    N=$((N + 1))
    NAME=$(printf 'f_%04d.webp' "$N")
    # A touch of sharpening after scaling keeps 720p clips crisp at full screen.
    ffmpeg -v error -y -i "$f" -vf "scale=${LG_W}:-2:flags=lanczos,unsharp=5:5:0.5" -c:v libwebp -quality "$LG_Q" -compression_level 6 "$OUT/lg/$NAME"
    ffmpeg -v error -y -i "$f" -vf "scale=${SM_W}:-2:flags=lanczos" -c:v libwebp -quality "$SM_Q" -compression_level 6 "$OUT/sm/$NAME"
  done
  KEYS="$KEYS, $((N - 1))"
done

LG=$(ls "$OUT/lg" | wc -l | tr -d ' ')
SM=$(ls "$OUT/sm" | wc -l | tr -d ' ')
[ "$LG" -eq "$N" ] && [ "$SM" -eq "$N" ] || { echo "ERROR: wrote lg=$LG sm=$SM, expected $N each" >&2; exit 1; }

# Sample the closing sky colour (top-left of the last frame) so the page below the film matches it.
LAST=$(printf '%s/lg/f_%04d.webp' "$OUT" "$N")
NIGHT=$(ffmpeg -v error -i "$LAST" -vf "crop=32:32:16:16,scale=1:1" -f rawvideo -pix_fmt rgb24 - \
  | od -An -tu1 | awk '{ printf "#%02x%02x%02x", $1, $2, $3 }')
[ "${#NIGHT}" -eq 7 ] || { echo "ERROR: could not sample the closing sky colour" >&2; exit 1; }

printf '{ "count": %s, "keys": [%s], "night": "%s" }\n' "$N" "$KEYS" "$NIGHT" > "$OUT/manifest.json"
echo "Wrote $N frames (lg + sm). Scene frames: $KEYS. Closing sky: $NIGHT"
du -sh "$OUT/lg" "$OUT/sm"
