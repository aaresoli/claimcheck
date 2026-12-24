"""Calls to a local OpenAI-compatible server that runs the model, with a pause when the GPU gets warm.

GLIMMER_URL      server address, default http://127.0.0.1:8215
GLIMMER_MODEL    model name on that server
GLIMMER_API_KEY  the server's key, or GLIMMER_API_KEY_FILE for a file that holds it
"""

import json
import os
import pathlib
import re
import subprocess
import threading
import time
import urllib.request

URL = os.environ.get("GLIMMER_URL", "http://127.0.0.1:8215") + "/v1/chat/completions"
MODEL = os.environ.get("GLIMMER_MODEL", "muse-glimmer-1.5-30b-nvfp4")
WARM, COOL = 77, 66  # pause at WARM, go on at COOL (degrees C)
_lock = threading.Lock()
_last = [0.0]


def api_key():
    path = os.environ.get("GLIMMER_API_KEY_FILE")
    return pathlib.Path(path).read_text().strip() if path else os.environ.get("GLIMMER_API_KEY", "")


def temperature():
    r = subprocess.run(
        ["nvidia-smi", "--query-gpu=temperature.gpu", "--format=csv,noheader"],
        capture_output=True,
        text=True,
        timeout=10,
    )
    return int(r.stdout.strip() or 0)


def cool():
    with _lock:
        if time.time() - _last[0] < 3:
            return
        if temperature() >= WARM:
            while temperature() > COOL:
                time.sleep(3)
        _last[0] = time.time()


def ask(messages, effort="low", max_tokens=4000, temperature=1.0):
    """Returns (answer text, token usage, finish reason)."""
    cool()
    body = dict(
        model=MODEL,
        messages=messages,
        temperature=temperature,
        max_completion_tokens=max_tokens,
        reasoning_effort=effort,
    )
    if temperature:
        body.update(top_p=0.95, top_k=64)
    headers = {"Content-Type": "application/json", "Authorization": "Bearer " + api_key()}
    with urllib.request.urlopen(urllib.request.Request(URL, json.dumps(body).encode(), headers), timeout=600) as f:
        d = json.load(f)
    return d["choices"][0]["message"].get("content") or "", d["usage"], d["choices"][0]["finish_reason"]


def parse(text):
    """The JSON object inside the answer."""
    return json.loads(re.search(r"\{.*\}", text, re.S).group(0), strict=False)
