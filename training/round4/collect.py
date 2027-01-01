#!/usr/bin/env python3
"""collect.py <results folder> <out.jsonl>   Puts every answer of round 4b in one file, for report.py.

One line per claim: the label, and for each model what it answered, whether that was fully right, and its two confidences.
"""

import json
import pathlib
import sys

TESTS = ["old-r4", "old-multi", "old-hard", "project", "new-r4b", "new-multi"]
MODELS = {"stock": "stock", "r3": "round3", "a": "round4a", "b": "round4b", "b2": "round4b-seed2", "dpo": "round4b-dpo"}


def main():
    folder, out = pathlib.Path(sys.argv[1]), []
    for test in TESTS:
        rows = {}
        for short, name in MODELS.items():
            path = folder / f"{short}-{test}.json"
            if not path.exists():
                continue
            for x in json.loads(path.read_text()):
                key = x["row"], x["n"]
                row = rows.setdefault(key, dict(test=test, row=x["row"], n=x["n"], type=x["type"], gold=x["gold"], answers={}))
                sure = [round(x[m], 10) for m in ("p_verdict", "p_step")] if "p_step" in x else []
                row["answers"][name] = [x["pred"], x["ok"], *sure]
        out += rows.values()
    with open(sys.argv[2], "w") as f:
        f.write("".join(json.dumps(r) + "\n" for r in out))
    print(len(out), "claims")


if __name__ == "__main__":
    main()
