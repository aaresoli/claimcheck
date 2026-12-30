#!/usr/bin/env python3
"""mine.py <rows.jsonl> <pairs.jsonl> [--samples 2]   Ask the tuned model new generated questions and keep the steps it gets wrong.

The model works through the statements one line at a time. For each line whose verdict differs from the label, this writes a pair:
the prompt, the model's own lines before it, its wrong line (rejected) and the line that code wrote (chosen). dpo.py trains on them.
The server is the one started by serve.sh; the key comes from GLIMMER_API_KEY or GLIMMER_API_KEY_FILE.
"""

import argparse
import collections
import json
import pathlib
import re
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

import llm  # noqa: E402
from evaluate import messages  # noqa: E402

URL = "http://127.0.0.1:8218/v1/chat/completions"
LINE = re.compile(r"^(\d+)\. (.*) -> (same|conflicts|not_covered)\b ?([F\d,]*)$")


def think(row, temperature, seed):
    """The worked steps the model writes, or None when the call fails or is cut off."""
    llm.cool()
    body = dict(model="tuned", messages=messages(row), max_tokens=2500, temperature=temperature, seed=seed)
    headers = {"Content-Type": "application/json", "Authorization": "Bearer " + llm.api_key()}
    try:
        with urllib.request.urlopen(urllib.request.Request(URL, json.dumps(body).encode(), headers), timeout=900) as f:
            choice = json.load(f)["choices"][0]
    except OSError:
        return None
    if choice["finish_reason"] != "stop":
        return None
    m = choice["message"]
    return m.get("reasoning") or m.get("reasoning_content") or (m.get("content") or "").split("</think>")[0]


def pairs(row, text):
    """The wrong steps of one answer. A step is only used when all lines before it could be read."""
    out, before = [], ""
    for i, line in enumerate(text.strip().removeprefix("<think>").strip().split("\n")):
        m = LINE.match(line.strip())
        if not m or i >= len(row["statements"]) or int(m[1]) != i + 1:
            break
        s = row["statements"][i]
        keys = {k for k in m[4].split(",") if k}
        wrong = m[3] != s["relation"] or (m[3] == "same" and s["keys"] and not keys & set(s["keys"]))
        if wrong:
            out.append(dict(row=row["id"], n=i, type=s["type"], gold=s["relation"], said=m[3], before=before,
                            chosen=f"{i + 1}. {s['work']}\n", rejected=line.strip() + "\n"))  # fmt: skip
        before += line.strip() + "\n"
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("rows")
    ap.add_argument("out")
    ap.add_argument("--samples", type=int, default=2, help="the first answer is greedy, the others at temperature 0.8")
    a = ap.parse_args()
    rows = [json.loads(line) for line in open(a.rows)]
    jobs = [(row, 0.8 * (k > 0), k) for k in range(a.samples) for row in rows]
    with ThreadPoolExecutor(32) as pool:
        texts = list(pool.map(lambda j: think(*j), jobs))
    seen, out, steps = set(), [], 0
    for (row, *_), text in zip(jobs, texts):
        steps += len(row["statements"]) if text else 0
        for p in pairs(row, text or ""):
            if (p["row"], p["n"], p["said"]) not in seen:
                seen.add((p["row"], p["n"], p["said"]))
                out.append({**p, "prompt": messages(row)})
    with open(a.out, "w") as f:
        f.write("".join(json.dumps(p, ensure_ascii=False) + "\n" for p in out))
    print(f"{texts.count(None)} of {len(jobs)} calls gave nothing; {len(out)} different wrong steps in {steps} steps")
    print(collections.Counter(f"{p['gold']} called {p['said']}" for p in out).most_common())
    print(collections.Counter(p["type"].split(".")[-1] for p in out).most_common(12))


if __name__ == "__main__":
    main()
