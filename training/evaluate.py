#!/usr/bin/env python3
"""evaluate.py <data.jsonl> <out.json> [--effort low]    ask the model every question, score it, save and report
evaluate.py --report <out.json>                       report again on saved results, no model needed

The model gets ClaimCheck's own matching prompt. Its answers are scored against the labels that code wrote.
The server and the model name come from the environment (see llm.py). <out.meta.json> records time, tokens and how many
calls failed; compare.py refuses results with failed calls.
"""

import argparse
import json
import pathlib
import random
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

SYSTEM = pathlib.Path(__file__).with_name("system-prompt-hard.txt").read_text()
RESAMPLES = 2000


def messages(row):
    """The prompt for one row. The trainer uses this too, so training and testing see the same text."""
    statements = "\n".join(
        f'{i}. Statement: "{s["text"]}"\n   Sentence: "{s.get("sentence", s["text"])}"'
        for i, s in enumerate(row["statements"], 1)
    )
    user = (
        f"This email is for: {row['hotel']} ({row['group']}), region {row.get('region', 'US')}. "
        f"Send date: {row.get('send', '2026-11-20')}.\n\n"
        f"Catalog:\n{row['catalog']}\n\n"
        f"Statements 1 to {len(row['statements'])}:\n{statements}\n\n"
        'Reply with JSON only: {"links": [{"n": 1, "keys": ["F12"], "relation": "same"}]}, one entry for every statement.'
    )
    return [{"role": "system", "content": SYSTEM}, {"role": "user", "content": user}]


def score(row, links):
    """One result per statement. A missing or malformed answer counts as "not_covered", and so does one whose
    record keys are not in the catalog. "ok" needs the right relation and an accepted set of records."""
    known = {line.split(".")[0] for line in row["catalog"].split("\n")}
    got = {}
    for link in links:
        try:
            keys = sorted({k.strip().upper() for k in link["keys"]} & known)
            got[int(link["n"])] = (link["relation"] if keys else "not_covered", keys)
        except Exception:
            pass
    out = []
    for i, s in enumerate(row["statements"]):
        relation, keys = got.get(i + 1, ("not_covered", []))
        if relation == "not_covered":
            keys = []
        right = relation == s["relation"]
        out.append(
            dict(
                row=row["id"],
                n=i,
                type=s["type"],
                new_kind=s["new_kind"],
                gold=s["relation"],
                gold_keys=s["keys"],
                pred=relation,
                pred_keys=keys,
                rel_ok=right,
                ok=right and (s["accept"] is None or keys in s["accept"]),
                text=s["text"],
                sentence=s.get("sentence"),
                note=s.get("note"),
                answered=i + 1 in got,
            )
        )
    return out


def resampled_range(groups, resamples, seed=0):
    """95% range of the mean, from drawing whole prompts again with replacement. groups: one list of values per prompt.
    Claims in one prompt share a catalog, so they are not independent; drawing prompts respects that."""
    rng = random.Random(seed)
    means = []
    for _ in range(resamples):
        values = [v for group in rng.choices(groups, k=len(groups)) for v in group]
        means.append(sum(values) / len(values))
    means.sort()
    cut = resamples // 40
    return means[cut], means[resamples - cut - 1]


def share(flags):
    return f"{sum(flags)}/{len(flags)} = {100 * sum(flags) / max(1, len(flags)):.1f}%"


def report(results):
    by_prompt, by_type = defaultdict(list), defaultdict(list)
    for x in results:
        by_prompt[x["row"]].append(x["ok"])
        by_type["changed_value" if x["type"].startswith("changed_") else x["type"]].append(x["ok"])
    low, high = resampled_range(list(by_prompt.values()), RESAMPLES)
    wrong = [x for x in results if x["gold"] != "same"]
    good = [x for x in results if x["gold"] == "same"]
    total = share([x["ok"] for x in results])
    print(f"fully right (relation and record): {total} 95% range {100 * low:.1f}-{100 * high:.1f}")
    print("relation right:", share([x["rel_ok"] for x in results]))
    print("bad claims called 'same' (dangerous):", share([x["pred"] == "same" for x in wrong]))
    print("true claims not called 'same' (false alarm):", share([x["pred"] != "same" for x in good]))
    if any(x["new_kind"] for x in results):
        new = share([x["ok"] for x in results if x["new_kind"]])
        familiar = share([x["ok"] for x in results if not x["new_kind"]])
        print(f"new kinds of facts: {new} | familiar kinds: {familiar}")
    for name, flags in sorted(by_type.items(), key=lambda item: sum(item[1]) / len(item[1])):
        print(f"  {name:22s} {share(flags)}")


