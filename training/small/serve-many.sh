#!/usr/bin/env bash
# serve-many.sh <model dir> <name=adapter dir>...   One base model on port 8218 with several adapters, so they can be compared
# without a restart. The base is called "stock". Needs VLLM_KEY_FILE, a file with a key for the local server.
set -euo pipefail
model=$(realpath "$1"); shift; cache=${CACHE:-$PWD/cache}; mkdir -p "$cache"
image=vllm/vllm-openai@sha256:2f03ea8b4f2fa5157fb1dbfeb15a3e9aee3714a425c9718e1c197fd8d7f07536
avail() { awk '/^MemAvailable:/ {print int($2/1048576)}' /proc/meminfo; }
[ "$(avail)" -ge 64 ] || { echo "refusing to start: $(avail) GiB available"; exit 1; }
[ -z "$(nvidia-smi --query-compute-apps=pid --format=csv,noheader)" ] || { echo "refusing to start: the GPU is in use"; exit 1; }
mounts=(); mods=()
for x in "$@"; do mounts+=(--mount "type=bind,source=$(realpath "${x#*=}"),target=/adapters/${x%%=*},readonly"); mods+=("${x%%=*}=/adapters/${x%%=*}"); done
args=(); [ ${#mods[@]} -gt 0 ] && args=(--enable-lora --max-lora-rank "${RANK:-16}" --max-loras ${#mods[@]} --lora-modules "${mods[@]}")
export VLLM_API_KEY; VLLM_API_KEY=$(< "$VLLM_KEY_FILE")
id=$(docker run --detach --rm --pull never --name claim-matching-small --init --gpus all --network host --memory 48g --memory-swap 48g --cpus 12 \
  --pids-limit 1024 --shm-size 4g --cap-drop ALL --security-opt no-new-privileges --user "$(id -u):$(id -g)" --log-opt max-size=10m --log-opt max-file=2 \
  --mount "type=bind,source=$model,target=/model,readonly" --mount "type=bind,source=$cache,target=/cache" "${mounts[@]}" \
  -e HOME=/cache -e XDG_CACHE_HOME=/cache -e VLLM_CACHE_ROOT=/cache/vllm -e VLLM_API_KEY -e HF_HUB_OFFLINE=1 -e TRANSFORMERS_OFFLINE=1 \
  -e VLLM_NO_USAGE_STATS=1 --entrypoint vllm "$image" serve /model --served-model-name stock --host 127.0.0.1 --port 8218 --dtype bfloat16 \
  --gpu-memory-utilization 0.35 --kv-cache-memory-bytes 17179869184 --max-model-len 32768 --max-num-seqs 32 --enable-prefix-caching \
  --reasoning-parser qwen3 "${args[@]}")
unset VLLM_API_KEY; trap 'docker stop --time 10 "$id" >/dev/null 2>&1 || true' EXIT; trap 'exit 0' TERM INT
docker logs --follow "$id" & logs=$!
while kill -0 $logs 2>/dev/null; do [ "$(avail)" -ge 30 ] || { echo "stopping: $(avail) GiB available"; exit 1; }; sleep 4; done; exit 1
