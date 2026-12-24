#!/usr/bin/env python3
"""multi.py <train|test> <rows> <seed> <out> [--repeat N]

Multi-step claims. Code writes the sentence, the label and the worked steps; there is no AI text.
Test rows use hotel, city and offer names AND sentence wordings that never appear in training.
--repeat 3 asks for three times as many statements per row (used for one of the training files).
"""

import argparse
import calendar
import collections
import datetime as dt
import json
import random

import world as w

MON = ["January", "February", "March", "April"]
W = w.word


def rd(d):
    return f"{d:%b} {d.day}, {d.year}"


def sd(d):
    return f"{d:%B} {d.day}"


def C(s):
    return s[0].upper() + s[1:]


# wordings: {r} room {m} month {n} nights {o} offer {x} amount {d} arrival {e} departure {b} booking date
T = {
    "full_total": (
        [
            "Stay {n} nights in our {r} room this {m} with {o} and pay ${x} in all, destination fee included.",
            "{N} nights, one {r} room, ${x} total for {m} once {o} and the destination fee are counted.",
            "With {o}, a {n}-night {m} stay in the {r} room comes to ${x}, fee and all.",
            "Book {o} for {m}: {n} nights in the {r} room for ${x}, including the nightly destination fee.",
            "Your {m} getaway is ${x} all in: {n} nights in the {r} room with {o}, destination fees covered.",
            "Add it up: {n} {m} nights in the {r} room under {o}, plus destination fee, is ${x}.",
        ],
        [
            "All told, {o} brings {n} {m} nights in the {r} room to ${x} with every destination fee counted.",
            "Budgeting for {m}? The {r} room for {n} nights is ${x} after {o}, destination fee on top already added.",
            "We've done the math on {o}: ${x} for {n} nights in a {r} room in {m}, destination fee included.",
        ],
    ),
    "cross_month": (
        [
            "Arrive {d}, leave {e}, and your {r} room costs ${x} before the destination fee.",
            "From {d} to {e}, the {r} room is ${x} in total, not counting the destination fee.",
            "Check in {d} and check out {e}: ${x} for the {r} room, destination fee extra.",
            "Turn the page on the month with us: {r} room, {d} to {e}, ${x} plus destination fee.",
            "Our {r} room is yours from {d} until checkout on {e} for ${x}, destination fee not included.",
        ],
        [
            "Spend the turn of the month here: in on {d}, out on {e}, ${x} for the {r} room with the destination fee billed separately.",
            "The {r} room runs ${x} for a stay starting {d} and ending the morning of {e}, destination fee aside.",
        ],
    ),
    "savings": (
        [
            "{o} takes ${x} off a {n}-night {m} stay in the {r} room.",
            "Save ${x} on {n} nights in the {r} room this {m} with {o}.",
            "Book {o} and keep ${x} in your pocket on {n} {m} nights in our {r} room.",
            "That's ${x} saved in total: {n} nights, {r} room, {m}, with {o}.",
        ],
        [
            "Guests using {o} spend ${x} less on {n} nights in a {r} room in {m}.",
            "How much is {o} worth? ${x} across {n} {m} nights in the {r} room.",
        ],
    ),
    "offer_check": (
        [
            "Book on {b}, arrive {d}, stay {n} nights, and {o} is yours.",
            "{o} works for a {n}-night stay from {d} if you book on {b}.",
            "Reserve on {b} for {n} nights starting {d} and you qualify for {o}.",
            "Planning to arrive {d} for {n} nights? Book on {b} and {o} applies.",
        ],
        [
            "A reservation made on {b} for {n} nights from {d} gets the {o} discount.",
            "You can still use {o} when you book on {b} and check in on {d} for {n} nights.",
        ],
    ),
    "budget": (
        [
            "${x} covers {n} nights in the {r} room in {m}, destination fee included.",
            "Got ${x}? That's enough for {n} {m} nights in our {r} room with the destination fee.",
            "With a budget of ${x}, you can stay {n} nights in the {r} room in {m}, destination fee and all.",
        ],
        [
            "${x} is all you need for {n} nights in a {r} room this {m}, even after the destination fee.",
            "Set aside ${x} and {n} {m} nights in the {r} room are paid for, destination fee too.",
        ],
    ),
    "difference": (
        [
            "The {r} room is ${x} a night cheaper in {m} than in {m2}.",
            "Come in {m} instead of {m2} and save ${x} a night on the {r} room.",
            "Our {r} room drops by ${x} a night from {m2} to {m}.",
        ],
        [
            "Choosing {m} over {m2} cuts ${x} from the nightly price of the {r} room.",
            "You'd pay ${x} less per night for the {r} room in {m} than you would in {m2}.",
        ],
    ),
    "cheapest_room": (
        [
            "In {m}, the {r} room is our lowest-priced room at this hotel.",
            "Looking for the best price in {m}? No room here costs less than the {r} room.",
            "Our {r} room has the lowest nightly rate of any room we offer in {m}.",
        ],
        [
            "For {m} stays with us, nothing beats the {r} room on price.",
            "The most affordable room at our hotel in {m} is the {r} room.",
        ],
    ),
    "cheaper_sister": (
        [
            "In {m}, our {r} room costs less than the {r} room at {h}.",
            "Our {m} price for the {r} room beats the one at {h}.",
            "You'll pay less for a {r} room here than at {h} in {m}.",
        ],
        [
            "Compare for yourself: in {m} the {r} room is cheaper with us than at {h}.",
            "{h} charges more than we do for a {r} room in {m}.",
        ],
    ),
}
EXTRA = {
    "train": [
        "and a bottle of sparkling water is waiting in the room",
        "and a printed city map is at the front desk for you",
        "with a handwritten note on arrival",
        "and a photographer is on hand for family portraits",
        "with a scented candle to take home",
    ],
    "test": [
        "and a jigsaw puzzle is set out in every room",
        "with a pair of slippers to keep",
        "and a string quartet plays in the lobby",
        "with a souvenir postcard at checkout",
    ],
}


