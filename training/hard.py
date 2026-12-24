#!/usr/bin/env python3
"""hard.py <train|dev|test> <rows> <seed> <out.jsonl>

Harder single claims: totals, discounts, months, deadlines, eligibility, limits, and true facts with an extra
unsupported detail. The patterns come from mistakes on development emails; no text from them is used.
Code computes every answer. The stock model only phrases the sentence, and code checks the key words are in it.
"""

import argparse
import datetime as dt
import random

import build as b
import world as w

MON = ["January", "February", "March", "April"]
T3 = ["Silver", "Gold", "Platinum"]
SPECIAL = {
    (12, 24): "Christmas Eve",
    (12, 31): "New Year's Eve",
    (1, 1): "New Year's Day",
    (2, 14): "Valentine's Day",
    (12, 25): "Christmas Day",
}


def rec_date(d):
    return f"{d:%b} {d.day}, {d.year}"


def say_date(R, d):
    o = [
        f"{d:%B} {d.day}",
        f"{d.day} {d:%B}",
        f"{d:%b} {d.day}",
        f"the {d.day}{'th' if 10 <= d.day <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(d.day % 10, 'th')} of {d:%B}",
    ]
    s = SPECIAL.get((d.month, d.day))
    nxt = d + dt.timedelta(1)
    if nxt.day == 1:
        o += [f"the last day of {d:%B}"] * 2
    return R.choice(o + ([s] * 4 if s else []))


def pick_date(R, a, z):
    ds = [a + dt.timedelta(i) for i in range((z - a).days + 1)]
    sp = [d for d in ds if (d.month, d.day) in SPECIAL or (d + dt.timedelta(1)).day == 1]
    return R.choice(sp) if sp and R.random() < 0.35 else R.choice(ds)


def hotel_records(R, hi, name, club, own, split):
    """Returns records with structured values."""
    N = w.NAMES[split]
    out = []

    def add(fam, v, text):
        out.append(dict(h=hi, hotel=name, fam=fam, v=v, body=text))

    for room in R.sample(w.ROOMS, 2 if own else 1):
        for m, a in zip(MON[: 3 if own else 1], R.sample(range(120, 400, 20), 3)):
            add("rate", dict(room=room, month=m, amt=a), f"{room} room rate ${a} per night for stays in {m}.")
    fee = R.choice([15, 20, 25, 30, 35, 40])
    add(
        "destfee",
        dict(amt=fee),
        f"destination fee ${fee} per night (mandatory, charged on every stay, not in the room rate).",
    )
    names = R.sample(N["offers"], 3 if own else 1)
    for n in names:
        end = pick_date(R, dt.date(2026, 12, 5), dt.date(2027, 2, 10))
        s0 = end - dt.timedelta(R.randint(0, 25))
        s1 = end + dt.timedelta(R.randint(14, 60))
        v = dict(name=n, pct=R.choice([10, 15, 20, 25, 30]), min=R.choice([2, 3, 4]), end=end, s0=s0, s1=s1)
        add(
            "offer",
            v,
            f'Offer "{n}": {v["pct"]}% off room rates; minimum stay {v["min"]} nights; book by {rec_date(end)}; stays {rec_date(s0)} to {rec_date(s1)}.',
        )
    fams = [
        "pool",
        "gym",
        "breakfast",
        "pets",
        "shuttle",
        "restaurant",
        "meeting",
        "spa",
        "times",
        "location",
        "roomservice",
    ] + (["kids", "cancel", "wine", "ev"] if split != "train" else [])
    for f in R.sample(fams, 9 if own else 4):
        v = w.F[f].sample(R)
        v.update(club=club)
        if f == "location":
            v["place"] = R.choice(N["places"])
        add(f, v, w.F[f].body(v))
    return out


