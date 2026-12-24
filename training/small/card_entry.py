#!/usr/bin/env python3
"""Prints one model's entry for ClaimCheck's data/small-models.json from its result files. Reads only; no GPU.

    python small/card_entry.py 4b "Qwen3 4B" 4 --minutes <training time> [--results small/results] [--reference results]

Ranges are those of ../compare.py: 4,000 resamples of whole prompts, seed 0. A missing file gives "pending"; change it
to "not run" if it won't come.
"""

import argparse
import json
import pathlib
import sys
from collections import defaultdict

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))  # first, so that "evaluate" is ../evaluate.py

import compare  # noqa: E402
from evaluate import resampled_range  # noqa: E402

SETS = {"multi": "final-multi", "hard": "final-hard", "project": "real-dev"}
TESTS = {"multi": ["multi"], "hard": ["hard"], "pooled": ["multi", "hard"], "project": ["project"]}


def load(path):
    """The results by claim, or None if the file is missing. Stops if calls failed while it was made."""
    if not path.exists():
        return None
    return {(x["row"], x["n"]): x for x in compare.load(path)}


def gather(side, test, other=None):
    """(all claims, 100 x right, or right minus the other's right, by prompt). None when a file is missing."""
    claims, prompts = [], defaultdict(list)
    for part in TESTS[test]:
        mine, theirs = side[part], other[part] if other else None
        if mine is None or (other and theirs is None):
            return None
        if theirs is not None and mine.keys() != theirs.keys():
            raise SystemExit(f"{part}: the two models have different claims")
        for key, x in mine.items():
            claims.append(x)
            prompts[(part, key[0])].append(100 * (bool(x["ok"]) - (bool(theirs[key]["ok"]) if theirs else 0)))
    return claims, prompts


def spread(prompts):
    return [round(x, 1) + 0.0 for x in resampled_range(list(prompts.values()), compare.RESAMPLES)]


def score(side, test):
    got = gather(side, test)
    if not got:
        return "pending"
    claims, prompts = got
    wrong = [x for x in claims if x["gold"] != "same"]
    return {
        "right": right(claims),
        "claims": len(claims),
        "range": spread(prompts),
        "wrongAccepted": {"accepted": sum(x["pred"] == "same" for x in wrong), "of": len(wrong)},
    }


def change(a, b, test):
    got = gather(a, test, b)
    return spread(got[1]) if got else "pending"


def right(claims):
    return sum(bool(x["ok"]) for x in claims)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("short", help="the name used in the result files, such as 4b")
    ap.add_argument("name", help='the name on the page, such as "Qwen3 4B"')
    ap.add_argument("params", type=float, help="billions of parameters")
    ap.add_argument("--minutes", type=float, help="training time")
    ap.add_argument("--results", type=pathlib.Path, default=HERE / "results")
    ap.add_argument("--reference", type=pathlib.Path, default=HERE.parent / "results", help="folder of the 30B results")
    a = ap.parse_args()

    def path(part, mode):
        return a.results / f"{a.short}-{SETS[part]}-{mode}.json"

    tuned = {part: load(path(part, "tuned")) for part in SETS}
    glimmer = {part: load(a.reference / f"{name}-stock.json") for part, name in SETS.items()}

    # The untrained model was asked in two ways, and the better one counts. It is judged on both locked tests
    # together, so multi and hard always come from the same one.
    modes = {mode: {part: load(path(part, mode)) for part in ("multi", "hard")} for mode in ("think", "direct")}
    best, stock = None, {"multi": None, "hard": None}
    if all(side is not None for mode in modes.values() for side in mode.values()):
        totals = {mode: sum(right(side.values()) for side in sides.values()) for mode, sides in modes.items()}
        best = max(totals, key=totals.get)
        stock = dict(modes[best])
    stock["project"] = load(path("project", "direct"))

    metas = [path(part, "tuned").with_suffix(".meta.json") for part in ("multi", "hard")]
    speed = "pending"
    if all(p.exists() for p in metas):
        metas = [json.loads(p.read_text()) for p in metas]
        wall = sum(m["wall"] for m in metas)
        speed = {
            "secondsPerPrompt": round(wall / sum(m["prompts"] for m in metas), 2),
            "tokensPerSecond": round(sum(m["tokens_out"] for m in metas) / wall),
        }
    entry = {
        "name": a.name,
        "paramsB": int(a.params) if a.params == int(a.params) else a.params,
        "stock": {test: score(stock, test) for test in TESTS},
        "tuned": {test: score(tuned, test) for test in TESTS},
        "changeRange": {test: change(tuned, stock, test) for test in ("pooled", "project")},
        "againstReference": {"changeRange": {test: change(tuned, glimmer, test) for test in ("pooled", "project")}},
        "trainMinutes": a.minutes or "pending",
        "speed": speed,
    }
    print(json.dumps(entry, indent=2, ensure_ascii=False))
    if best:
        print(f"stock answers used: {best} ({totals} right)", file=sys.stderr)


if __name__ == "__main__":
    main()
