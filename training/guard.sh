#!/usr/bin/env bash
# guard.sh "<command that stops your GPU jobs>"
# Logs free memory and GPU heat every 5 seconds. Near a limit it runs the stop command.
# Run it beside training and serving. It ends when the file guard-off exists in the current folder.
#   MIN_GIB (default 40)  stop below this much available memory
#   MAX_C   (default 85)  stop at this GPU temperature
#   GUARD_LOG (default guard.log)
set -u
stop_command=${1:?give the command that stops your GPU jobs}
min_gib=${MIN_GIB:-40} max_c=${MAX_C:-85} log=${GUARD_LOG:-guard.log}

while [[ ! -f guard-off ]]; do
    available=$(awk '/^MemAvailable/ {print int($2 / 1048576)}' /proc/meminfo)
    heat=$(nvidia-smi --query-gpu=temperature.gpu --format=csv,noheader 2>/dev/null || echo 0)
    echo "$(date +%T) avail=${available}GiB gpu=${heat}C" >>"$log"
    if ((available < min_gib || ${heat:-0} >= max_c)); then
        echo "$(date +%T) !!! LIMIT avail=${available} gpu=${heat}: stopping GPU jobs" >>"$log"
        bash -c "$stop_command" >>"$log" 2>&1
    fi
    sleep 5
done