def world(R, split):
    N = w.NAMES[split]
    group, club = R.choice(N["groups"])
    hs = R.sample([(c, s) for c in N["cities"] for s in N["spots"]], 3)
    recs = []
    rooms = R.sample(w.ROOMS, 3)
    names = R.sample(N["offers"], 8)
    for i, (c, s) in enumerate(hs):
        h = f"{group} {c} {s}"

        def add(fam, v, t, i=i, h=h):
            recs.append(dict(h=i, hotel=h, fam=fam, v=v, body=t))

        for r in rooms if i == 0 else R.sample(rooms, 1):
            for m, a in zip(MON, R.sample(range(120, 420, 20), 4)):
                add("rate", dict(room=r, month=m, amt=a), f"{r} room rate ${a} per night for stays in {m}.")
        f = R.choice([15, 20, 25, 30, 35, 40])
        add(
            "destfee",
            dict(amt=f),
            f"destination fee ${f} per night (mandatory, charged on every stay, not in the room rate).",
        )
        for _ in range(4 if i == 0 else 2):
            s0 = dt.date(2026, 12, 10) + dt.timedelta(R.randint(0, 50))
            s1 = s0 + dt.timedelta(R.randint(30, 90))
            end = s0 + dt.timedelta(R.randint(-10, 25))
            v = dict(
                name=names.pop(), pct=R.choice([10, 15, 20, 25, 30]), min=R.choice([2, 3, 4]), s0=s0, s1=s1, end=end
            )
            add(
                "offer",
                v,
                f'Offer "{v["name"]}": {v["pct"]}% off room rates; minimum stay {v["min"]} nights; book by {rd(end)}; stays {rd(s0)} to {rd(s1)}.',
            )
        for fam in R.sample(
            ["pool", "gym", "breakfast", "pets", "shuttle", "restaurant", "meeting", "spa", "times"], 5 if i == 0 else 3
        ):
            v = w.F[fam].sample(R)
            add(fam, v, w.F[fam].body(v))
    p = R.choice([5, 10])
    recs.append(
        dict(
            h=-1,
            hotel="All hotels",
            fam="memberrate",
            v={},
            body=f'Loyalty benefit "Member Rate": {club} members save {p}% when they book direct; not combinable with offers.',
        )
    )
    for r, k in zip(recs, sorted(R.sample(range(1, 3 * len(recs)), len(recs)))):
        r["key"] = f"F{k}"
        r["text"] = f"{r['key']}. {r['hotel']}{' (US)' if r['h'] >= 0 else ''}: {r['body']}"
    own = [r for r in recs if r["h"] < 1]
    oth = [r for r in recs if r["h"] > 0]
    return (
        own,
        oth,
        f"{group} {hs[0][0]} {hs[0][1]}",
        group,
        "Records for this hotel, its brand and the whole group:\n"
        + "\n".join(r["text"] for r in own)
        + "\n\nRecords for other hotels, brands or regions:\n"
        + "\n".join(r["text"] for r in oth),
    )


