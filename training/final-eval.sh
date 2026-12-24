#!/usr/bin/env bash
# final-eval.sh [results folder]
# Asks the stock and the tuned model the same locked questions, with low reasoning effort, and compares them.
# Needs one running server that serves both, so that the engine is the same (see README, step 5).
#   GLIMMER_URL      server address, default http://127.0.0.1:8217
#   GLIMMER_API_KEY  or GLIMMER_API_KEY_FILE
#   STOCK_MODEL, TUNED_MODEL   their names on that server
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
results=${1:-results}
stock=${STOCK_MODEL:-muse-glimmer-1.5-30b-nvfp4} tuned=${TUNED_MODEL:-tuned}
export GLIMMER_URL=${GLIMMER_URL:-http://127.0.0.1:8217}

if pgrep -f 'train[a-z_0-9-]*\.py .*--data' >/dev/null; then
    echo "training is still running" >&2
    exit 1
fi
(cd "$here/locked" && sha256sum --check --quiet final.sha256)
curl -sf "$GLIMMER_URL/health" >/dev/null || { echo "no server at $GLIMMER_URL" >&2; exit 2; }

mkdir -p "$results"
for set in final-multi final-hard; do
    for side in tuned stock; do
        echo "### $set $side $(date +%T)"
        GLIMMER_MODEL=${!side} python3 "$here/evaluate.py" "$here/locked/$set.jsonl" "$results/$set-$side.json" |
            sed -n 1,5p
    done
done
python3 "$here/compare.py" --pool \
    "$results"/final-multi-{stock,tuned}.json "$results"/final-hard-{stock,tuned}.json
