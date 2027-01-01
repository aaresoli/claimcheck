#!/usr/bin/env python3
"""Picks a cut-off on used-up tests and applies it, unchanged, to others.

    python small/cutoff.py --pick a.json b.json --apply locked.json project.json [--target 0.02]

The files come from small/evaluate.py --confidence. An approval ("same") whose confidence is below the cut-off becomes
"unsure": nobody is told that the claim is right. Of the two measures, the one that doubts fewer true claims on the --pick
files is used. Nothing is chosen on the --apply files.
"""

import argparse
import json

MEASURES = ("p_verdict", "p_step")


def counts(results, measure=None, cut=0.0):
    """(wrong claims accepted, wrong claims, true claims doubted, true claims)"""
    wrong = [x for x in results if x["gold"] != "same"]
    true = [x for x in results if x["gold"] == "same"]

    def accepted(x):
        return x["pred"] == "same" and (measure is None or x[measure] >= cut)

    return sum(map(accepted, wrong)), len(wrong), len(true) - sum(map(accepted, true)), len(true)


def pick(results, measure, target):
    """The lowest cut-off that leaves at most this share of wrong claims accepted."""
    bad = sorted((x[measure] for x in results if x["gold"] != "same" and x["pred"] == "same"), reverse=True)
    allowed = int(target * sum(x["gold"] != "same" for x in results))
    if len(bad) <= allowed:
        return 0.0
    above = [x[measure] for x in results if x["pred"] == "same" and x[measure] > bad[allowed]]
    return min(above, default=1.1)  # 1.1: no approval is sure enough


def load(paths):
    out = []
    for path in paths:
        with open(path) as f:
            out += json.load(f)
    return out


def line(name, c):
    return f"{name:34s} wrong accepted {c[0]}/{c[1]} = {100 * c[0] / c[1]:.1f}%   true doubted {c[2]}/{c[3]} = {100 * c[2] / c[3]:.1f}%"


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--pick", nargs="+", required=True)
    ap.add_argument("--apply", nargs="+", required=True)
    ap.add_argument("--target", type=float, default=0.02)
    a = ap.parse_args()
    known = load(a.pick)
    cuts = {m: pick(known, m, a.target) for m in MEASURES}
    print(line("picked on, no cut-off", counts(known)))
    for m, cut in cuts.items():
        print(line(f"picked on, {m} >= {cut:.6f}", counts(known, m, cut)))
    best = min(MEASURES, key=lambda m: counts(known, m, cuts[m])[2])
    for path in a.apply:
        print(line(path.split("/")[-1], counts(load([path]))))
        print(line(f"  with {best}", counts(load([path]), best, cuts[best])))


if __name__ == "__main__":
    main()
