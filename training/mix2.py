#!/usr/bin/env python3
"""mix2.py <out.jsonl> [--dir DIR] [--locked DIR]

Joins the generated rows into the round 2 training file, and holds a few rows back for the loss check
(<out>-eval.jsonl). Every statement gets a short worked step, written by code from the record text. A sum is
worked out again here, from the records, and a statement whose label disagrees with it is dropped.
Stops if a hotel from a locked test is among the training rows.
"""

import argparse
import collections
import json
import pathlib
import random
import re

SOURCES = ("train-hard.jsonl", "train-hard2.jsonl", "train-easy.jsonl", "train-multi12.jsonl", "train-multi.jsonl")
NUMBERS = {word: i for i, word in enumerate("zero one two three four five six seven eight nine ten".split())}
LOCKED = pathlib.Path(__file__).with_name("locked")


def dollars(text):
    return int(re.search(r"\$(\d+)", text).group(1))


def worked_sum(s, records):
    """(the working as text, the right amount) for the three kinds of sums, else None."""
    keys = s["keys"]
    if s["type"] == "total_with_fee":
        rate, fee = dollars(records[0]), dollars(records[1])
        return f"{keys[0]} ${rate} + fee {keys[1]} ${fee} = ${rate + fee}", rate + fee
    if s["type"] == "stay_total":
        rate, nights = dollars(records[0]), NUMBERS[s["meaning"].split()[0].lower()]
        return f"{keys[0]} ${rate} x {nights} = ${rate * nights}", rate * nights
    if s["type"] == "price_after_offer":
        rate, percent = dollars(records[0]), int(re.search(r"(\d+)% off", records[1]).group(1))
        price = rate * (100 - percent) // 100
        return f"{keys[0]} ${rate} less {percent}% ({keys[1]}) = ${price}", price
    return None


def worked_step(s, catalog):
    """One line of working for a statement, ending in its label. None if the label disagrees with the sum."""
    relation, keys, meaning = s["relation"], s["keys"], s.get("meaning", "")
    if not keys:
        if s["type"] == "true_plus_unsupported" and "; and " in meaning:
            detail = meaning.split("; and ", 1)[1]
            return f'"{detail}" is in no record -> not_covered'
        return "no record covers this -> not_covered"
    end = f" -> {relation} {','.join(keys)}"
    records = [catalog[k] for k in keys]
    worked = worked_sum(s, records)
    if worked:
        working, right_amount = worked
        says = int(re.findall(r"\$(\d+)", meaning)[-1])
        if (says == right_amount) != (relation == "same"):
            return None
        return f"{working}. Says ${says}{end}"
    return " | ".join(f"{k}: {text[:150]}" for k, text in zip(keys, records)) + end


def read_rows(path, dropped):
    """The usable rows of one generated file. A missing file gives none, and a line cut off by a stop is skipped."""
    if not path.exists():
        return []
    out = []
    for line in path.read_text().split("\n"):
        try:
            row = json.loads(line)
        except ValueError:
            continue
        lines = [c for c in row["catalog"].split("\n") if re.match(r"F\d+\.", c)]
        catalog = {c.split(".")[0]: c.split(": ", 1)[-1] for c in lines}
        for s in row["statements"]:
            if not s.get("work"):
                s["work"] = worked_step(s, catalog)
        kept = [s for s in row["statements"] if s["work"]]
        dropped[path.name] += len(row["statements"]) - len(kept)
        row["statements"] = kept
        if len(kept) >= 3:
            out.append(row)
    return out


def mix(sources):
    """(training rows, held-out rows). All single-claim rows, plus half as many multi-step rows and a quarter as
    many long multi-step rows."""
    hard, hard2, easy, multi, multi_long = sources
    single = hard + hard2 + easy
    chosen = single + multi[: len(single) // 2] + multi_long[: len(single) // 4]
    held = {id(r) for r in (hard2 or hard)[-4:]} | {id(r) for r in easy[-2:]}
    held_out = [r for r in chosen if id(r) in held] + multi[-2:]
    training = [r for r in chosen if id(r) not in held]
    random.Random(11).shuffle(training)
    return training, held_out


def locked_hotels(folder):
    return {json.loads(line)["hotel"] for p in sorted(folder.glob("*.jsonl")) for line in p.read_text().splitlines()}


def write(path, rows):
    path.write_text("".join(json.dumps(r) + "\n" for r in rows))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("out", type=pathlib.Path)
    ap.add_argument("--dir", type=pathlib.Path, default=".", help="folder with the generated files")
    ap.add_argument("--locked", type=pathlib.Path, default=LOCKED, help="folder with the locked tests")
    a = ap.parse_args()
    dropped = collections.Counter()
    sources = [read_rows(a.dir / name, dropped) for name in SOURCES]
    training, held_out = mix(sources)
    locked = locked_hotels(a.locked)
    if not locked:
        raise SystemExit(f"no locked tests in {a.locked}: cannot check for leaks")
    leaked = locked & {r["hotel"] for r in training + held_out}
    if leaked:
        raise SystemExit(f"hotels of the locked tests are in the training rows: {sorted(leaked)}")
    write(a.out, training)
    write(a.out.with_name(a.out.stem + "-eval.jsonl"), held_out)
    statements = sum(len(r["statements"]) for r in training)
    print("held out", len(held_out))
    print(f"rows by source {[len(s) for s in sources]} used {len(training)} statements {statements}", end=" ")
    print("dropped", dict(dropped))


if __name__ == "__main__":
    main()
