"""Made-up hotels, records and claims, as data. Nothing here comes from a real hotel or an AI model.

F holds the kinds of facts: how to draw one, how its record reads, and how a true claim about it reads.
NAMES holds the hotel, city, offer and place names. Training and test names do not overlap.
"""

W = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split()


def word(n):
    return W[n] if n <= 20 else str(n)


def clock(h):  # 24h -> record style
    return "midnight" if h == 24 else "noon" if h == 12 else f"{h if h < 12 else h - 12} {'am' if h < 12 else 'pm'}"


def say_time(R, h):
    if h in (12, 24):
        return clock(h)
    n = h if h < 12 else h - 12
    ap = "AM" if h < 12 else "PM"
    part = "in the morning" if h < 12 else "in the afternoon" if h < 17 else "in the evening" if h < 21 else "at night"
    return R.choice([f"{n} {ap}", f"{n} {ap}", f"{n}:00 {ap}", f"{word(n)} {part}"])


def say_pct(R, p):
    o = [f"{p}% off", f"{p}% off", f"{p} percent off"] + {
        25: ["a quarter off"],
        20: ["a fifth off"],
        50: ["half off"],
        10: ["a tenth off"],
    }.get(p, [])
    return R.choice(o)


def num(R, n):
    return R.choice([str(n), word(n)]) if n <= 20 else str(n)


class Fam:
    """body(v): record text. slots: name -> (options, claim(R,v) -> (plain meaning, [phrases that must appear]))"""

    def __init__(s, name, kw, sample, body, slots, facets=(), group=False):
        s.name, s.kw, s.sample, s.body, s.slots, s.facets, s.group = name, kw, sample, body, slots, list(facets), group


def on(v):
    return v.get("avail", True)


F = {}


def fam(*a, **k):
    f = Fam(*a, **k)
    F[f.name] = f


PCT = [10, 15, 20, 25, 30]
NIGHTS = [2, 3, 4, 5]
ROOMS = ["King", "Two Queens", "Corner King", "Studio Suite", "Garden Room", "Loft"]
for i, rm in enumerate(ROOMS):
    fam(
        f"rate_{i}",
        r"\brate|\$\d+ (a|per) night",
        lambda R: dict(amt=R.randrange(119, 389, 10)),
        lambda v, rm=rm: f"{rm} room rate ${v['amt']} per night.",
        {
            "amt": (
                list(range(119, 389, 10)),
                lambda R, v, rm=rm: (f"The {rm} room costs ${v['amt']} per night", [rm, f"${v['amt']}"]),
            )
        },
        [],
    )
fam(
    "parking",
    r"park",
    lambda R: dict(kind=R.choice(["free", "paid", "paid"]), amt=R.randrange(12, 48, 3)),
    lambda v: (
        "Self-parking: offered, free for every guest. Surface lot beside the hotel."
        if v["kind"] == "free"
        else f"Self-parking: offered, not free. Self-parking garage, ${v['amt']} per night."
    ),
    {
        "kind": (
            ["free", "paid"],
            lambda R, v: (
                ("Self-parking is free for guests", [R.choice(["free", "complimentary"]), "parking"])
                if v["kind"] == "free"
                else None
            ),
        ),
        "amt": (
            list(range(12, 48, 3)),
            lambda R, v: (
                (f"Self-parking costs ${v['amt']} per night", [f"${v['amt']}", "parking"])
                if v["kind"] == "paid"
                else None
            ),
        ),
    },
    [
        ("Self-parking comes with in-and-out privileges all day", ["in-and-out"]),
        ("Self-parking spaces are extra wide for large trucks", ["extra wide", "parking"]),
    ],
)
fam(
    "destfee",
    r"resort fee|destination fee",
    lambda R: dict(kind=R.choice(["none", "some"]), amt=R.choice([19, 25, 29, 35, 39])),
    lambda v: (
        "No destination or resort fee."
        if v["kind"] == "none"
        else f"destination fee ${v['amt']} per night (mandatory, charged on every stay)."
    ),
    {
        "kind": (
            ["none", "some"],
            lambda R, v: (
                ("The hotel charges no resort fee", [R.choice(["no resort fee", "no destination fee"])])
                if v["kind"] == "none"
                else None
            ),
        ),
        "amt": (
            [19, 25, 29, 35, 39],
            lambda R, v: (
                (f"A ${v['amt']} nightly destination fee applies", [f"${v['amt']}", "destination fee"])
                if v["kind"] == "some"
                else None
            ),
        ),
    },
)
DAYSETS = {
    "Sunday to Thursday": "Sunday, Monday, Tuesday, Wednesday, Thursday",
    "Friday and Saturday": "Friday, Saturday",
    "any night of the week": "every day",
}