def world(R, split):
    N = w.NAMES[split]
    group, club = R.choice(N["groups"])
    hs = R.sample([(c, s) for c in N["cities"] for s in N["spots"]], 3)
    recs = []
    for i, (c, s) in enumerate(hs):
        recs += hotel_records(R, i, f"{group} {c} {s}", club, i == 0, split)
    tier = R.choice(T3)
    t = R.choice([14, 15, 16])
    recs.append(
        dict(
            h=-1,
            hotel="All hotels",
            fam="elitelate",
            v=dict(tier=tier, t=t),
            body=f'Loyalty benefit "Late checkout": until {w.clock(t)}, for {tier} members and above (tiers: Silver, Gold, Platinum); subject to availability.',
        )
    )
    p = R.choice([5, 10])
    recs.append(
        dict(
            h=-1,
            hotel="All hotels",
            fam="memberrate",
            v=dict(p=p, club=club),
            body=f'Loyalty benefit "Member Rate": {club} members save {p}% when they book direct.',
        )
    )
    for r, k in zip(recs, sorted(R.sample(range(1, 3 * len(recs)), len(recs)))):
        r["key"] = f"F{k}"
        r["text"] = f"{r['key']}. {r['hotel']}{' (US)' if r['h'] >= 0 else ''}: {r['body']}"
    own = [r for r in recs if r["h"] < 1]
    oth = [r for r in recs if r["h"] > 0]
    cat = (
        "Records for this hotel, its brand and the whole group:\n"
        + "\n".join(r["text"] for r in own)
        + "\n\nRecords for other hotels, brands or regions:\n"
        + "\n".join(r["text"] for r in oth)
    )
    return dict(own=own, oth=oth, catalog=cat, hotel=f"{group} {hs[0][0]} {hs[0][1]}", group=group, club=club)


