#!/usr/bin/env python3
"""compare.py <stock.json> <tuned.json> [<stock2.json> <tuned2.json> ...] [--pool] [--without-dates]

Compares two saved result files (from evaluate.py) claim by claim.
--pool           also treat all pairs as one test, as the round 2 rule asks for the two locked tests
--without-dates  also compare without claims that only name a date and no price
"""

import argparse
import json
import pathlib
import re
from collections import defaultdict

from evaluate import resampled_range

RESAMPLES = 4000
MONTH = re.compile(r"\b(january|february|march|april|may|june|july|august|september|october|november|december)\b", re.I)


def load(path):
    with open(path) as f:
        return json.load(f)


def date_only(x):
    return bool(MONTH.search(x["text"])) and "$" not in x["text"]


def paired(stock, tuned):
    """Keeps the claims that both files have, in the same order."""

    def key(x):
        return x["row"], x["n"]

    both = {key(x) for x in stock} & {key(x) for x in tuned}
    stock, tuned = ([x for x in side if key(x) in both] for side in (stock, tuned))
    if [key(x) for x in stock] != [key(x) for x in tuned]:
        raise SystemExit("the two result files list their claims in a different order")
    return stock, tuned


def compare(name, stock, tuned):
    """Prints one line: share fully right, the change with its 95% range, and how many wrong claims were passed."""
    stock, tuned = paired(stock, tuned)
    if not stock:
        raise SystemExit(f"{name}: the two result files have no claim in common")
    change = defaultdict(list)
    for s, t in zip(stock, tuned):
        change[s["row"]].append(100 * (t["ok"] - s["ok"]))
    low, high = resampled_range(list(change.values()), RESAMPLES)

    def right(side):
        return 100 * sum(x["ok"] for x in side) / len(side)

    def passed(side):
        wrong = [x["pred"] == "same" for x in side if x["gold"] != "same"]
        return f"{sum(wrong)}/{len(wrong)}"

    fixed = sum(t["ok"] and not s["ok"] for s, t in zip(stock, tuned))
    broke = sum(s["ok"] and not t["ok"] for s, t in zip(stock, tuned))
    print(
        f"{name}: n={len(stock)} {right(stock):.1f}% -> {right(tuned):.1f}%  "
        f"change {right(tuned) - right(stock):+.1f} (95% range {low:+.1f} to {high:+.1f}); "
        f"fixed {fixed}, broke {broke}; wrong claims passed {passed(stock)} -> {passed(tuned)}"
    )


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("files", nargs="+", help="stock and tuned results, in pairs")
    ap.add_argument("--pool", action="store_true")
    ap.add_argument("--without-dates", action="store_true")
    a = ap.parse_args()
    if len(a.files) % 2:
        ap.error("give the files in pairs: stock, then tuned")
    all_stock, all_tuned = [], []
    for stock_path, tuned_path in zip(a.files[::2], a.files[1::2]):
        name = pathlib.Path(stock_path).stem.removesuffix("-stock")
        stock, tuned = load(stock_path), load(tuned_path)
        compare(f"{name} stock -> tuned", stock, tuned)
        if a.without_dates:
            stock_rest, tuned_rest = ([x for x in side if not date_only(x)] for side in (stock, tuned))
            compare(f"{name} without date-only claims", stock_rest, tuned_rest)
        all_stock += stock
        all_tuned += tuned
    if a.pool:
        compare("all together stock -> tuned", all_stock, all_tuned)


if __name__ == "__main__":
    main()
