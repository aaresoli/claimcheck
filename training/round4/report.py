#!/usr/bin/env python3
"""Works out every published number of round 4b from evidence/round-4b.jsonl. No GPU, no model, no packages.

    python3 round4/report.py

Cut-offs are picked on the three used-up tests only, with the rule of plans/round-4b.md, for each model on its own.
"""

import json
import pathlib
import sys
from collections import defaultdict

HERE = pathlib.Path(__file__).resolve().parents[1]
sys.path[:0] = [str(HERE), str(HERE / "small")]

from cutoff import MEASURES, counts, pick  # noqa: E402
from evaluate import resampled_range  # noqa: E402

OLD, NEW = ("old-r4", "old-multi", "old-hard"), ("new-r4b", "new-multi")
GROUPS = {"locked": NEW, "project": ("project",), "used-up": OLD}
TARGET = 0.02


def load():
    lines = (HERE / "evidence" / "round-4b.jsonl").read_text().splitlines()
    return [json.loads(line) for line in lines]


def answers(claims, model, tests):
    """One model's answers in the form that cutoff.py reads, or [] when it was not asked all of them."""
    some = [x for x in claims if x["test"] in tests]
    if not all(model in x["answers"] for x in some):
        return []
    out = []
    for x in some:
        pred, ok, *sure = x["answers"][model]
        out.append(dict(row=(x["test"], x["row"]), gold=x["gold"], pred=pred, ok=ok, **dict(zip(MEASURES, sure))))
    return out


def cutoff_of(claims, model):
    """(measure, cut-off), or None without confidences on the used-up tests."""
    known = answers(claims, model, OLD)
    if not known or "p_step" not in known[0]:
        return None
    cuts = {m: pick(known, m, TARGET) for m in MEASURES}
    best = min(MEASURES, key=lambda m: counts(known, m, cuts[m])[2])
    return best, cuts[best]


def change(before, after, value, keep=lambda x: True):
    """95% range of the change in points, from drawing whole prompts again."""
    prompts = defaultdict(list)
    for o, n in zip(before, after):
        if keep(o):
            prompts[o["row"]].append(100 * (value(n) - value(o)))
    return resampled_range(list(prompts.values()), 2000)


def main():
    claims = load()
    models = list(dict.fromkeys(m for x in claims for m in x["answers"]))
    for group, tests in GROUPS.items():
        print(f"\n{group}: {sum(x['test'] in tests for x in claims)} claims")
        before = answers(claims, "round3", tests)
        for model in models:
            some = answers(claims, model, tests)
            if not some:
                continue
            bad, wrong, doubted, true = counts(some)
            text = f"  {model:14s} {sum(x['ok'] for x in some):4d} right, wrong accepted {bad}/{wrong}, true doubted {doubted}/{true}"
            if cut := cutoff_of(claims, model):
                bad, _, doubted, _ = counts(some, *cut)
                text += f" | with {cut[0]} >= {cut[1]:.6f}: {bad}, {doubted}"
            if before and model != "round3":
                low, high = change(before, some, lambda x: x["ok"])
                worse = change(before, some, lambda x: x["pred"] == "same", lambda x: x["gold"] != "same")
                text += f" | against round 3: right {low:+.1f} to {high:+.1f}, wrong accepted {worse[0]:+.1f} to {worse[1]:+.1f} points"
            print(text)


if __name__ == "__main__":
    main()