def specs(R, own, oth, split, repeat=1):
    TR = split == "train"
    extras = EXTRA["train" if TR else "test"]
    rates = [r for r in own if r["fam"] == "rate"]
    fee = next(r for r in own if r["fam"] == "destfee")
    offers = [r for r in own if r["fam"] == "offer"]
    out = []
    f = fee["v"]["amt"]

    def rate(room, m):
        return next(r for r in rates if r["v"]["room"] == room and r["v"]["month"] == m)

    def add(kind, ok, need, work, alt=(), **k):
        t = R.choice(T[kind][0 if TR else 1]).format(**k, N=C(k.get("n", "x")))
        keys = [r["key"] for r in need]
        rel = "same" if ok else "conflicts"
        acc = (
            [sorted(keys)]
            + [sorted(a) for a in alt]
            + ([] if ok else [[q] for q in keys] + [sorted([a, b]) for i, a in enumerate(keys) for b in keys[i + 1 :]])
        )
        if ok and kind not in ("cheapest_room",) and R.random() < 0.22:
            ex = R.choice(extras)
            t = t.rstrip(".") + ", " + ex + "."
            out.append(
                dict(
                    type="true_plus_extra",
                    base=kind,
                    relation="not_covered",
                    keys=[],
                    accept=[[]],
                    text=t,
                    new_kind=False,
                    work=work + f'. That part is right, but "{ex}" is in no record -> not_covered',
                )
            )
            return
        out.append(
            dict(
                type=kind,
                base=kind,
                relation=rel,
                keys=keys,
                accept=acc,
                text=t,
                new_kind=False,
                work=work + f" -> {rel} {','.join(keys)}",
            )
        )

    def fits(o, m):
        a = dt.date(2027, MON.index(m) + 1, 1)
        z = a.replace(day=calendar.monthrange(2027, a.month)[1])
        return o["v"]["s0"] <= a and z <= o["v"]["s1"]

    pairs = [(r, o) for r in rates for o in offers if fits(o, r["v"]["month"])]

    def wrongx(good, opts):
        o = [q for q in opts if q != good and q > 0]
        return R.choice(o)

    def g_full():
        if not pairs:
            return
        r, o = R.choice(pairs)
        a, p = r["v"]["amt"], o["v"]["pct"]
        n = o["v"]["min"] + R.choice([0, 1, 2])
        d = a * (100 - p) // 100
        good = n * (d + f)
        ok = R.random() < 0.5
        x = (
            good
            if ok
            else wrongx(
                good,
                [
                    n * d,
                    n * d + f,
                    n * (a + f),
                    n * (a + f) * (100 - p) // 100,
                    (n + 1) * (d + f),
                    n * (d + f) + 20,
                    n * (d + f) - 10,
                ]
                + [n * (q["v"]["amt"] * (100 - p) // 100 + f) for q in rates if q["v"]["room"] == r["v"]["room"]]
                + [n * (a * (100 - q["v"]["pct"]) // 100 + f) for q in offers],
            )
        )
        add(
            "full_total",
            ok,
            [r, o, fee],
            f"{r['key']} ${a} less {p}% ({o['key']}) = ${d}; plus fee {fee['key']} ${f} = ${d + f}; x {n} = ${good}. Says ${x}",
            r=r["v"]["room"],
            m=r["v"]["month"],
            o=o["v"]["name"],
            n=W(n),
            x=x,
        )

    def g_cross():
        i = R.randrange(3)
        room = R.choice(rates)["v"]["room"]
        r1, r2 = rate(room, MON[i]), rate(room, MON[i + 1])
        n1, n2 = R.randint(1, 3), R.randint(1, 3)
        last = dt.date(2027, i + 1, calendar.monthrange(2027, i + 1)[1])
        d = last - dt.timedelta(n1 - 1)
        e = last + dt.timedelta(n2 + 1)
        a, b = r1["v"]["amt"], r2["v"]["amt"]
        good = n1 * a + n2 * b
        ok = R.random() < 0.5
        x = (
            good
            if ok
            else wrongx(
                good,
                [
                    (n1 + n2) * a,
                    (n1 + n2) * b,
                    n1 * a + (n2 + 1) * b,
                    n2 * a + n1 * b,
                    good + (n1 + n2) * f,
                    (n1 - 1) * a + (n2 + 1) * b,
                    good + 20,
                ],
            )
        )
        add(
            "cross_month",
            ok,
            [r1, r2],
            f"{sd(d)} to {sd(e)}: {n1} in {MON[i]} x ${a} ({r1['key']}) = ${n1 * a}; {n2} in {MON[i + 1]} x ${b} ({r2['key']}) = ${n2 * b}; total ${good}. Says ${x}",
            [[r1["key"], r2["key"], fee["key"]]],
            r=room,
            d=sd(d),
            e=sd(e),
            x=x,
        )

    def g_save():
        if not pairs:
            return
        r, o = R.choice(pairs)
        a, p = r["v"]["amt"], o["v"]["pct"]
        n = o["v"]["min"] + R.choice([0, 1, 2])
        s = a * p // 100
        good = n * s
        ok = R.random() < 0.5
        x = (
            good
            if ok
            else wrongx(
                good,
                [s, (n + 1) * s, (n - 1) * s, n * (a + f) * p // 100, good + 10]
                + [n * q["v"]["amt"] * p // 100 for q in rates if q["v"]["room"] == r["v"]["room"]]
                + [n * a * q["v"]["pct"] // 100 for q in offers],
            )
        )
        add(
            "savings",
            ok,
            [r, o],
            f"{r['key']} ${a} x {p}% ({o['key']}) = ${s}; x {n} = ${good}. Says ${x}",
            r=r["v"]["room"],
            m=r["v"]["month"],
            o=o["v"]["name"],
            n=W(n),
            x=x,
        )

    def g_check():
        o = R.choice(offers)
        v = o["v"]
        n = v["min"] + R.choice([0, 1])
        lo = max(dt.date(2026, 11, 21), v["end"] - dt.timedelta(12))
        b = lo + dt.timedelta(R.randint(0, (v["end"] - lo).days))
        a0 = max(v["s0"], b + dt.timedelta(1))
        d = a0 + dt.timedelta(R.randint(0, max(0, (v["s1"] - a0).days - n)))
        ok = R.random() < 0.5
        if not ok:
            k = R.choice(["min", "book", "early", "late"])
            if k == "early" and v["s0"] - dt.timedelta(1) <= b:
                k = "late"
            if k == "min":
                n = v["min"] - 1
            if k == "book":
                b = v["end"] + dt.timedelta(R.choice([1, 2, 4]))
                d = max(d, b + dt.timedelta(1))
            if k == "early":
                d = max(b + dt.timedelta(1), v["s0"] - dt.timedelta(R.choice([1, 2, 4])))
            if k == "late":
                d = v["s1"] + dt.timedelta(R.choice([1, 2, 5]))
            if d > v["s1"] and k in ("min", "book"):
                return
        t = [
            f"book {sd(b)} by {sd(v['end'])} {'yes' if b <= v['end'] else 'NO'}",
            f"arrive {sd(d)} within {sd(v['s0'])} to {sd(v['s1'])} {'yes' if v['s0'] <= d <= v['s1'] else 'NO'}",
            f"{n} nights, minimum {v['min']} {'yes' if n >= v['min'] else 'NO'}",
        ]
        assert ok == all(q.endswith("yes") for q in t), t
        add(
            "offer_check", ok, [o], f"{o['key']}: " + "; ".join(t), b=sd(b), d=sd(d), n=W(n), o=v["name"]
        ) if n > 1 else add(
            "offer_check", ok, [o], f"{o['key']}: " + "; ".join(t), b=sd(b), d=sd(d), n="one", o=v["name"]
        )

    def g_budget():
        r = R.choice(rates)
        a = r["v"]["amt"]
        n = R.choice([2, 3, 4, 5])
        good = n * (a + f)
        ok = R.random() < 0.5
        x = good + R.choice([0, 5, 10, 20, 30]) if ok else max(n * a, good - R.choice([5, 10, 20, 30, n * f]))
        add(
            "budget",
            ok,
            [r, fee],
            f"{r['key']} ${a} + fee {fee['key']} ${f} = ${a + f}; x {n} = ${good}. ${x} {'is enough' if ok else 'is too little'}",
            r=r["v"]["room"],
            m=r["v"]["month"],
            n=W(n),
            x=x,
        )

    def g_diff():
        room = R.choice(rates)["v"]["room"]
        m, m2 = R.sample(MON, 2)
        r1, r2 = rate(room, m), rate(room, m2)
        if r1["v"]["amt"] > r2["v"]["amt"]:
            r1, r2, m, m2 = r2, r1, m2, m
        a, b = r1["v"]["amt"], r2["v"]["amt"]
        good = b - a
        ok = R.random() < 0.5
        x = good
        if not ok:
            if R.random() < 0.3:
                r1, r2, m, m2, a, b = r2, r1, m2, m, b, a
            else:
                x = wrongx(
                    good,
                    [good + 20, good - 20, good + 40, good + f]
                    + [abs(q["v"]["amt"] - a) for q in rates if q["v"]["room"] == room],
                )
        add(
            "difference",
            ok,
            [r1, r2],
            f"{m} ${a} ({r1['key']}), {m2} ${b} ({r2['key']}): {m} is ${good} {'less' if a < b else 'MORE'}. Says ${x} less",
            r=room,
            m=m,
            m2=m2,
            x=x,
        )

    def g_cheap():
        m = R.choice(MON)
        L = sorted([r for r in rates if r["v"]["month"] == m], key=lambda r: r["v"]["amt"])
        if L[0]["v"]["amt"] == L[1]["v"]["amt"]:
            return
        ok = R.random() < 0.5
        r = L[0] if ok else L[1]
        al = [[q["key"]] for q in L] + [sorted([r["key"], q["key"]]) for q in L if q is not r]
        add(
            "cheapest_room",
            ok,
            [r] + [q for q in L if q is not r],
            f"{m}: "
            + ", ".join(f"{q['v']['room']} ${q['v']['amt']} ({q['key']})" for q in L)
            + f"; lowest is {L[0]['v']['room']}",
            al if not ok else [[r["key"]]] + al[-2:],
            r=r["v"]["room"],
            m=m,
        )

    def g_sis():
        s = R.choice([q for q in oth if q["fam"] == "rate"])
        r = rate(s["v"]["room"], s["v"]["month"])
        a, b = r["v"]["amt"], s["v"]["amt"]
        if a == b:
            return
        add(
            "cheaper_sister",
            a < b,
            [r, s],
            f"ours ${a} ({r['key']}), {s['hotel']} ${b} ({s['key']}): ours is {'lower' if a < b else 'HIGHER'}",
            r=s["v"]["room"],
            m=s["v"]["month"],
            h=s["hotel"],
        )

    plan = [g_full, g_full, g_full, g_cross, g_cross, g_save, g_check, g_check, g_budget, g_diff, g_cheap, g_sis]
    for g in plan * repeat:
        g()
    seen = set()
    out = [s for s in out if not (s["text"] in seen or seen.add(s["text"]))]
    R.shuffle(out)
    return out


def row(split, seed, i, repeat=1):
    R = random.Random(f"multi-{split}-{seed}-{i}")
    own, oth, hotel, group, cat = world(R, split)
    return dict(
        id=f"multi-{split}-{seed}-{i:04d}",
        hotel=hotel,
        group=group,
        catalog=cat,
        statements=specs(R, own, oth, split, repeat),
    )


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("split", choices=["train", "test"])
    ap.add_argument("rows", type=int)
    ap.add_argument("seed", type=int)
    ap.add_argument("out", help="JSON-lines file to write")
    ap.add_argument("--repeat", type=int, default=1)
    a = ap.parse_args()
    D = [row(a.split, a.seed, i, a.repeat) for i in range(a.rows)]
    with open(a.out, "w") as f:
        f.write("".join(json.dumps(r) + "\n" for r in D))
    S = [s for r in D for s in r["statements"]]
    print(
        len(D),
        "rows",
        len(S),
        "statements",
        dict(collections.Counter(s["relation"] for s in S)),
        dict(collections.Counter(s["type"] for s in S)),
    )


if __name__ == "__main__":
    main()
