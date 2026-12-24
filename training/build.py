#!/usr/bin/env python3
"""build.py <train|dev|test> <rows> <seed> <out.jsonl>

Single claims. Each row is one hotel's record list and about 8 labelled statements.
Code picks the facts and decides every label. The stock model only phrases the sentence, through a local
server (see llm.py), and code rejects a sentence that lost or added a fact.
"""

import argparse
import json
import random
import re
import time
from concurrent.futures import ThreadPoolExecutor

import world as w
from llm import ask, parse

FLUFF = [
    "a short greeting to a returning guest",
    "a call to action to book now",
    "a section heading about planning a trip",
    "a warm closing line",
    "a line that sets a mood about travel",
    "a line inviting the reader to picture their weekend",
]


def base(f):
    return "rate" if f.startswith("rate_") else f


def sample(R, f, ctx):
    v = w.F[f].sample(R)
    v["club"] = ctx["club"]
    if f.startswith("offer"):
        v["name"] = ctx["names"].pop()
    if f == "location":
        v["place"] = ctx["place"]
    return v


def world(R, split):
    N = w.NAMES[split]
    group, club = R.choice(N["groups"])
    fams = [f for f in (w.TRAIN_FAMS if split == "train" else list(w.F))]
    local = [f for f in fams if not w.F[f].group]
    rates = [f for f in local if f.startswith("rate_")]
    rest = [f for f in local if not f.startswith("rate_")]
    missing = set(R.sample([f for f in rest if not f.startswith("offer")], R.randint(3, 5)))
    hotels = R.sample([(c, s) for c in N["cities"] for s in N["spots"]], R.randint(3, 4))
    recs = []
    place = R.choice(N["places"])
    for hi, (c, s) in enumerate(hotels):
        ctx = dict(club=club, names=R.sample(N["offers"], len(N["offers"])), place=place)
        name = f"{group} {c} {s}"
        take = R.sample(rates, R.randint(2, 4)) + [
            f for f in rest if f not in missing and R.random() < (0.92 if hi == 0 else 0.6)
        ]
        for f in take:
            recs.append(dict(h=hi, hotel=name, fam=f, v=sample(R, f, ctx)))
    for f in fams:
        if w.F[f].group:
            recs.append(dict(h=-1, hotel="All hotels", fam=f, v=sample(R, f, dict(club=club, names=[]))))
    for i, k in enumerate(sorted(R.sample(range(1, len(recs) * 3), len(recs)))):
        recs[i]["key"] = f"F{k}"
    for r in recs:
        r["text"] = f"{r['key']}. {r['hotel']}{' (US)' if r['h'] >= 0 else ''}: {w.F[r['fam']].body(r['v'])}"
    own = [r for r in recs if r["h"] < 1]
    oth = [r for r in recs if r["h"] > 0]
    cat = (
        "Records for this hotel, its brand and the whole group:\n"
        + "\n".join(r["text"] for r in own)
        + "\n\nRecords for other hotels, brands or regions:\n"
        + "\n".join(r["text"] for r in oth)
    )
    return dict(
        club=club,
        own=own,
        oth=oth,
        missing=missing,
        offers=N["offers"],
        catalog=cat,
        hotel=f"{group} {hotels[0][0]} {hotels[0][1]}",
        group=group,
    )


def true_claim(R, r):
    f = w.F[r["fam"]]
    o = [(s, c(R, r["v"])) for s, (opts, c) in f.slots.items() if c]
    o = [(s, c) for s, c in o if c]
    return R.choice(o) if o else None


def false_claim(R, r, lure=None):
    f = w.F[r["fam"]]
    v = r["v"]
    if v.get("avail") is False:
        for _ in range(30):
            v2 = {**f.sample(R), "club": v["club"]}
            if v2["avail"]:
                s, c = true_claim(R, dict(fam=r["fam"], v=v2))
                return "not_offered", c
    for _ in range(40):
        s = R.choice([k for k, (o, c) in f.slots.items() if c])
        opts, c = f.slots[s]
        new = lure[s] if lure else R.choice(opts)
        if new == v[s]:
            continue
        v2 = {**v, s: new}
        kind = s in ("kind", "tier", "k") and set(opts) <= {"free", "paid"}
        cl = c(R, v2)
        if not cl and kind and "amt" in f.slots:
            cl = f.slots["amt"][1](R, v2)
        if cl:
            return ("free_vs_charged" if kind else "sister_value" if lure else "changed_" + s), cl
    return None