def specs(R, W):
    out = []

    def every(f):
        return [r for r in W["own"] if r["fam"] == f]

    def one(f):
        return (every(f) or [None])[0]

    def add(kind, ok, need, mean, must, fams, alt=(), rel=None):
        keys = [r["key"] for r in need]
        rel = rel or ("same" if ok else "conflicts")
        acc = [sorted(keys)]
        if rel == "conflicts":
            acc += [[k] for k in keys] + [sorted(a) for a in alt]
        if rel == "same":
            acc += [sorted(a) for a in alt]
        if rel == "not_covered":
            keys, acc = [], [[]]
        out.append(
            dict(
                type=kind,
                relation=rel,
                keys=keys,
                accept=acc,
                meaning=mean,
                must=must,
                fams=fams,
                new_kind=any(f in w.NEW_FAMS for f in fams),
            )
        )

    rates, fee, offers = every("rate"), one("destfee"), every("offer")

    def coin():
        return R.random() < 0.5

    def g_total():
        r = R.choice(rates)
        a, f = r["v"]["amt"], fee["v"]["amt"]
        ok = coin()
        others = [x["v"]["amt"] + f for x in rates if x["v"]["amt"] != a] + [a, a + 2 * f, a + f + 10]
        x = a + f if ok else R.choice([o for o in others if o != a + f])
        add(
            "total_with_fee",
            ok,
            [r, fee],
            f"In {r['v']['month']}, the {r['v']['room']} room comes to ${x} a night with the destination fee included",
            [r["v"]["room"], r["v"]["month"], f"${x}", "destination fee"],
            ["rate", "destfee"],
        )

    def g_stay():
        r = R.choice(rates)
        n = R.choice([2, 3, 4])
        a = r["v"]["amt"]
        ok = coin()
        x = (
            a * n
            if ok
            else R.choice(
                [a * (n + 1), a * n - 40, a * n + 60] + [q["v"]["amt"] * n for q in rates if q["v"]["amt"] != a]
            )
        )
        add(
            "stay_total",
            ok,
            [r],
            f"{w.word(n)} nights in the {r['v']['room']} room in {r['v']['month']} cost ${x} before the destination fee",
            [f"{w.word(n)} nights", r["v"]["room"], r["v"]["month"], f"${x}", "before the destination fee"],
            ["rate", "destfee"],
            [[r["key"], fee["key"]]],
        )

    def g_disc():
        pairs = [
            (r, o)
            for r in rates
            for o in offers
            if o["v"]["s0"] <= dt.date(2027, MON.index(r["v"]["month"]) + 1, 12)
            and dt.date(2027, MON.index(r["v"]["month"]) + 1, 18) <= o["v"]["s1"]
        ]
        if not pairs:
            return
        r, o = R.choice(pairs)
        a, p = r["v"]["amt"], o["v"]["pct"]
        good = a * (100 - p) // 100
        ok = coin()
        wrong = (
            [a * (100 - q["v"]["pct"]) // 100 for q in offers]
            + [q["v"]["amt"] * (100 - p) // 100 for q in rates]
            + [a - p]
        )
        wrong = [q for q in wrong if q != good]
        x = good if ok or not wrong else R.choice(wrong)
        add(
            "price_after_offer",
            x == good,
            [r, o],
            f"With the offer called {o['v']['name']}, the {r['v']['room']} room in {r['v']['month']} drops to ${x} a night",
            [o["v"]["name"], r["v"]["room"], r["v"]["month"], f"${x}"],
            ["rate", "offer"],
        )

    def g_month():
        r = R.choice(rates)
        ok = coin()
        x = (
            r["v"]["amt"]
            if ok
            else R.choice([q["v"]["amt"] for q in rates if q["v"]["room"] == r["v"]["room"] and q is not r])
        )
        add(
            "rate_by_month",
            ok,
            [r],
            f"The {r['v']['room']} room is ${x} a night in {r['v']['month']}",
            [r["v"]["room"], r["v"]["month"], f"${x}"],
            ["rate"],
        )

    def g_deadline():
        o = R.choice(offers)
        e = o["v"]["end"]
        ok = coin()
        d = e if ok else e + dt.timedelta(R.choice([1, 2, 3, 5, 7, 10]))
        t = say_date(R, d)
        add(
            "booking_deadline",
            ok,
            [o],
            f"Guests can book the offer called {o['v']['name']} until {t}",
            [o["v"]["name"], t],
            ["offer"],
        )

    def g_inside():
        o = R.choice(offers)
        v = o["v"]
        ok = coin()
        d = (
            pick_date(R, v["s0"], v["s1"] - dt.timedelta(5))
            if ok
            else R.choice([v["s1"] + dt.timedelta(R.randint(2, 20)), v["s0"] - dt.timedelta(R.randint(2, 15))])
        )
        t = say_date(R, d)
        y = R.choice(["arriving on"])
        add("arrival_date", ok, [o], f"Guests {y} {t} can use the offer called {v['name']}", [v["name"], t], ["offer"])

    def g_min():
        o = R.choice(offers)
        m = o["v"]["min"]
        ok = coin()
        n = m + R.choice([0, 1, 2]) if ok else R.randint(1, m - 1)
        t = {1: "one-night", 2: "two-night", 3: "three-night", 4: "four-night", 5: "five-night", 6: "six-night"}[n]
        add(
            "minimum_stay",
            ok,
            [o],
            f"A {t} stay qualifies for the offer called {o['v']['name']}",
            [t, o["v"]["name"]],
            ["offer"],
        )

    def g_tier():
        r = one("elitelate")
        k = T3.index(r["v"]["tier"])
        i = R.randrange(3)
        ok = i >= k
        add(
            "member_level",
            ok,
            [r],
            f"{T3[i]} members can ask for late checkout until {w.clock(r['v']['t'])}, subject to availability",
            [T3[i] + " members", "late checkout", w.clock(r["v"]["t"]).replace("pm", "PM")],
            ["elitelate"],
        )

    def lim(fam, fn):
        def g():
            r = one(fam)
            if r and r["v"].get("avail") is not False:
                ok = coin()
                m, must = fn(r["v"], ok)
                add("limit_applied", ok, [r], m, must, [fam])

        return g

    def half(h):
        return f"{h - 12}:30 PM"

    L = [
        lim(
            "pool",
            lambda v, ok: (lambda t: (f"Guests can still be swimming in the pool at {t}", ["pool", t]))(
                half(v["close"] - (R.choice([1, 2]) if ok else 0) if v["close"] < 24 else 21)
            ),
        ),
        lim(
            "pets",
            lambda v, ok: (lambda n: (f"A {n}-pound dog is welcome", [f"{n}-pound", "dog"]))(
                v["lb"] - R.choice([5, 8, 12]) if ok else v["lb"] + R.choice([5, 10, 20])
            ),
        ),
        lim(
            "meeting",
            lambda v, ok: (lambda n: (f"A meeting of {n} people fits in the meeting space", ["meeting", str(n)]))(
                v["cap"] - R.choice([5, 10, 15]) if ok else v["cap"] + R.choice([10, 15, 25])
            ),
        ),
        lim(
            "breakfast",
            lambda v, ok: (lambda t: (f"Guests who come down at {t} can still get breakfast", ["breakfast", t]))(
                f"{v['end'] - 1 if ok else v['end']}:30 AM"
            ),
        ),
        lim(
            "restaurant",
            lambda v, ok: (lambda d: (f"The restaurant serves dinner on {d}s", ["dinner", d + "s"]))(
                R.choice([d for d in ["Monday", "Tuesday", "Sunday", "Thursday"] if d != v["off"]]) if ok else v["off"]
            ),
        ),
        lim(
            "spa",
            lambda v, ok: (lambda t: (f"The spa is still open at {t}", ["spa", t]))(
                half(v["close"] - (1 if ok else 0))
            ),
        ),
        lim(
            "kids",
            lambda v, ok: (
                lambda a: (f"A {a}-year-old eats free with a paying adult", [f"{a}-year-old", "paying adult"])
            )(v["age"] - R.choice([0, 1, 2]) if ok else v["age"] + R.choice([1, 2, 3])),
        ),
        lim(
            "cancel",
            lambda v, ok: (
                lambda h: (f"Guests who cancel {h} hours before arrival pay nothing", ["cancel", f"{h} hours before"])
            )(v["h"] + R.choice([6, 12, 24]) if ok else v["h"] - R.choice([4, 6, 12])),
        ),
    ]

    def g_extra():
        r = R.choice(
            [
                r
                for r in W["own"]
                if r["fam"] in w.F
                and w.F[r["fam"]].facets
                and r["fam"] != "location"
                and r["v"].get("avail") is not False
                and b.true_claim(R, r)
            ]
            or [None]
        )
        if not r:
            return
        _, c = b.true_claim(R, r)
        m, must = R.choice(w.F[r["fam"]].facets)
        add(
            "true_plus_unsupported",
            None,
            [],
            c[0] + "; and " + m[0].lower() + m[1:],
            c[1] + must,
            [r["fam"]],
            rel="not_covered",
        )

    def g_plain():
        r = R.choice([r for r in W["own"] if r["fam"] in w.F and r["h"] == 0 and r["fam"] != "destfee"])
        x = b.true_claim(R, r) if coin() else None
        if x:
            add("plain", True, [r], x[1][0], x[1][1], [r["fam"]])
        else:
            x = b.false_claim(R, r)
            if x:
                add("plain", False, [r], x[1][0], x[1][1], [r["fam"]])

    plan = [
        g_total,
        g_disc,
        R.choice([g_stay, g_month]),
        g_deadline,
        g_inside,
        R.choice([g_min, g_tier]),
        R.choice(L),
        R.choice(L),
        g_extra,
        g_plain,
    ]
    for g in plan:
        g()
    seen = set()
    out[:] = [s for s in out if not (s["meaning"] in seen or seen.add(s["meaning"]))]
    R.shuffle(out)
    return out


def row(split, seed, i):
    R = random.Random(f"hard-{split}-{seed}-{i}")
    W = world(R, split)
    ss = specs(R, W)
    n = len(ss)
    ss = b.write(R, ss)
    return dict(
        id=f"hard-{split}-{seed}-{i:04d}",
        hotel=W["hotel"],
        group=W["group"],
        catalog=W["catalog"],
        records=len(W["own"]) + len(W["oth"]),
        statements=ss,
        dropped=n - len(ss),
    )


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("split", choices=["train", "dev", "test"])
    ap.add_argument("rows", type=int)
    ap.add_argument("seed", type=int)
    ap.add_argument("out", help="JSON-lines file to write")
    a = ap.parse_args()
    b.run(lambda i: row(a.split, a.seed, i), a.rows, a.out)


if __name__ == "__main__":
    main()
