#!/bin/bash
# Runs the browser QA parts side by side on an own server. bash tools/qa-all.sh OUTDIR
R=$(cd "$(dirname "$0")/.." && pwd); O=${1:?outdir}; mkdir -p "$O"
node "$R/tools/serve.js" "$R" 8798 & SRV=$!
sleep 1; export BASE=http://127.0.0.1:8798/; P=()
for q in switch loop layout stuck; do OUT="$O/mus-" timeout 90 node "$R/tools/music-qa.js" $q > "$O/music-$q.log" 2>&1 & P+=($!); done
for q in play layout audio; do OUT="$O/hero-$q-" timeout 170 node "$R/tools/heroes-qa.js" $q > "$O/heroes-$q.log" 2>&1 & P+=($!); done
wait "${P[@]}"; kill $SRV
for f in "$O"/*.log; do echo "$(basename "$f") ok=$(grep -c '^  ok ' "$f") fail=$(grep -c FAIL "$f") $(tail -1 "$f" | cut -c1-80)"; grep 'FAIL ' "$f" | cut -c1-400 | head -5; done