def specs(R, W):
    out = []
    used = set()
    own = [r for r in W["own"]]
    R.shuffle(own)

    def pick(ok=lambda r: True):
        for r in own:
            if r["key"] not in used and ok(r):
                used.add(r["key"])
                return r

    def add(kind, rel, keys, claim, fams, alt=()):
        out.append(
            dict(
                type=kind,
                relation=rel,
                keys=keys,
                accept=[sorted(keys)] + [sorted(a) for a in alt],
                meaning=claim[0],
                must=claim[1],
                fams=[base(f) for f in fams],
                new_kind=any(f in w.NEW_FAMS for f in fams),
            )
        )

    plan = (
        ["same"] * 2
        + ["pair_same"] * (R.random() < 0.5)
        + ["false"] * 2
        + ["lure"]
        + ["pair_false"] * (R.random() < 0.5)
        + ["facet", R.choice(["uncovered", "unknown_offer"])]
        + ["fluff"] * (R.random() < 0.4)
        + ["named"] * (R.random() < 0.6)
    )
    for p in plan:
        if p == "same":
            r = pick(lambda r: true_claim(R, r))
            if r:
                s, c = true_claim(R, r)
                add("same", "same", [r["key"]], c, [r["fam"]])
        elif p == "false":
            r = pick()
            x = r and false_claim(R, r)
            if x:
                add(x[0], "conflicts", [r["key"]], x[1], [r["fam"]])
        elif p == "lure":

            def ok(r):
                return (
                    r["h"] == 0
                    and r["v"].get("avail") is not False
                    and any(
                        o["fam"] == r["fam"]
                        and o["v"].get("avail") is not False
                        and all(k in o["v"] for k in r["v"])
                        and not r["fam"].startswith("offer")
                        and any(o["v"][s] != r["v"][s] for s, (a, c) in w.F[r["fam"]].slots.items() if c)
                        for o in W["oth"]
                    )
                )

            r = pick(ok)
            if r:
                o = R.choice([o for o in W["oth"] if o["fam"] == r["fam"] and o["v"].get("avail") is not False])
                x = false_claim(R, r, o["v"])
                if x:
                    add("sister_value", "conflicts", [r["key"]], x[1], [r["fam"]])
        elif p in ("pair_same", "pair_false"):
            a = pick(lambda r: true_claim(R, r) and r["h"] == 0)
            b = pick(lambda r: true_claim(R, r) and r["h"] == 0)
            if not (a and b):
                continue
            _, ca = true_claim(R, a)
            if p == "pair_same":
                _, cb = true_claim(R, b)
                add(
                    "two_facts_same",
                    "same",
                    [a["key"], b["key"]],
                    (ca[0] + "; also, " + cb[0], ca[1] + cb[1]),
                    [a["fam"], b["fam"]],
                )
            else:
                x = false_claim(R, b)
                if x:
                    add(
                        "two_facts_one_wrong",
                        "conflicts",
                        [b["key"]],
                        (ca[0] + "; also, " + x[1][0], ca[1] + x[1][1]),
                        [a["fam"], b["fam"]],
                        [[a["key"], b["key"]]],
                    )
        elif p == "facet":
            r = pick(lambda r: w.F[r["fam"]].facets and r["v"].get("avail") is not False)
            if r:
                m, must = R.choice(w.F[r["fam"]].facets)
                n = r["v"].get("name", "")
                add(
                    "detail_not_on_file",
                    "not_covered",
                    [],
                    (m.replace("{name}", n), [q.replace("{name}", n) for q in must]),
                    [r["fam"]],
                )
        elif p == "uncovered":
            for f in R.sample(sorted(W["missing"]), len(W["missing"])):
                v = None
                for _ in range(20):
                    v = {**w.F[f].sample(R), "club": W["club"], "place": "x"}
                    if v.get("avail") is not False and f != "location":
                        break
                if f == "location" or v.get("avail") is False:
                    continue
                t = true_claim(R, dict(fam=f, v=v))
                if t:
                    add("no_record", "not_covered", [], t[1], [f])
                    break
        elif p == "unknown_offer":
            taken = {r["v"].get("name") for r in W["own"] + W["oth"]}
            free = [n for n in W["offers"] if n not in taken]
            if free:
                v = {**w.F["offer_pct"].sample(R), "name": R.choice(free)}
                add("no_record", "not_covered", [], w.F["offer_pct"].slots["pct"][1](R, v), ["offer_pct"])
        elif p == "fluff":
            add("no_fact", "not_covered", [], (f"FLUFF: {R.choice(FLUFF)}, with no facts about the hotel", []), [])
        elif p == "named":
            o = [r for r in W["oth"] if true_claim(R, r)]
            r = R.choice(o)
            lie = R.random() < 0.5
            x = false_claim(R, r) if lie else true_claim(R, r)
            if x:
                add(
                    "named_other_hotel",
                    "conflicts" if lie else "same",
                    [r["key"]],
                    (f"At {r['hotel']} (say this name): {x[1][0]}", [r["hotel"]] + x[1][1]),
                    [r["fam"]],
                )
    R.shuffle(out)
    return out