def answer(row, effort):
    """Asks once, and once more if the call fails or the answer can't be read.
    Returns (results, tokens out, tokens in, kind of failure, error). The kind matters: an "unreadable" answer is the
    model's own failure and rightly counts as wrong. A "failed" call says nothing about the model."""
    from llm import ask, parse

    for _ in range(2):
        tokens_out = tokens_in = 0
        try:
            text, usage, _finish = ask(messages(row), effort, 16000, 0)
            tokens_out, tokens_in = usage["completion_tokens"], usage["prompt_tokens"]
        except Exception as e:
            kind, error = "failed", repr(e)[:200]
            continue
        try:
            return score(row, parse(text)["links"]), tokens_out, tokens_in, None, None
        except Exception as e:
            kind, error = "unreadable", repr(e)[:200]
    return score(row, []), tokens_out, tokens_in, kind, error


def meta_path(results_path):
    """x.json -> x.meta.json, the record kept beside the results."""
    return pathlib.Path(results_path).with_suffix(".meta.json")


def failed_calls(results_path):
    """How many calls to the server failed, or None for an older file without that record."""
    path = meta_path(results_path)
    return json.loads(path.read_text()).get("failed_calls") if path.exists() else None


def warn_failed(failed, prompts):
    print(
        f"!!! {failed} of {prompts} calls FAILED. Their statements are scored as not_covered, so these are not results."
    )


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("data", nargs="?", help="questions, JSON lines")
    ap.add_argument("out", nargs="?", help="where to save the scored answers")
    ap.add_argument("--effort", default="low", help="reasoning effort (default: low, as in the app)")
    ap.add_argument("--report", metavar="RESULTS", help="only report on saved results")
    a = ap.parse_args()
    if a.report:
        with open(a.report) as f:
            results = json.load(f)
        if failed := failed_calls(a.report):
            warn_failed(failed, len({x["row"] for x in results}))
        report(results)
        return
    if not (a.data and a.out):
        ap.error("give <data.jsonl> and <out.json>, or --report <results.json>")

    with open(a.data) as f:
        rows = [json.loads(line) for line in f]
    start = time.time()
    with ThreadPoolExecutor(8) as pool:
        answers = list(pool.map(lambda row: answer(row, a.effort), rows))
    wall = time.time() - start
    n = len(answers)
    kinds = [kind for *_, kind, _ in answers]
    meta = dict(
        effort=a.effort,
        prompts=n,
        wall=round(wall, 1),
        tokens_in=sum(x[2] for x in answers),
        tokens_out=sum(x[1] for x in answers),
        failed_calls=kinds.count("failed"),
        unreadable=kinds.count("unreadable"),
        first_error=next((error for *_, error in answers if error), None),
    )
    results = [x for scored, *_ in answers for x in scored]
    with open(meta_path(a.out), "w") as f:  # first, so that results never stand without their record
        json.dump(meta, f, indent=0)
    with open(a.out, "w") as f:
        json.dump(results, f, indent=0)

    if meta["failed_calls"]:
        warn_failed(meta["failed_calls"], n)
        print(f"    first error: {meta['first_error']}")
    print(
        f"effort {a.effort}, {n} rows, {wall:.0f}s, failed calls {meta['failed_calls']}, "
        f"unreadable answers {meta['unreadable']}, "
        f"avg tokens in {meta['tokens_in'] // n} out {meta['tokens_out'] // n}"
    )
    report(results)


if __name__ == "__main__":
    main()
