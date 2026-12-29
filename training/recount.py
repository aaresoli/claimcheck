#!/usr/bin/env python3
"""Works out the published results again from every single answer in evidence/. No GPU, no model, no packages.

    python3 recount.py

evidence/<test>.jsonl has one line per claim: the label, and for each run what the model answered and whether that was
fully right (relation and record). Ranges draw whole prompts again, as in compare.py. tests/test_evidence.py checks these
counts against data/model-card.json and data/small-models.json.
"""

import json
import pathlib
from collections import defaultdict

from evaluate import resampled_range

EVIDENCE = pathlib.Path(__file__).with_name("evidence")
RESAMPLES = 4000
TESTS = {"multi": ["multi"], "hard": ["hard"], "pooled": ["multi", "hard"], "project": ["project"]}


def load(test):
    """The claims of a test. "pooled" is the two locked tests together."""
    claims = []
    for part in TESTS[test]:
        lines = (EVIDENCE / f"{part}.jsonl").read_text().splitlines()
        claims += [{**json.loads(line), "part": part} for line in lines]
    return claims


def runs(claims):
    """The runs that answered every claim of a test."""
    return [run for run in claims[0]["answers"] if all(run in x["answers"] for x in claims)]


def count(claims, run):
    """(claims fully right, wrong claims called "same", wrong claims)"""
    wrong = [x for x in claims if x["gold"] != "same"]
    return sum(x["answers"][run][1] for x in claims), sum(x["answers"][run][0] == "same" for x in wrong), len(wrong)


def change(claims, before, after):
    """95% range of the change in points, from drawing whole prompts again."""
    prompts = defaultdict(list)
    for x in claims:
        prompts[(x["part"], x["row"])].append(100 * (x["answers"][after][1] - x["answers"][before][1]))
    return resampled_range(list(prompts.values()), RESAMPLES)


def main():
    for test in ("pooled", "project"):
        claims = load(test)
        print(f"\n{test}: {len(claims)} claims")
        for run in runs(claims):
            right, accepted, wrong = count(claims, run)
            line = f"  {run:12s} {right:4d} right ({100 * right / len(claims):.1f}%), wrong claims accepted {accepted}/{wrong}"
            if run != "30b-stock":
                low, high = change(claims, "30b-stock", run)
                line += f", against the stock 30B {low:+.1f} to {high:+.1f} points"
            print(line)


if __name__ == "__main__":
    main()
