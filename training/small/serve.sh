#!/usr/bin/env bash
# serve.sh <model folder> [adapter folder]
# Serves one small model with vLLM in Docker, on port 8218: "stock", and also "tuned" when an adapter is given.
# Refuses to start without enough free memory or beside another GPU job, and stops when memory runs low.
#   GLIMMER_API_KEY, or GLIMMER_API_KEY_FILE   the key that the server will ask for
#   VLLM_IMAGE   the image, which must already be on the machine
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
model=$(realpath "$1")
image=${VLLM_IMAGE:-vllm/vllm-openai@sha256:3fa8ee935b2797c7268ad98b35cb5a90298dd3a8bfcc73928a982014fe223140}
start_min_gib=64 stop_min_gib=30

available() { awk '/^MemAvailable:/ {print int($2 / 1048576)}' /proc/meminfo; }

(($(available) >= start_min_gib)) || { echo "refusing to start: $(available) GiB available" >&2; exit 1; }
[[ -z $(nvidia-smi --query-compute-apps=pid --format=csv,noheader) ]] ||
    { echo "refusing to start: the GPU is in use" >&2; exit 1; }

mount=() lora=()
if [[ -n ${2:-} ]]; then
    mount=(--mount "type=bind,source=$(realpath "$2"),target=/adapter,readonly")
    lora=(--enable-lora --max-lora-rank 16 --lora-modules tuned=/adapter)
fi
if [[ -n ${GLIMMER_API_KEY_FILE:-} ]]; then VLLM_API_KEY=$(<"$GLIMMER_API_KEY_FILE"); else VLLM_API_KEY=${GLIMMER_API_KEY:-}; fi
[[ -n $VLLM_API_KEY ]] || { echo "set GLIMMER_API_KEY or GLIMMER_API_KEY_FILE" >&2; exit 1; }
export VLLM_API_KEY
mkdir -p "$here/cache"

id=$(
    docker run --detach --rm --pull never --name claimcheck-small --init \
        --gpus all --network host --memory 48g --memory-swap 48g --cpus 12 --pids-limit 1024 --shm-size 4g \
        --cap-drop ALL --security-opt no-new-privileges --user "$(id -u):$(id -g)" \
        --log-opt max-size=10m --log-opt max-file=2 \
        --mount "type=bind,source=$model,target=/model,readonly" \
        --mount "type=bind,source=$here/cache,target=/cache" "${mount[@]}" \
        -e HOME=/cache -e XDG_CACHE_HOME=/cache -e VLLM_CACHE_ROOT=/cache/vllm -e VLLM_API_KEY \
        -e HF_HUB_OFFLINE=1 -e TRANSFORMERS_OFFLINE=1 -e VLLM_NO_USAGE_STATS=1 \
        --entrypoint vllm "$image" serve /model --served-model-name stock \
        --host 127.0.0.1 --port 8218 --dtype bfloat16 \
        --gpu-memory-utilization 0.4 --kv-cache-memory-bytes 25769803776 \
        --max-model-len 32768 --max-num-seqs 32 --enable-prefix-caching --reasoning-parser qwen3 "${lora[@]}"
)
unset VLLM_API_KEY
trap 'docker stop --time 10 "$id" >/dev/null 2>&1 || true' EXIT
trap 'exit 0' TERM INT

docker logs --follow "$id" &
logs=$!
while kill -0 "$logs" 2>/dev/null; do
    (($(available) >= stop_min_gib)) || { echo "stopping: $(available) GiB available" >&2; exit 1; }
    sleep 4
done
exit 1