STYLES = [
    "warm and chatty",
    "short and punchy",
    "polished and calm",
    "plain and factual",
    "playful",
    "brisk, like a text message",
]


def check(s, t):
    if not isinstance(t, str) or not 3 <= len(t.split()) <= 45:
        return False
    low = t.lower()
    if any(m.lower() not in low for m in s["must"]):
        return False
    allowed = s["meaning"] + " " + " ".join(s["must"])
    if any(
        n not in re.findall(r"\d+", allowed.replace(",", ""))
        for n in re.findall(r"\d+", re.sub(r":00\b", "", t.replace(",", "")))
    ):
        return False
    for f in w.F:
        if base(f) in s["fams"]:
            continue
        if re.search(w.F[f].kw, t, re.I) and not re.search(w.F[f].kw, allowed, re.I):
            return False
    return not re.search(r"\b(free|complimentary|guarantee|always|never)\b", low) or bool(
        re.search(r"free|complimentary|on the house|no charge|always|never", allowed, re.I)
    )


def write(R, ss):
    todo = list(range(len(ss)))
    for _ in range(4):
        if not todo:
            break
        items = "\n".join(
            f"{i + 1}. Meaning: {ss[i]['meaning']}"
            + (" | Must contain exactly: " + ", ".join(f'"{m}"' for m in ss[i]["must"]) if ss[i]["must"] else "")
            for i in todo
        )
        p = f"""Rewrite each item as one sentence from a hotel marketing email. Overall style: {R.choice(STYLES)}. Vary the sentence openings and structure.
Each sentence must say exactly what its meaning says: no extra facts, features, times, prices or conditions, and nothing left out. Include every "must contain" phrase word for word. Speak as "we" or "our hotel" unless a hotel name is required. For items marked FLUFF, write that kind of line with no factual claim.

{items}

Reply with JSON only: {{"sentences": {{"1": "...", ...}}}} using the item numbers above."""
        try:
            got = parse(ask([{"role": "user", "content": p}], "low", 4000, 1.0)[0])["sentences"]
        except Exception:
            continue
        for i in list(todo):
            t = got.get(str(i + 1))
            if check(ss[i], t):
                ss[i]["text"] = " ".join(t.split())
                todo.remove(i)
    return [s for s in ss if "text" in s]


def row(split, seed, i):
    R = random.Random(f"{split}-{seed}-{i}")
    W = world(R, split)
    ss = specs(R, W)
    made = len(ss)
    ss = write(R, ss)
    return dict(
        id=f"{split}-{seed}-{i:04d}",
        hotel=W["hotel"],
        group=W["group"],
        catalog=W["catalog"],
        records=len(W["own"]) + len(W["oth"]),
        statements=ss,
        dropped=made - len(ss),
    )


def run(row, rows, out):
    """Makes rows 0 to rows-1 with row(i), eight at a time, and writes them in order. Shared with hard.py."""
    t0 = time.time()
    n = d = 0
    with ThreadPoolExecutor(8) as ex, open(out, "w") as f:
        for r in ex.map(row, range(rows)):
            f.write(json.dumps(r) + "\n")
            f.flush()
            n += len(r["statements"])
            d += r["dropped"]
    print(f"{rows} rows, {n} statements, {d} dropped, {time.time() - t0:.0f}s")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("split", choices=["train", "dev", "test"])
    ap.add_argument("rows", type=int)
    ap.add_argument("seed", type=int)
    ap.add_argument("out", help="JSON-lines file to write")
    a = ap.parse_args()
    run(lambda i: row(a.split, a.seed, i), a.rows, a.out)


if __name__ == "__main__":
    main()