def offer_name(v):
    return v["name"]


fam(
    "offer_pct",
    r"%|percent off",
    lambda R: dict(pct=R.choice(PCT), min=R.choice(NIGHTS), days=R.choice(list(DAYSETS)[:2])),
    lambda v: (
        f'Offer "{v["name"]}": {v["pct"]}% off; minimum stay {v["min"]} nights; stay nights {DAYSETS[v["days"]]}. Terms: {v["pct"]}% off qualifying stays.'
    ),
    {
        "pct": (
            PCT,
            lambda R, v: (f"The offer called {v['name']} gives {v['pct']}% off", [v["name"], say_pct(R, v["pct"])]),
        ),
        "min": (
            NIGHTS,
            lambda R, v: (
                f"The offer called {v['name']} needs a stay of at least {v['min']} nights",
                [v["name"], f"{num(R, v['min'])} nights"],
            ),
        ),
        "days": (
            list(DAYSETS),
            lambda R, v: (
                f"The offer called {v['name']} is good for stays {'on ' if 'Friday' in v['days'] else ''}{v['days']}",
                [v["name"], v["days"]],
            ),
        ),
    },
    [
        ("The offer called {name} includes a welcome drink", ["{name}", "welcome drink"]),
        ("The offer called {name} can be combined with group rates", ["{name}", "group rates"]),
    ],
)
fam(
    "offer_pkg",
    r"package",
    lambda R: dict(price=R.randrange(299, 699, 20), n=R.choice([2, 3, 4])),
    lambda v: (
        f'Offer "{v["name"]}": package price ${v["price"]} for {v["n"]} nights; minimum stay {v["n"]} nights. Terms: {v["n"]}-night package, one room.'
    ),
    {
        "price": (
            list(range(299, 699, 20)),
            lambda R, v: (f"The package called {v['name']} costs ${v['price']}", [v["name"], f"${v['price']}"]),
        ),
        "n": (
            [2, 3, 4],
            lambda R, v: (
                f"The package called {v['name']} covers {v['n']} nights",
                [v["name"], f"{num(R, v['n'])} nights"],
            ),
        ),
    },
    [("The package called {name} includes theater tickets", ["{name}", "theater tickets"])],
)
ORD = {3: "third", 4: "fourth", 5: "fifth"}
fam(
    "offer_nth",
    r"night free",
    lambda R: dict(n=R.choice([3, 4, 5])),
    lambda v: (
        f'Offer "{v["name"]}": {ORD[v["n"]]} night free; minimum stay {v["n"]} nights. Terms: Stay {v["n"]} consecutive nights, pay for {v["n"] - 1}.'
    ),
    {
        "n": (
            [3, 4, 5],
            lambda R, v: (
                f"With the offer called {v['name']}, guests stay {v['n']} nights and pay for {v['n'] - 1}",
                [v["name"]]
                + R.choice([[f"{ORD[v['n']]} night free"], [f"stay {word(v['n'])}", f"pay for {word(v['n'] - 1)}"]]),
            ),
        )
    },
)


