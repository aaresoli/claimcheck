#!/usr/bin/env python3
"""Asks a served small model the questions, and scores the answers exactly like the 30B runs (../evaluate.py).

    python small/evaluate.py <data.jsonl> <out.json> --model tuned|stock --mode tuned|think|direct [--parallel 8]

Writes the scored answers to <out.json>, and time, tokens and failures to <out.meta.json>. A cut-off or unreadable
answer is the model's own failure and counts as wrong. A failed call is not: it ends the run, and nothing is saved.
The server's key comes from GLIMMER_API_KEY or GLIMMER_API_KEY_FILE.
"""

import argparse
import json
import pathlib
import statistics
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))  # first, so that "evaluate" is ../evaluate.py

import llm  # noqa: E402
from evaluate import messages, report, score  # noqa: E402

SAMPLING = {  # the publisher's settings for the untrained model; the tuned model answers greedily
    "tuned": dict(temperature=0),
    "think": dict(temperature=0.6, top_p=0.95, top_k=20, seed=3407),
    "direct": dict(temperature=0.7, top_p=0.8, top_k=20, seed=3407),
}


def read_answer(content, finish_reason):
    """(links, error) from the model's text. Without a readable answer there are no links, so every statement
    counts as "not_covered"."""
    text = (content or "").split("</think>")[-1]
    try:
        links = llm.parse(text)["links"]
    except Exception:
        return [], "cut off" if finish_reason == "length" else "unreadable answer"
    return links if isinstance(links, list) else [], None


def ask(url, row, model, mode, max_tokens):
    """(scored statements, token usage, seconds, error)"""
    llm.cool()
    body = dict(
        model=model,
        messages=messages(row),
        max_tokens=max_tokens,
        chat_template_kwargs={"enable_thinking": mode != "direct"},
        **SAMPLING[mode],
    )
    headers = {"Content-Type": "application/json", "Authorization": "Bearer " + llm.api_key()}
    request = urllib.request.Request(url + "/v1/chat/completions", json.dumps(body).encode(), headers)
    start = time.time()
    with urllib.request.urlopen(request, timeout=900) as f:
        reply = json.load(f)
    choice = reply["choices"][0]
    links, error = read_answer(choice["message"].get("content"), choice["finish_reason"])
    return score(row, links), reply["usage"], time.time() - start, error


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("data", help="questions, JSON lines")
    ap.add_argument("out", type=pathlib.Path, help="where to save the scored answers")
    ap.add_argument("--model", required=True, help="the model's name on the server")
    ap.add_argument("--mode", choices=SAMPLING, required=True)
    ap.add_argument("--url", default="http://127.0.0.1:8218")
    ap.add_argument("--parallel", type=int, default=8)
    ap.add_argument("--max-tokens", type=int, default=8192)
    ap.add_argument("--limit", type=int, help="only the first rows")
    a = ap.parse_args()
    with open(a.data) as f:
        rows = [json.loads(line) for line in f][: a.limit]
    start = time.time()
    with ThreadPoolExecutor(a.parallel) as pool:
        got = list(pool.map(lambda row: ask(a.url, row, a.model, a.mode, a.max_tokens), rows))
    wall = time.time() - start
    errors = [error for *_, error in got if error]
    meta = dict(
        model=a.model,
        mode=a.mode,
        parallel=a.parallel,
        prompts=len(rows),
        wall=round(wall, 1),
        median_seconds=round(statistics.median(seconds for _, _, seconds, _ in got), 2),
        tokens_in=sum(usage["prompt_tokens"] for _, usage, _, _ in got),
        tokens_out=sum(usage["completion_tokens"] for _, usage, _, _ in got),
        failed_calls=0,  # a failed call raises, so a saved file has none; ../compare.py looks for this
        cut_off=errors.count("cut off"),
        unreadable=errors.count("unreadable answer"),
    )
    results = [x for scored, *_ in got for x in scored]
    print(json.dumps(meta))
    report(results)
    with open(a.out, "w") as f:
        json.dump(results, f, indent=0)
    with open(a.out.with_suffix(".meta.json"), "w") as f:
        json.dump(meta, f)


if __name__ == "__main__":
    main()
