#!/usr/bin/env bash
# eval-all.sh <short name> <model folder> <adapter folder> [project claims.jsonl]
# Serves one small model and asks it all questions: tuned 8 at a time, timed like the 30B model; stock 32 at a time.
# Results go to small/results, or to $RESULTS. The project claims are not in this repository, so they are optional.
#   GLIMMER_API_KEY, or GLIMMER_API_KEY_FILE   any key; the server started here will ask for it
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
name=$1 model=$2 adapter=$3 project=${4:-}
results=${RESULTS:-$here/results} url=http://127.0.0.1:8218
mkdir -p "$results"
(cd "$here/../locked" && sha256sum --check --quiet final.sha256)

"$here/serve.sh" "$model" "$adapter" >"$results/serve-$name.log" 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null && wait "$server" || true' EXIT
for _ in $(seq 120); do
    kill -0 "$server" 2>/dev/null || break
    curl -sf "$url/health" >/dev/null && break
    sleep 2
done
if ! kill -0 "$server" 2>/dev/null || ! curl -sf "$url/health" >/dev/null; then
    echo "SERVE FAILED" >&2
    tail -20 "$results/serve-$name.log" | cut -c1-250 >&2
    exit 2
fi

ask() { # <questions.jsonl> <model on the server> <mode> <how many at a time>
    local set
    set=$(basename "$1" .jsonl)
    echo "### $name $set $3 $(date +%T)"
    python3 "$here/evaluate.py" "$1" "$results/$name-$set-$3.json" --url "$url" \
        --model "$2" --mode "$3" --parallel "$4" | sed -n 1,5p
}

# one short call first, so that loading the adapter is not part of the timing
key=${GLIMMER_API_KEY:-}
[[ -z ${GLIMMER_API_KEY_FILE:-} ]] || key=$(<"$GLIMMER_API_KEY_FILE")
curl -s -o /dev/null "$url/v1/chat/completions" -H @- -H 'Content-Type: application/json' \
    -d '{"model":"tuned","messages":[{"role":"user","content":"hi"}],"max_tokens":5}' <<<"Authorization: Bearer $key" || true

locked=("$here/../locked/final-multi.jsonl" "$here/../locked/final-hard.jsonl")
for set in "${locked[@]}"; do ask "$set" tuned tuned 8; done
for set in "${locked[@]}"; do ask "$set" stock direct 32; done
for set in "${locked[@]}"; do ask "$set" stock think 32; done
if [[ -n $project ]]; then
    ask "$project" tuned tuned 8
    ask "$project" stock direct 32
fi
echo "finished $name $(date +%T)"