def amen(name, label, kw, opts, txt, slots, facets, p=0.8, none="", charge="free for every guest"):
    fam(
        name,
        kw,
        lambda R: dict(avail=R.random() < p, **{k: R.choice(o) for k, o in opts.items()}),
        lambda v: f"{label}: offered, {charge}. {txt(v)}" if v["avail"] else f"{label}: not offered. {none}",
        {**slots},
        facets,
    )


def gated(c):
    return lambda R, v: c(R, v) if on(v) else None


amen(
    "pool",
    "Pool",
    r"\bpool|swim",
    dict(kind=["indoor", "outdoor", "rooftop"], close=[20, 21, 22, 23]),
    lambda v: f"{v['kind'].capitalize()} pool, open 7 am to {clock(v['close'])} daily.",
    {
        "kind": (
            ["indoor", "outdoor", "rooftop"],
            gated(lambda R, v: (f"The hotel has an {v['kind']} pool", [f"{v['kind']} pool"])),
        ),
        "close": (
            [20, 21, 22, 23],
            gated(lambda R, v: (f"The pool is open until {clock(v['close'])}", ["pool", say_time(R, v["close"])])),
        ),
        "avail": ([True, False], None),
    },
    [
        ("The pool has a splash area for children", ["pool", "splash"]),
        ("The pool has marked lap lanes", ["pool", "lap lanes"]),
    ],
    none="No pool on property.",
)
amen(
    "gym",
    "Fitness center",
    r"\bgym|fitness|workout",
    dict(hours=["24h", "6-22", "5-23"]),
    lambda v: {
        "24h": "24-hour fitness center.",
        "6-22": "Fitness center, open 6 am to 10 pm.",
        "5-23": "Fitness center, open 5 am to 11 pm.",
    }[v["hours"]],
    {
        "hours": (
            ["24h", "6-22", "5-23"],
            gated(
                lambda R, v: {
                    "24h": (
                        "The fitness center is open 24 hours a day",
                        ["fitness center", R.choice(["24 hours", "around the clock"])],
                    ),
                    "6-22": ("The fitness center is open from 6 AM to 10 PM", ["fitness center", "6 AM", "10 PM"]),
                    "5-23": ("The fitness center is open from 5 AM to 11 PM", ["fitness center", "5 AM", "11 PM"]),
                }[v["hours"]]
            ),
        ),
        "avail": ([True, False], None),
    },
    [
        ("The fitness center runs guided yoga classes", ["fitness center", "yoga"]),
        ("The fitness center has rowing machines", ["fitness center", "rowing machines"]),
    ],
    p=0.9,
    none="No fitness center.",
)
fam(
    "breakfast",
    r"breakfast",
    lambda R: dict(kind=R.choice(["free", "paid"]), end=R.choice([9, 10, 11])),
    lambda v: (
        f"Breakfast: offered, {'free for every guest' if v['kind'] == 'free' else 'not free'}. {'Hot breakfast buffet' if v['kind'] == 'free' else 'Breakfast is available for purchase and is not included in standard rates'}; served 6 am to {clock(v['end'])}."
    ),
    {
        "kind": (
            ["free", "paid"],
            lambda R, v: (
                (
                    "Breakfast is free for every guest",
                    ["breakfast", R.choice(["free", "complimentary", "on the house"])],
                )
                if v["kind"] == "free"
                else (
                    "Breakfast is sold separately from the room rate",
                    ["breakfast", R.choice(["for purchase", "separately"])],
                )
            ),
        ),
        "end": (
            [9, 10, 11],
            lambda R, v: (f"Breakfast is served until {clock(v['end'])}", ["breakfast", say_time(R, v["end"])]),
        ),
    },
    [
        ("Breakfast has gluten-free pancakes", ["breakfast", "gluten-free"]),
        ("Breakfast has a made-to-order omelet station", ["breakfast", "omelet"]),
    ],
)
fam(
    "wifi",
    r"wi-?fi",
    lambda R: dict(tier=R.choice(["free", "free", "paid"]), amt=R.choice([8, 10, 12, 15])),
    lambda v: (
        "Wi-Fi: offered, free for every guest. Complimentary Wi-Fi throughout the hotel."
        if v["tier"] == "free"
        else f"Wi-Fi: offered, not free. In-room Wi-Fi ${v['amt']} per day."
    ),
    {
        "tier": (
            ["free", "paid"],
            lambda R, v: (
                ("Wi-Fi is free for guests", ["Wi-Fi", R.choice(["free", "complimentary"])])
                if v["tier"] == "free"
                else None
            ),
        ),
        "amt": (
            [8, 10, 12, 15],
            lambda R, v: (
                (f"In-room Wi-Fi costs ${v['amt']} a day", ["Wi-Fi", f"${v['amt']}"]) if v["tier"] == "paid" else None
            ),
        ),
    },
    [("The Wi-Fi runs at 500 Mbps", ["Wi-Fi", "500 Mbps"])],
)
fam(
    "pets",
    r"\bpets?\b|\bdogs?\b",
    lambda R: dict(
        avail=R.random() < 0.75, amt=R.choice([25, 35, 50, 75]), n=R.choice([1, 2, 3]), lb=R.choice([30, 40, 50, 75])
    ),
    lambda v: (
        f"Pet-friendly: offered, not free. Up to {v['n']} {'dog' if v['n'] == 1 else 'dogs'} per room, {v['lb']} lb maximum each; ${v['amt']} per stay."
        if v["avail"]
        else "Pet-friendly: not offered. Pets are not permitted (service animals welcome)."
    ),
    {
        "amt": (
            [25, 35, 50, 75],
            gated(lambda R, v: (f"Bringing a dog costs ${v['amt']} per stay", ["dog", f"${v['amt']}"])),
        ),
        "lb": (
            [30, 40, 50, 75],
            gated(lambda R, v: (f"Dogs up to {v['lb']} pounds are welcome", ["dog", f"{v['lb']} pounds"])),
        ),
        "n": (
            [1, 2, 3],
            gated(
                lambda R, v: (f"Guests may bring up to {v['n']} dogs", [f"{word(v['n'])} dogs"]) if v["n"] > 1 else None
            ),
        ),
        "avail": ([True, False], None),
    },
    [("Dogs get a bed and a treat at check-in", ["dog", "treat"]), ("There is a fenced dog run on site", ["dog run"])],
)
amen(
    "shuttle",
    "Airport shuttle",
    r"shuttle",
    dict(every=[20, 30, 45, 60], end=[21, 22, 23, 24]),
    lambda v: f"Free airport shuttle every {v['every']} minutes, 5 am to {clock(v['end'])}.",
    {
        "every": (
            [20, 30, 45, 60],
            gated(
                lambda R, v: (
                    f"The free airport shuttle runs every {v['every']} minutes",
                    ["shuttle", f"every {v['every']} minutes"],
                )
            ),
        ),
        "end": (
            [21, 22, 23, 24],
            gated(
                lambda R, v: (f"The airport shuttle runs until {clock(v['end'])}", ["shuttle", say_time(R, v["end"])])
            ),
        ),
        "avail": ([True, False], None),
    },
    [
        ("The shuttle also stops at the stadium", ["shuttle", "stadium"]),
        ("The shuttle has a wheelchair lift", ["shuttle", "wheelchair lift"]),
    ],
    p=0.6,
    none="No airport shuttle.",
)
fam(
    "location",
    r"walk|minutes",
    lambda R: dict(w=R.choice([3, 5, 7, 9, 12, 15, 18])),
    lambda v: f"Location: {v['place']} is {v['w']} minutes' walk from the hotel.",
    {
        "w": (
            [3, 5, 7, 9, 12, 15, 18],
            lambda R, v: (
                f"{v['place']} is a {v['w']}-minute walk away",
                [v["place"], R.choice([f"{v['w']}-minute walk", f"{word(v['w'])}-minute walk", f"{v['w']} minutes"])],
            ),
        )
    },
    [
        ("The aquarium is a 6-minute walk away", ["aquarium", "6-minute walk"]),
        ("The ferry terminal is a 10-minute walk away", ["ferry terminal", "10-minute walk"]),
    ],
)
fam(
    "restaurant",
    r"restaurant|dinner",
    lambda R: dict(close=R.choice([21, 22, 23]), off=R.choice(["Monday", "Tuesday", "Sunday"])),
    lambda v: f"Restaurant: offered, not free. Dinner from 5 pm to {clock(v['close'])}; closed on {v['off']}s.",
    {
        "close": (
            [21, 22, 23],
            lambda R, v: (
                f"The restaurant serves dinner until {clock(v['close'])}",
                ["dinner", say_time(R, v["close"])],
            ),
        ),
        "off": (
            ["Monday", "Tuesday", "Sunday", "never"],
            lambda R, v: (
                (
                    "The restaurant serves dinner every night of the week",
                    ["dinner", R.choice(["every night", "seven nights a week"])],
                )
                if v["off"] == "never"
                else None
            ),
        ),
    },
    [
        ("The restaurant has live jazz", ["restaurant", "live jazz"]),
        ("The restaurant has a private dining room", ["private dining room"]),
    ],
)
fam(
    "meeting",
    r"meeting",
    lambda R: dict(n=R.choice([2, 3, 4, 5, 6, 8]), cap=R.choice([40, 60, 80, 120, 150])),
    lambda v: (
        f"Meeting space: offered, not free. {word(v['n']).capitalize()} meeting rooms for up to {v['cap']} guests."
    ),
    {
        "n": (
            [2, 3, 4, 5, 6, 8],
            lambda R, v: (f"The hotel has {v['n']} meeting rooms", [f"{num(R, v['n'])} meeting rooms"]),
        ),
        "cap": (
            [40, 60, 80, 120, 150],
            lambda R, v: (f"The meeting space holds up to {v['cap']} guests", ["meeting", str(v["cap"])]),
        ),
    },
    [("Every meeting room has a built-in projector", ["meeting room", "projector"])],
)
amen(
    "spa",
    "Spa",
    r"\bspa\b|massage",
    dict(close=[18, 19, 20, 21]),
    lambda v: f"Full-service spa, open 9 am to {clock(v['close'])}; treatments charged.",
    {
        "close": (
            [18, 19, 20, 21],
            gated(lambda R, v: (f"The spa is open until {clock(v['close'])}", ["spa", say_time(R, v["close"])])),
        ),
        "avail": ([True, False], None),
    },
    [
        ("The spa has a couples' suite", ["spa", "couples"]),
        ("The spa has a eucalyptus steam room", ["spa", "steam room"]),
    ],
    p=0.6,
    none="No spa on property.",
    charge="not free",
)
fam(
    "times",
    r"check-?in|check-?out",
    lambda R: dict(i=R.choice([14, 15, 16]), o=R.choice([10, 11, 12])),
    lambda v: f"Standard check-in from {clock(v['i'])}; standard checkout by {clock(v['o'])}.",
    {
        "i": ([14, 15, 16], lambda R, v: (f"Check-in starts at {clock(v['i'])}", ["check-in", say_time(R, v["i"])])),
        "o": (
            [10, 11, 12],
            lambda R, v: (f"Standard checkout is at {clock(v['o'])}", ["standard checkout", say_time(R, v["o"])]),
        ),
    },
    [("Luggage storage is available after checkout", ["luggage"])],
)
amen(
    "roomservice",
    "Room service",
    r"room service",
    dict(h=["24h", "22", "23"]),
    lambda v: (
        "24-hour room service; charged."
        if v["h"] == "24h"
        else f"Room service from 6 am to {clock(int(v['h']))}; charged."
    ),
    {
        "h": (
            ["24h", "22", "23"],
            gated(
                lambda R, v: (
                    (
                        "Room service runs 24 hours a day",
                        ["room service", R.choice(["24 hours", "around the clock", "all night"])],
                    )
                    if v["h"] == "24h"
                    else (f"Room service runs until {clock(int(v['h']))}", ["room service", say_time(R, int(v["h"]))])
                )
            ),
        ),
        "avail": ([True, False], None),
    },
    [("Room service has a children's menu", ["room service", "children"])],
    p=0.6,
    none="No room service.",
    charge="not free",
)
# Group-wide loyalty records
TIERS = ["Silver", "Gold", "Platinum"]
fam(
    "memberrate",
    r"members? sav",
    lambda R: dict(p=R.choice([5, 8, 10, 12])),
    lambda v: (
        f'Loyalty benefit "Member Rate": members save {v["p"]}%. Conditions: Book direct while signed in as a {v["club"]} member.'
    ),
    {
        "p": (
            [5, 8, 10, 12],
            lambda R, v: (
                f"{v['club']} members save {v['p']}% when they book direct",
                ["members", R.choice([f"{v['p']}%", f"{v['p']} percent"])],
            ),
        )
    },
    group=True,
)
fam(
    "elitelate",
    r"late checkout",
    lambda R: dict(t=R.choice([14, 15, 16]), tier=R.choice(TIERS[1:])),
    lambda v: (
        f'Loyalty benefit "Late checkout": late checkout, for {v["tier"]} members and above. Conditions: {clock(v["t"])}; subject to availability.'
    ),
    {
        "t": (
            [14, 15, 16],
            lambda R, v: (
                f"{v['tier']} members get late checkout until {clock(v['t'])}, subject to availability",
                [v["tier"], "late checkout", say_time(R, v["t"])],
            ),
        ),
        "tier": (
            TIERS,
            lambda R, v: (
                (
                    f"{v['tier']} members get late checkout, subject to availability",
                    [v["tier"] + " members", "late checkout"],
                )
                if v["tier"] != "Platinum"
                else None
            ),
        ),
    },
    group=True,
)
fam(
    "points",
    r"points",
    lambda R: dict(k=R.choice([1000, 1500, 2000, 2500, 5000])),
    lambda v: (
        f'Loyalty benefit "Stay Bonus": {v["k"]:,} bonus points per stay, for {v["club"]} members. Conditions: Registration required.'
    ),
    {
        "k": (
            [1000, 1500, 2000, 2500, 5000],
            lambda R, v: (
                f"Registered {v['club']} members earn {v['k']:,} bonus points per stay",
                [f"{v['k']:,}", "points"],
            ),
        )
    },
    group=True,
)
TRAIN_FAMS = list(F)
# Kinds of facts that appear ONLY in the test set
fam(
    "kids",
    r"\bkids?\b|children",
    lambda R: dict(
        age=R.choice([5, 6, 10, 12]),
    ),
    lambda v: f"Children's meals: children aged {v['age']} and under eat free with a paying adult.",
    {
        "age": (
            [5, 6, 10, 12],
            lambda R, v: (
                f"Children aged {v['age']} and under eat free with a paying adult",
                [R.choice([f"{v['age']} and under", f"{word(v['age'])} and under"]), "paying adult"],
            ),
        )
    },
    [("Children get a coloring kit", ["coloring kit"])],
)
fam(
    "cancel",
    r"cancel",
    lambda R: dict(h=R.choice([24, 48, 72])),
    lambda v: f"Cancellation: free until {v['h']} hours before arrival; one night charged after that.",
    {
        "h": (
            [24, 48, 72],
            lambda R, v: (
                f"Guests can cancel free up to {v['h']} hours before arrival",
                ["cancel", R.choice([f"{v['h']} hours", {24: "one day", 48: "two days", 72: "three days"}[v["h"]]])],
            ),
        )
    },
    [("Canceled stays are refunded within 3 business days", ["3 business days"])],
)
fam(
    "wine",
    r"\bwine\b",
    lambda R: dict(d=R.choice(["Wednesday", "Thursday", "Friday"]), t=R.choice([17, 18, 19])),
    lambda v: f"Evening reception: free wine for every guest on {v['d']}s from {clock(v['t'])}, one hour.",
    {
        "d": (
            ["Wednesday", "Thursday", "Friday"],
            lambda R, v: (f"There is a free wine reception on {v['d']}s", ["wine", v["d"]]),
        ),
        "t": (
            [17, 18, 19],
            lambda R, v: (f"The free wine reception starts at {clock(v['t'])}", ["wine", say_time(R, v["t"])]),
        ),
    },
    [("The wine at the reception is from a local vineyard", ["wine", "vineyard"])],
)
fam(
    "renovation",
    r"renovat",
    lambda R: dict(y=R.choice([2019, 2021, 2023, 2025]), s=R.choice(["guest rooms", "the lobby", "meeting rooms"])),
    lambda v: f"Renovation of {v['s']} completed in {v['y']}.",
    {
        "y": (
            [2019, 2021, 2023, 2025],
            lambda R, v: (
                f"{v['s'].capitalize()} were renovated in {v['y']}".replace("lobby were", "lobby was"),
                ["renovated", str(v["y"])],
            ),
        )
    },
    [("The renovation was led by an award-winning architect", ["architect"])],
)
fam(
    "ev",
    r"\bEV\b|electric",
    lambda R: dict(n=R.choice([2, 4, 6, 8]), k=R.choice(["free", "paid"])),
    lambda v: (
        f"EV charging: offered, {'free for every guest' if v['k'] == 'free' else 'not free'}. {word(v['n']).capitalize()} EV charging stations{'' if v['k'] == 'free' else '; charged by usage'}."
    ),
    {
        "n": ([2, 4, 6, 8], lambda R, v: (f"The hotel has {v['n']} EV charging stations", [f"{num(R, v['n'])} EV"])),
        "k": (
            ["free", "paid"],
            lambda R, v: (
                ("EV charging is free for guests", ["EV", R.choice(["free", "no charge"])])
                if v["k"] == "free"
                else None
            ),
        ),
    },
    [("The EV chargers can be reserved in advance", ["EV", "reserve"])],
)
NEW_FAMS = [f for f in F if f not in TRAIN_FAMS]
NAMES = {
    "train": dict(
        groups=[
            ("Halden", "Halden Circle"),
            ("Marlowe Stays", "Marlowe Club"),
            ("Fernway", "Fernway Rewards"),
            ("Brightmoor", "Brightmoor Plus"),
        ],
        cities="Ashford Millbrook Eastvale Corwin Dunmere Larkspur Pinehurst Westbury Oakhaven Stonebridge Fairmont Glenrock Hartwell Kingsport Lakemont Norwood".split(),
        spots=[
            "Downtown",
            "Airport",
            "Riverside",
            "Old Town",
            "University",
            "Convention Center",
            "Harborfront",
            "North",
        ],
        offers=[
            "Midweek Escape",
            "Long Weekend",
            "Autumn Break",
            "Work and Unwind",
            "City Sampler",
            "Slow Sunday",
            "Early Bird",
            "Family Time",
            "Stay Awhile",
            "Winter Warm-Up",
            "Spring Reset",
            "Road Trip",
        ],
        places=[
            "the art museum",
            "the central station",
            "City Park",
            "the concert hall",
            "the farmers market",
            "the old lighthouse",
        ],
    ),
    "test": dict(
        groups=[("Calloway", "Calloway Key"), ("Tern & Co.", "Tern Society"), ("Ostara", "Ostara Select")],
        cities="Verity Bellmar Quillon Sandhurst Redfern Copperton Yarrow Thornbury Alder Belcourt".split(),
        spots=["Waterfront", "Midtown", "Medical District", "Terminal", "Arts Quarter", "South Gate"],
        offers=[
            "Quiet Season",
            "Two City Tour",
            "Encore Stay",
            "Bridge the Week",
            "Snow Day",
            "Golden Hour",
            "Base Camp",
            "First Light",
            "Second Wind",
        ],
        places=["the science center", "the ballpark", "Union Hall", "the botanical garden", "the history museum"],
    ),
}
NAMES["dev"] = NAMES["test"]
