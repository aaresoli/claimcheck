#!/usr/bin/env python3
"""gen.py <train|test> <rows> <seed> <out.jsonl> [--full]   Round 4 rows: catalogs written like the app writes them.

Code picks the facts, writes the records, decides each label and writes the worked step. The sentences come from bank.jsonl
(worded by Nemotron, checked by code). Differences from rounds 1 to 3: catalogs of 40 to 300 records, statements that are a
marked part of a longer sentence, several prices on file for one room, and mostly true claims in free wording.
Test rows use hotel names and wordings that training never sees, and three claim families that are never trained on.
"""
import argparse, collections, hashlib, json, pathlib, random, re, sys
import bank as bank_mod
import families as fm

HERE = pathlib.Path(__file__).parent
NAMES = {
    "train": dict(
        groups=[("Halden", "Halden Circle"), ("Marlowe Stays", "Marlowe Club"), ("Fernway", "Fernway Rewards"), ("Brightmoor", "Brightmoor Plus"), ("Osprey Hotels", "Osprey One")],
        cities="Ashford Millbrook Eastvale Corwin Dunmere Larkspur Westbury Oakhaven Stonebridge Glenrock Hartwell Lakemont Norwood Selby Brackwater Tolland".split(),
        spots=["Downtown", "Airport", "Riverside", "Old Town", "University", "Convention Center", "Harborfront", "North"],
        offers=["Midweek Escape", "Long Weekend", "Autumn Break", "Work and Unwind", "City Sampler", "Slow Sunday", "Early Bird", "Family Time", "Stay Awhile", "Winter Warm-Up", "Spring Reset", "Road Trip", "Harvest Weekend", "Skyline Package", "Romance by the River", "Park and Play"],
        places=["the art museum", "the central station", "City Park", "the concert hall", "the farmers market", "the old lighthouse", "the stadium", "the ferry terminal", "the convention center", "the airport"],
        rooms=["King", "Two Queens", "Corner King", "Studio Suite", "Garden Room", "Loft", "Deluxe Twin", "Harbor Suite"],
        partners=[("Cobble Coffee", "coffee by Cobble Coffee"), ("Form & Flow", "yoga classes with Form & Flow"), ("Petal House", "bath products by Petal House"), ("Night Owl Records", "vinyl nights with Night Owl Records"), ("Little Oven", "bread from Little Oven"), ("Wheelhouse", "city bikes by Wheelhouse")]),
    "test": dict(
        groups=[("Averne", "Averne Signature"), ("Kestrel & Vale", "Vale Points"), ("Solenne", "Solenne Privilege")],
        cities="Pellworth Marrow Tidewell Craster Wexcombe Arden Hollis Ravensmere Cullen Foxbridge".split(),
        spots=["Market Square", "Lakeside", "Station", "Theater District", "Marina", "West End"],
        offers=["Lantern Nights", "Unplugged", "The Long Table", "Second City", "Blue Hour", "Early Thaw", "Rainy Day", "Homecoming", "Weekday Rescue", "Twin Peaks"],
        places=["the aquarium", "the opera house", "the canal", "the observatory", "the night market", "the rail museum"],
        rooms=["Classic Queen", "Terrace King", "Family Room", "Junior Suite", "Panorama Suite", "Cabin Double"],
        partners=[("Bright Kettle", "tea by Bright Kettle"), ("Stride Lab", "running tours with Stride Lab"), ("Moss & Linen", "robes by Moss & Linen")]),
}
TIERS = [["Silver", "Gold", "Platinum", "Diamond"], ["Bronze Elite", "Silver Elite", "Gold Elite", "Titanium Elite"], ["Explorer", "Voyager", "Pioneer"]]
W = "zero one two three four five six seven eight nine ten eleven twelve".split()
MONTH = "January February March April May June July August September October November December".split()
ITEMS = ["breakfast", "self-parking", "a welcome cocktail", "champagne", "late checkout", "a room upgrade", "a dessert to share", "a picnic lunch", "movie snacks", "two museum tickets"]


STRICT = dict(gym="gym|fitness|work ?out", shop="shop|store", fridge="fridge|refrigerator", desk="concierge", business="business cent|print", mobile_key="key|check|door", meeting="meeting|event", shuttle="shuttle|airport", restaurant="restaurant|dining", bikes="bike|cycl|bicycl", music="music|band", pets="pet|dog|furry")
DROP = re.compile(r"nothing else about|phrases?\b.*(follow|stating)|\{[^{}]*\{|\{\w*[^\w{}][^{}]*\}|every (night|day|evening)|each (night|evening|day)|daily|stocked with|mini bar|up to \{n\}|within \{n\}|arrive with|runs on electricity|open or runs|gym and|pool and|before it's gone|limited", re.I)
LISTS = {  # short list forms, written by hand: Nemotron's went off topic when a value had to stay in place
    "rate": ["{room} at {x}", "{x} for a {room}", "{room} rooms {x} a night", "a {room} for {x}", "{x} a night for {room}", "{room} {x}", "{room}: {x} per night", "a night in a {room} for {x}"],
    "rate_from": ["{room} from {x}", "{room} rooms from {x} a night", "from {x} for a {room}", "{room} starting at {x}"],
    "rate_tax": ["{room} at {x} before taxes", "{x} plus taxes for a {room}", "{room} {x}, taxes extra", "a {room} for {x} a night plus taxes"],
    "rate_fee": ["{room} at {x} with the destination fee", "{x} for a {room}, destination fee included", "{room} {x} fee included", "a {room} for {x}, destination fee counted"],
    "plus_tax": ["plus taxes", "before taxes", "taxes extra", "taxes not included"], "tax_in": ["taxes included", "all taxes included", "taxes already in the price", "including taxes"],
    "no_dest_fee": ["no destination fee", "no resort fee on top", "no destination fee added", "zero destination fee"], "dest_fee": ["a {x} destination fee per night", "destination fee {x} a night", "plus the {x} nightly destination fee", "{x} per night destination fee"],
    "offer_pct": ["{x} off with {offer}", "{offer}: {x} off", "{offer} takes {x} off", "{x} off your rate with the {offer}"], "offer_package": ["{offer}: {n} nights for {x}", "{n} nights for {x} with {offer}", "{offer} at {x} for {n} nights", "the {n}-night {offer} for {x}"],
    "offer_include": ["{item} with {offer}", "{offer} with {item}", "{offer}, {item} included", "{item} when you book {offer}"], "member_rate": ["{x} off for members", "members save {x}", "{x} member savings", "a {x} member discount"],
    "points": ["{x} points", "{x} points for members", "{x} points on your stay", "members earn {x} points"], "late": ["late checkout until {t} for {tier}", "{t} checkout for {tier} members", "{tier}: check out as late as {t}", "{tier} late checkout at {t}"],
    "walk": ["{place} {n} minutes away on foot", "{n} minutes' walk to {place}", "a {n}-minute walk to {place}", "{place}, {n} minutes on foot"], "drive": ["{place} {n} minutes by car", "a {n}-minute drive to {place}", "{n} minutes' drive to {place}", "{place}, {n} minutes by car"]}

FEATURE = re.compile(r"pool|rooftop|room service|breakfast|mini bar|wi-?fi|\bgym\b|\bspa\b|parking|shuttle|restaurant|concierge|sauna|kids club|cinema|television|wine|massage|menu|bed\b", re.I)
HAND = {  # groups where Nemotron added facts or gave too few lines
    "no_fact": ["Pack light and come as you are.", "We can't wait to see you.", "Your weekend starts here.", "Ready when you are.", "Hello again, and welcome back.", "Book your stay today.", "See you soon.", "Tap below to pick your dates.", "It's time for a change of scene.", "Take a deep breath: the trip is close.",
        "Questions? Just reply to this email.", "Let's make a plan.", "Bring a friend, or keep it to yourself.", "The calendar is open.", "Go on, you've earned it.", "Here's to slow mornings.", "Save the date and we'll do the rest.", "From all of us, happy travels.", "Your next chapter is one click away.", "Come for a night, stay for the feeling.", "Choose your dates.", "Thanks for reading.", "A little time away does wonders.", "Until then, take care."],
    "praise": ["The city has never looked better.", "It's a place people talk about long after they leave.", "Nobody does a weekend like we do.", "You'll feel at home from the first minute.", "There's something in the air this time of year.", "This is the kind of stay you remember.", "Simply our favorite season.", "Every corner has a story.", "The mood here is hard to describe.", "A neighborhood that rewards the curious.", "Good company, good weather, good times.", "You'll wonder why you waited.", "A stay with real character.", "It just feels right."],
    "walk": ["{place} is {n} minutes from the hotel on foot.", "It's a {n}-minute walk to {place}.", "Walk to {place} in {n} minutes.", "Leave the car: {place} is {n} minutes away on foot.", "From our door, {place} is a {n}-minute stroll.", "{place} is close by, {n} minutes on foot.", "You can be at {place} after a walk of {n} minutes.", "Step outside and stroll {n} minutes to reach {place}.", "Lace up: {place} is {n} minutes' walk from here.", "A walk of {n} minutes brings you to {place}.", "On foot, {place} takes {n} minutes.", "Stretch your legs, because {place} is only {n} minutes away on foot."],
    "partner": ["Look out for {deal}.", "New this season: {deal}.", "We've teamed up to bring you {deal}.", "Your stay comes with {deal}.", "Don't miss {deal}.", "This month we're proud to offer {deal}.", "There's {deal} waiting for you.", "Enjoy {deal} during your stay.", "Expect {deal} when you visit.", "Say hello to {deal}.", "On the program: {deal}."],
    "green": ["The hotel runs on 100% renewable electricity.", "All our electricity comes from renewable sources.", "Every light you switch on is powered by renewable electricity.", "We buy 100% renewable electricity.", "Renewable electricity powers the whole hotel.", "Our power is 100% renewable.", "Sleep easy: the electricity here is all renewable.", "From the lobby lights to the lifts, it's renewable electricity."],
    "renovated": ["Our {what} were renovated in {when}.", "The {what} were redone in {when}.", "Fresh since {when}: our renovated {what}.", "We finished renovating the {what} in {when}.", "In {when} the {what} got a full renovation.", "You'll like the {what}, renovated in {when}.", "Renovated {what}, completed {when}.", "The work on our {what} wrapped up in {when}."],
}

def load_bank(split):
    """Every fourth wording (by hash) belongs to the test alone. Lines that add a fact or lost the subject are dropped."""
    out = {}
    fix = lambda t: re.sub(r"\b([Tt]he )?offer called ", lambda m: "", t).replace("offers pets being welcome", "welcomes pets")
    for line in (HERE / "bank.jsonl").read_text().splitlines():
        d = json.loads(line); base = d["id"].split(".")[0]; key = STRICT.get(base) or bank_mod.KEY.get(base)
        if d["id"].startswith("unfiled"): key = fm.UNFILED[int(d["id"].split("_")[1])].replace(" at the door", "").replace("early check-in at 9 AM", "9 AM").split()[-1].rstrip("s") + "|babysit"
        ours = d["meaning"] + (" menu wine" if d["id"].startswith("unfiled") else "") + (" rooftop pool" if base == "rooftop_pool" else "")
        clean = lambda t: all(q.group().lower() in ours.lower() for q in FEATURE.finditer(t)) or base in ("room_service", "wifi", "member_wifi")
        good = lambda t: clean(t) and not DROP.search(t) and (not key or re.search(key, t, re.I))
        mine = lambda t: (int(hashlib.md5(t.encode()).hexdigest(), 16) % 4 == 0) == (split == "test")
        S = set(HAND.get(d["id"], [])) or {fix(t) for t in d["sentences"] if good(t)}; P = set(LISTS.get(d["id"], [])) or {t for t in d["phrases"] if good(t) and key and len(t) < 70}
        out[d["id"]] = (sorted(t for t in S if mine(t)), sorted(t for t in P if mine(t)))
    return out


# ---------- how values read in a record and in an email ----------
def rec_time(h, euro):
    if euro: return f"{h % 24}:00"
    return "midnight" if h == 24 else "noon" if h == 12 else f"{h if h < 12 else h - 12} {'am' if h < 12 else 'pm'}"

def say_time(R, h):
    if h == 24: return "midnight"
    if h == 12: return "noon"
    n, ap = (h, "am") if h < 12 else (h - 12, "pm")
    part = "in the morning" if h < 12 else "in the evening" if h >= 17 else "in the afternoon"
    return R.choice([f"{n} {ap}", f"{n} {ap}", f"{n} {ap.upper()}", f"{n}:00 {ap}", f"{h}:00" if h > 12 else f"{n} {ap}", f"{W[n]} {part}"])

def money(cur, x): return f"{cur}{x:,}"

def say_pct(R, p):
    return R.choice([f"{p}%", f"{p}%", f"{p}%", f"{p} percent"] + {25: ["a quarter"], 20: ["a fifth"], 50: ["half"], 10: ["a tenth"]}.get(p, []))

def say_n(R, n): return R.choice([str(n), W[n]]) if n < 13 else str(n)

def other(R, options, *taken):
    o = [x for x in options if x not in taken]
    return R.choice(o) if o else None


# ---------- records ----------
HOURS = {"indoor_pool": (6, 9, 20, 23), "rooftop_pool": (7, 10, 19, 24), "gym": (5, 7, 21, 24), "spa": (8, 11, 18, 21), "restaurant": (6, 12, 20, 23), "bar": (14, 18, 22, 24), "breakfast": (6, 8, 10, 12),
    "shuttle": (4, 6, 21, 24), "room_service": (6, 8, 21, 24), "bikes": (7, 10, 17, 21), "shop": (6, 9, 20, 24), "kids_club": (8, 11, 15, 19), "sauna": (7, 11, 19, 23)}
TAIL = {"indoor_pool": ["heated", "with a children's area", ""], "rooftop_pool": ["heated, open all year", "with city views", ""], "gym": ["with free weights", "with cardio machines", ""], "spa": ["treatments by appointment", "with four treatment rooms"],
    "restaurant": ["serving breakfast and dinner", "serving regional dishes"], "bar": ["serving cocktails, wine and beer", "with a terrace"], "breakfast": ["hot buffet", "served in the restaurant", "with eggs to order"], "wifi": ["throughout the hotel", "in all rooms and public areas"],
    "self_parking": ["underground garage", "outdoor lot"], "valet": ["at the main entrance"], "shuttle": ["to and from the airport every 30 minutes", "to and from the airport on request"], "ev": ["four charging stations", "in the garage"], "pets": ["dogs and cats welcome", "up to two pets per room"],
    "meeting": ["three meeting rooms for up to 80 guests", "event space for up to 200 guests"], "business": ["with printing", "with computers and a printer"], "laundry": ["same-day service", "coin-operated machines"], "room_service": ["in-room dining"], "bikes": ["city bikes, first come first served"],
    "desk": ["handles requests of all kinds"], "accessible": ["with roll-in showers; request at booking", "request at booking"], "fridge": ["in every room"], "microwave": ["on request at the front desk"], "music": ["in the lobby bar on Fridays and Saturdays", "in the lounge, Thursday to Saturday"],
    "shop": ["snacks and drinks"], "mobile_key": ["through the hotel app"], "kids_club": ["ages 4 to 12"], "sauna": ["next to the changing rooms"]}
ALWAYS_FREE = {"gym", "accessible", "desk", "mobile_key", "music", "fridge"}
PAID = {"spa", "restaurant", "bar", "valet", "meeting", "room_service", "shop", "laundry"}


class World:
    def __init__(self, R, split, size):
        self.R, self.split, self.recs = R, split, []
        N = self.N = NAMES[split]
        self.group, self.club = R.choice(N["groups"])
        self.brands = [self.group, R.choice(["Studio by ", "Residence by "]) + self.group]
        self.tiers = R.choice(TIERS)
        used = set()
        self.partners = R.sample(N["partners"], len(N["partners"]))
        self.absent = set(R.sample([a for a in fm.AMENITIES if a not in ("restaurant", "wifi")], 7))
        self.hotels = []
        places = R.sample([(c, s) for c in N["cities"] for s in N["spots"]], 8)
        self.offers = R.sample(N["offers"], len(N["offers"]))
        i = 0
        while i < 8 and (i < 2 or len(self.recs) < size * 0.72):
            c, s = places[i]
            self.hotel(i, f"{self.group} {c} {s}", R.choice(["$", "$", "$", "€", "£"]), size)
            i += 1
        self.group_records()
        while len(self.recs) < size: self.filler()
        self.shuffle_keys()

    def add(self, h, fam, body, **v):
        owner = "All brands" if h < 0 else f"{self.hotels[h]['name']} ({self.hotels[h]['region']})"
        self.recs.append(dict(h=h, fam=fam, body=body, owner=owner, v=v))

    def hotel(self, h, name, cur, size):
        R, N = self.R, self.N
        euro = cur != "$"
        self.hotels.append(dict(name=name, cur=cur, region="US" if cur == "$" else "EU", euro=euro))
        full = h == 0 or size > 120
        m = lambda x: money(cur, x)
        # prices: often several on file for the same room, without saying when each applies
        for room in R.sample(N["rooms"], R.randint(2, 4) if full else 1):
            for x in R.sample(range(99, 420, 5), R.choice([1, 1, 2, 3, 4])):
                self.add(h, "rate", f"{room} room rate {m(x)} per night.", room=room, x=x)
        if R.random() < 0.55: self.add(h, "dest_fee", f"destination fee {m(x := R.choice([15, 20, 25, 30, 35, 40]))} per night (mandatory, charged on every stay).", x=x)
        else: self.add(h, "dest_fee", "No destination fee.", x=0)
        inc = R.random() < (0.6 if euro else 0.12)
        phrase = R.choice(["taxes included", "all taxes included"]) if inc else R.choice(["plus taxes", "before taxes", "taxes not included"])
        self.add(h, "tax", f"Room prices {'include taxes' if inc else 'do not include taxes'}. Wording on file: \"{phrase}\".", inc=inc)
        for a, (label, _, aspects) in fm.AMENITIES.items():
            if a in self.absent or (not full and R.random() < 0.6): continue
            on = R.random() < 0.82
            v = dict(on=on, free=a in ALWAYS_FREE or (a not in PAID and R.random() < 0.55), all=False, a=None, b=None, x=None, per="")
            if not on:
                self.add(h, a, f"{label}: not offered. No {label.lower().split(' /')[0]}{R.choice(['', ' on site', ' at this hotel'])}.", **v)
                continue
            bits = [R.choice(TAIL[a])]
            if "allday" in aspects and R.random() < 0.5 or a == "desk":
                v["all"] = True; bits.insert(0, R.choice(["24-hour service", "open 24 hours", "24/7"]))
            elif "hours" in aspects:
                q = HOURS[a]; v["a"], v["b"] = R.randint(q[0], q[1]), R.randint(q[2], q[3])
                bits.insert(0, f"open {rec_time(v['a'], euro)}–{rec_time(v['b'], euro)}" if a != "breakfast" else f"served {rec_time(v['a'], euro)}–{rec_time(v['b'], euro)}")
            if not v["free"]:
                if "price" in aspects:
                    v["x"], v["per"] = R.choice(range(8, 80, 3)), {"pets": "stay", "bikes": "hour"}.get(a, "night")
                    bits.append(f"{m(v['x'])} per {v['per']}")
                else: bits.append(R.choice(["charged", "charged separately", "not included in the room rate"]))
            elif R.random() < 0.5 and a not in ("mobile_key",): bits.append(R.choice(["complimentary", "no charge"]))
            text = "; ".join(b for b in bits if b)
            self.add(h, a, f"{label}: offered, {'free for every guest' if v['free'] else 'not free'}. {text[0].upper() + text[1:]}.", **v)
        for place in R.sample(N["places"], R.randint(1, 3)):
            walk = R.random() < 0.5; n = R.randint(2, 25)
            v = dict(place=place, walk=n if walk else None, drive=None if walk and R.random() < 0.6 else R.randint(3, 30))
            how = ", ".join([f"{v['walk']} minutes' walk"] * bool(v["walk"]) + [f"{v['drive']} minutes' drive"] * bool(v["drive"]))
            self.add(h, "place", f"Location: {place[0].upper() + place[1:]} is {how} from the hotel.", **v)
        if R.random() < 0.7:
            what = R.choice(["guest rooms", "guest rooms and lobby", "guest rooms and restaurant", "suites"]); mo, yr = R.choice(MONTH[:9]), R.choice([2025, 2026])
            self.add(h, "renovation", f"Renovation of {what} completed {mo[:3]} {R.randint(1, 28)}, {yr}.", what=what, month=mo, year=yr)
        if self.partners and R.random() < 0.6:
            p, deal = self.partners.pop()
            self.add(h, "partner", f'Partner agreement with {p} (also "{p}"); agreed wording: "{deal}"; permitted uses: name, product.', deal=deal)
        if R.random() < 0.3: self.add(h, "green", "Substantiation on file for environmental wording: Utility contract on file: the hotel buys 100% renewable electricity.")
        for _ in range(R.randint(2, 4) if full else 1):
            if self.offers: self.offer(h, self.offers.pop(), m)

    def offer(self, h, name, m):
        R = self.R
        kind = R.choice(["pct", "pct", "pct", "package", "third", "include"])
        v = dict(name=name, pct=None, pack=None, n=None, third=False, items=[], min=None, refund=None, ahead=None)
        if kind == "pct": v["pct"] = R.choice([10, 15, 20, 25, 30, 35])
        if kind == "package": v["n"] = R.choice([1, 2, 3]); v["pack"] = R.choice(range(149, 900, 10))
        if kind == "third": v["third"], v["min"] = True, 3
        if kind in ("package", "include") or R.random() < 0.4: v["items"] = R.sample(ITEMS, R.randint(1, 2))
        if kind == "pct" and R.random() < 0.6: v["min"] = R.choice([2, 3, 4])
        if R.random() < 0.3: v["refund"] = R.random() < 0.4
        if R.random() < 0.25: v["ahead"] = R.choice([7, 14, 21, 30])
        p = [f"{v['pct']}% off"] * bool(v["pct"]) + [f"package price {m(v['pack'] or 0)} for {v['n']} nights"] * bool(v["pack"]) + ["third night free"] * v["third"]
        items = [re.sub(r"^an? ", "", i) for i in v["items"]]
        p += [f"includes {', '.join(items)} at no extra charge"] * bool(items) + [f"minimum stay {v['min']} nights"] * bool(v["min"])
        p += [f"book at least {v['ahead']} days ahead"] * bool(v["ahead"]) + ([] if v["refund"] is None else ["refundable" if v["refund"] else "prepaid, non-refundable"])
        terms = [f"{v['pct']}% off the best available rate"] * bool(v["pct"]) + [f"{v['n']}-night package for two"] * bool(v["pack"]) + ["Stay three nights and the third is free"] * v["third"] + [i for i in v["items"]]
        self.add(h, "offer", f'Offer "{name}": {"; ".join(p)}. Terms: {", ".join(terms)[0].upper() + ", ".join(terms)[1:]}.', **v)

    def group_records(self):
        R, T, C = self.R, self.tiers, self.club
        x = R.choice([5, 8, 10, 12]); self.add(-1, "member_rate", f'Loyalty benefit "Member Rate": members save {x}%, for {C} members. Conditions: Book direct while signed in as a {C} member.', x=x)
        x = R.choice([2, 3]); self.add(-1, "points", f'Loyalty benefit "{R.choice(["Winter", "Holiday", "Weekend"])} Points": {x}X points, for {C} members. Conditions: Registration required; base points on room charges.', x=x)
        x = R.choice([500, 1000, 1500, 2500]); self.add(-1, "bonus", f'Loyalty benefit "Stay Bonus": {x:,} bonus points, for {C} members. Conditions: {x:,} bonus points per qualifying stay; members only.', x=x)
        self.add(-1, "member_wifi", f'Loyalty benefit "Member Wi-Fi": wi-fi, for {C} members. Conditions: Standard Wi-Fi for members.')
        for i in R.sample(range(len(T)), 2):
            x = 25 * (i + 1); self.add(-1, "tier_bonus", f'Loyalty benefit "{T[i]} bonus points": {x}% bonus points, for {T[i]} members and above. Conditions: {T[i]} members earn a {x}% bonus on base points.', tier=i, x=x)
        lo, hi = sorted(R.sample(range(len(T)), 2)); t = R.choice([13, 14])
        self.add(-1, "late", f'Loyalty benefit "{T[lo]} late checkout": late checkout, for {T[lo]} members and above. Conditions: {T[lo]} members and above; {rec_time(t, 0)}; subject to availability.', tier=lo, t=t)
        if R.random() < 0.6: self.add(-1, "late", f'Loyalty benefit "{T[hi]} late checkout": late checkout, for {T[hi]} members and above. Conditions: {T[hi]} members and above; {rec_time(16, 0)}; subject to availability.', tier=hi, t=16)
        for fam, what, cond in (("tier_breakfast", "breakfast", "receive complimentary breakfast during their stay"), ("upgrade", "room upgrade", "enhanced room at check-in, subject to availability"), ("gift", "elite welcome gift", "bonus points or a local treat on arrival")):
            if R.random() < 0.75:
                i = R.randrange(len(T)); self.add(-1, fam, f'Loyalty benefit "{T[i]} {what.replace("elite ", "")}": {what}, for {T[i]} members and above. Conditions: {T[i]} members and above: {cond}.', tier=i)

    def filler(self):
        """Records that are no hotel fact: links, protected marks, wording rules. About a third of the app's catalog."""
        R = self.R; k = R.randrange(5); h = R.randrange(len(self.hotels)); n = self.hotels[h]["name"]; slug = n.lower().replace(" ", "-").replace("&", "and")
        z = R.choice(["Summit", "Aurora", "Vector", "Harlequin", "Meridian", "Pioneer", "Northern", "Golden", "Apex"]) + " " + R.choice(["Cup", "Games", "Studios", "Beverages", "Film Festival", "League", "Open", "Records", "Marathon", "Awards"])
        if k == 0: self.add(-1, "x", f'Protected mark "{z}" (rights holder {z} Association); any mention needs {R.choice(["legal review", "a rights check"])}.')
        if k == 1: self.add(h, "x", f"Registered {R.choice(['offer', 'property', 'booking'])} link: https://{slug}.example/{R.choice(['offers', 'book', 'rooms', 'dining', 'parking'])}/{R.randint(1, 99)} ({n} {R.choice(['offer page', 'home page', 'booking page', 'dining page'])}).")
        if k == 2: self.add(h, "x", f"Registered contact link: tel:+1{R.randint(2000000000, 9999999999)} ({n} phone).")
        if k == 3: self.add(-1, "x", f"Registered faq link: https://help.example/{R.choice(['points', 'pets', 'parking', 'fees', 'wifi', 'cancellation'])}/{R.randint(1, 99)} (FAQ, {R.choice(['points', 'pets and fees', 'parking', 'cancellation', 'member rates'])}).")
        if k == 4: self.add(-1, "x", f"{R.choice(['Legal rule: ', 'Brand rule: '])}{R.choice(['Scarcity wording needs a source.', 'Superlatives must be reviewed before sending.', 'Price comparisons must be reviewed by Legal.', 'The word guarantee is reserved for the book-direct program.', 'Use the full hotel name on first mention.', 'Reviews need the name of the site.'])}")

    def shuffle_keys(self):
        order = [r for r in self.recs if r["fam"] != "x"] + [r for r in self.recs if r["fam"] == "x"]
        k = 0
        for r in order:
            k += self.R.choice([1, 1, 1, 1, 2, 3]); r["key"] = f"F{k}"
        self.recs = order
        line = lambda r: f"{r['key']}. {r['owner']}: {r['body']}"
        own, oth = [r for r in order if r["h"] < 1], [r for r in order if r["h"] > 0]
        self.catalog = "Records for this hotel, its brand and the whole group:\n" + "\n".join(map(line, own)) + "\n\nRecords for other hotels, brands or regions:\n" + "\n".join(map(line, oth))
        self.own = own


# ---------- claims ----------
def claims(R, w, split, want):
    """Yields dicts: family, slots, relation, keys, work. True claims about 70%."""
    own = collections.defaultdict(list)
    for r in w.own: own[r["fam"]].append(r)
    cur = w.hotels[0]["cur"]; m = lambda x: money(cur, x)
    T = w.tiers
    short = lambda r: r["body"] if len(r["body"]) <= 190 else r["body"][:187].rsplit(" ", 1)[0] + "…"

    def give(fam, rel, recs, why="", **slots):
        keys = [r["key"] for r in recs]
        if rel == "not_covered": return dict(fam=fam, rel=rel, keys=[], slots=slots, work=(why or "No record covers this") + " -> not_covered")
        seen = " | ".join(f"{r['key']}: {short(r)}" for r in recs) if len(recs) < 3 else ", ".join(f"{r['key']} {short(r)}" for r in recs)
        return dict(fam=fam, rel=rel, keys=keys[:3], slots=slots, work=f"{seen}{' ' + why if why else ''} -> {rel} {','.join(keys[:3])}")

    def amenity(ok, only=None):
        pool = [r for f, rs in own.items() if f in (only or fm.AMENITIES) for r in rs]
        if not pool: return None
        r = R.choice(pool); a, v = r["fam"], r["v"]
        asp = [s for s in fm.AMENITIES[a][2].split()]
        if not v["on"]: return None if ok else give(f"{a}.exists", "conflicts", [r], "Not offered.")
        opts = []
        for s in asp:
            if s == "exists" and ok: opts += [(s, {}, "")]
            if s == "free" and ok == v["free"]: opts += [(s, {}, "Free." if ok else "Says free, but it is charged.")]
            if s == "charged" and ok != v["free"]: opts += [(s, {}, "Charged." if ok else "Says charged, but it is free.")]
            if s == "price":
                if v["x"] and ok: opts += [(s, dict(x=f"{m(v['x'])} per {v['per']}"), "Same price.")]
                elif not ok and (v["x"] or v["free"]): opts += [(s, dict(x=f"{m((v['x'] or 5) + R.choice([5, 10, 15]))} per {v['per'] or 'night'}"), "Another price." if v["x"] else "It is free.")]
            if s == "allday":
                if ok and v["all"]: opts += [(s, {}, "Open around the clock.")] * 2
                elif not ok and v["a"] is not None: opts += [(s, {}, "Has closing hours, not 24 hours.")]
            if s == "hours" and v["a"] is not None:
                x, y = v["a"], v["b"]
                if not ok:
                    if R.random() < 0.5: x = max(1, x + R.choice([-2, -1, 1, 2]))
                    else: y = min(24, y + R.choice([-2, -1, 1])) if y < 24 else 22
                    if (x, y) == (v["a"], v["b"]) or x >= y: continue
                opts += [(s, dict(a=say_time(R, x), b=say_time(R, y)), "Same hours." if ok else "Other hours.")] * 2
        if not opts: return None
        s, slots, why = R.choice(opts)
        return give(f"{a}.{s}", "same" if ok else "conflicts", [r], why, **slots)

    def rate(ok):
        rooms = collections.defaultdict(list)
        for r in own["rate"]: rooms[r["v"]["room"]].append(r)
        room, rs = R.choice(list(rooms.items())); xs = [r["v"]["x"] for r in rs]; fee, tax = own["dest_fee"][0], own["tax"][0]
        on_file = f"{room} on file: " + ", ".join(f"{m(r['v']['x'])} ({r['key']})" for r in rs) + "."
        r = R.choice(rs); x = r["v"]["x"]
        wrong = other(R, [x + d for d in (-30, -20, -10, 10, 20, 30, 40)] + [q["v"]["x"] for q in own["rate"]], *xs)
        fam = R.choice(["rate", "rate", "rate", "rate_tax", "rate_from", "rate_fee", "rate_nights", "rate_offer"])
        rel = "same" if ok else "conflicts"; recs = [r] if ok else rs[:3]
        def out(y, why, rr, **k):
            d = give(fam, rel, rr, room=room, **{"x": m(y)}, **k); d["work"] = f"{on_file} {why} -> {rel} {','.join(d['keys'])}"; return d
        if fam in ("rate", "rate_from"): return out(x if ok else wrong, f"Says {m(x)}: on file." if ok else f"Says {m(wrong)}: not on file.", recs)
        if fam == "rate_tax":
            if tax["v"]["inc"]: return None
            return out(x if ok else wrong, f"Says {m(x)} before taxes: on file." if ok else f"Says {m(wrong)}: not on file.", recs)
        if fam == "rate_fee":
            if not fee["v"]["x"]: return None
            f = fee["v"]["x"]; y = x + f; sums = [q + f for q in xs]
            if not ok: y = other(R, [x, x + 2 * f, y + 10, y - 10, y + 20], *sums)
            return out(y, f"Fee {m(f)} ({fee['key']}): " + ", ".join(f"{m(q)} + {m(f)} = {m(q + f)}" for q in xs) + f". Says {m(y)}.", [r, fee])
        if fam == "rate_nights":
            n = R.choice([2, 3, 4]); y = x * n
            if not ok: y = other(R, [y + 20, y - 20, y + 50, x * (n + 1)], *[q * n for q in xs])
            return out(y, f"For {n} nights: " + ", ".join(f"{m(q)} x {n} = {m(q * n)}" for q in xs) + f". Says {m(y)}.", recs, n=say_n(R, n))
        off = [o for o in own["offer"] if o["v"]["pct"]]
        if not off: return None
        o = R.choice(off); p = o["v"]["pct"]; cut = lambda q: q * (100 - p) / 100
        good = [q for q in rs if cut(q["v"]["x"]) == int(cut(q["v"]["x"]))]
        if not good: return None
        r = R.choice(good); y = int(cut(r["v"]["x"]))
        if not ok: y = other(R, [y + 10, y - 10, r["v"]["x"], r["v"]["x"] - p], *[int(cut(q)) for q in xs])
        return out(y, f"{o['v']['name']} {p}% off ({o['key']}): " + ", ".join(f"{m(q)} -> {cur}{cut(q):g}" for q in xs) + f". Says {m(y)}.", [r, o], offer=o["v"]["name"])

    def fees(ok):
        fee, tax = own["dest_fee"][0], own["tax"][0]; f = fee["v"]["x"]
        k = R.choice(["dest_fee", "no_dest_fee", "plus_tax", "tax_in"])
        if k == "dest_fee":
            if ok and not f: return None
            y = f if ok else f + R.choice([5, 10, 15]); return give(k, "same" if ok else "conflicts", [fee], f"Says {m(y)}.", x=m(y))
        if k == "no_dest_fee": return give(k, "same" if ok else "conflicts", [fee], "" if ok else "Says there is no fee.") if ok == (f == 0) else None
        return give(k, "same" if ok else "conflicts", [tax], f"Says taxes are {'included' if k == 'tax_in' else 'added'}.") if ok == (tax["v"]["inc"] == (k == "tax_in")) else None

    def offer(ok):
        o = R.choice(own["offer"]); v = o["v"]; n = v["name"]; rel = "same" if ok else "conflicts"; opts = []
        if v["pct"]:
            p = v["pct"] if ok else other(R, [5, 10, 15, 20, 25, 30, 35, 40, 50], v["pct"])
            opts += [("offer_pct", dict(x=say_pct(R, p)))] * 2
            if v["min"]:
                k = v["min"] if ok or p != v["pct"] and R.random() < 0.5 else v["min"] + 1
                opts += [("offer_pct_min", dict(x=say_pct(R, p), n=say_n(R, k)))] * 2
        if v["min"]: opts += [("offer_min", dict(n=say_n(R, v["min"] if ok else v["min"] + R.choice([1, 2, -1]))))]
        if v["pack"]:
            y = v["pack"] if ok else v["pack"] + R.choice([-50, -20, 20, 50]); opts += [("offer_package", dict(n=say_n(R, v["n"]), x=m(y)))] * 3
        if v["items"] and ok: opts += [("offer_include", dict(item=R.choice(v["items"])))] * 3
        if v["third"] and ok: opts += [("offer_third", {})] * 3
        if v["refund"] is not None: opts += [("offer_flex" if v["refund"] == ok else "offer_refund", {})] * 2
        if v["ahead"]: opts += [("offer_ahead", dict(n=str(v["ahead"] if ok else v["ahead"] + R.choice([-3, 7]))))]
        if ok: opts += [("offer_name", {})]
        if not opts: return None
        fam, slots = R.choice(opts)
        return give(fam, rel, [o], "" if ok else "Says something else.", offer=n, **slots)

    def perk(ok):
        fam = R.choice(["member_rate", "points", "bonus", "tier_bonus", "late", "late", "tier_breakfast", "upgrade", "gift", "member_wifi"]); rel = "same" if ok else "conflicts"
        if not own[fam]: return None
        r = R.choice(own[fam]); v = r["v"]
        if fam == "member_wifi": return give(fam, "same", [r]) if ok else None
        if fam == "member_rate": return give(fam, rel, [r], x=say_pct(R, v["x"] if ok else v["x"] + R.choice([3, 5, 10])))
        if fam == "points": q = v["x"] if ok else v["x"] + 1; return give(fam, rel, [r], x=R.choice([f"{q}X", {2: "double", 3: "triple", 4: "quadruple"}[q]]))
        if fam == "bonus": return give(fam, rel, [r], x=f"{v['x'] if ok else other(R, [500, 1000, 1500, 2000, 2500, 3000], v['x']):,}")
        if fam == "tier_bonus": return give(fam, rel, [r], tier=T[v["tier"]], x=f"{v['x'] if ok else v['x'] + 25}%")
        if fam == "late":
            i = R.randrange(len(T)); best = max([q for q in own["late"] if q["v"]["tier"] <= i], key=lambda q: q["v"]["t"], default=None)
            if ok:
                if not best: return None
                return give(fam, rel, [best], f"{T[i]} qualifies.", tier=T[i], t=say_time(R, best["v"]["t"]))
            hi = [q for q in own["late"] if q["v"]["tier"] > i]
            if hi and R.random() < 0.6: q = R.choice(hi); return give(fam, rel, [q], f"{T[i]} is below {T[q['v']['tier']]}.", tier=T[i], t=say_time(R, q["v"]["t"]))
            return give(fam, rel, [best], "Another time.", tier=T[i], t=say_time(R, 17)) if best else None
        i = v["tier"] if ok and R.random() < 0.6 else R.randrange(len(T))
        if (i >= v["tier"]) != ok: return None
        return give(fam, rel, [r], f"{T[i]} is {'at or above' if ok else 'below'} {T[v['tier']]}.", tier=T[i])

    def place(ok):
        r = R.choice(own["place"]); v = r["v"]; k = R.choice([s for s in ("walk", "drive") if v[s]])
        n = v[k] if ok else max(1, v[k] + R.choice([-8, -5, -3, 4, 6])); n = n if ok or n != v[k] else n + 5
        return give(k, "same" if ok else "conflicts", [r], f"Says {n}.", place=v["place"], n=say_n(R, n))

    def misc(ok, k=None):
        k = k or R.choice(["renovated", "refreshed", "partner", "green"])
        if k in ("renovated", "refreshed"):
            if not own["renovation"]: return None
            r = own["renovation"][0]; v = r["v"]
            if k == "refreshed": return give(k, "same", [r], "Recent.", what=v["what"].split(" and ")[0]) if ok else None
            return give(k, "same" if ok else "conflicts", [r], what=v["what"].split(" and ")[0], when=f"{v['month']} {v['year']}" if ok else f"{other(R, MONTH, v['month'])} {v['year']}")
        if not ok or not own[k]: return None
        r = own[k][0]; return give(k, "same", [r], **(dict(deal=r["v"]["deal"]) if k == "partner" else {}))

    def missing():
        k = R.random()
        if k < 0.45: return give(f"unfiled_{R.randrange(len(fm.UNFILED))}", "not_covered", [])
        if k < 0.75: return give(f"{R.choice(sorted(w.absent))}.exists", "not_covered", [])
        return give(R.choice(["no_fact", "praise"]), "not_covered", [], "No fact in it")

    makers = [(amenity, 34), (rate, 22), (offer, 18), (perk, 10), (place, 5), (fees, 7), (misc, 4)]
    makers = [(f, n) for f, n in makers if f is not offer or own["offer"]]
    seen, tries = set(), 0
    while len(seen) < want and tries < 500:
        tries += 1; u = R.random()
        c = missing() if u < 0.09 else R.choice([lambda ok: amenity(ok, fm.HELD_OUT), lambda ok: misc(ok, "renovated")])(R.random() < 0.7) if split == "test" and u < 0.22 else R.choices([f for f, _ in makers], [n for _, n in makers])[0](R.random() < 0.76)
        if not c: continue
        base = c["fam"].split(".")[0]
        if split == "train" and base in fm.HELD_OUT: continue
        sig = (c["fam"], tuple(sorted(c["slots"].items())))
        if sig in seen: continue
        seen.add(sig); c["held_out"] = base in fm.HELD_OUT; yield c


# ---------- from claims to sentences ----------
WHOLE = re.compile(r"\.(free|charged|allday)$|^(plus_tax|tax_in|no_dest_fee|offer_refund|offer_flex|offer_third|refreshed|green|no_fact|praise|member_wifi|gift|upgrade|tier_breakfast|unfiled)")

POLAR = re.compile(r"free|charge|cost|fee|extra|price|pay|bill|complimentary|24|clock|never|any ?time|any hour|always|round|day and night|tax|refund|cancel|prepa|member|{", re.I)

def span(R, t, fam, slots):
    """The part of the sentence that the statement marks: tight around the values, the clause they are in, or all of it."""
    u = R.random()
    if u < 0.12 or fam in ("no_fact", "praise"): return t
    at = [(t.find("{" + k + "}"), t.find("{" + k + "}") + len(k) + 2) for k in slots]
    key = bank_mod.KEY.get(fam.split(".")[0]); hit = re.search(key, t, re.I) if key else None
    if hit: at.append(hit.span())
    if not at: return t.rstrip(".!")
    a, z = min(x for x, _ in at), max(y for _, y in at)
    if u < 0.55 and not WHOLE.search(fam) and fam not in ("walk", "drive"):
        while a > 0 and t[a - 1].isalnum(): a -= 1
        while z < len(t) and t[z].isalnum(): z += 1
        if fam.endswith("exists") or z - a < 14:  # a bare word: take one or two words before it
            for _ in range(R.choice([1, 2])):
                b = t.rfind(" ", 0, max(0, a - 1)); a = b + 1 if a > 0 and not re.search(r"[,.;:!?–—]", t[b + 1:a]) else a
        if fam.startswith("rate") and not re.match(r"[^,.;]*night", t[a:z]) and (q := re.match(r"\s*(a|per|each) night", t[z:])): z += q.end()
        return t[a:z]
    a = max([0] + [q.end() for q in re.finditer(r"[,;:.!?–—]\s+", t[:a])])
    q = re.search(r"[,;:.!?–—](\s|$)", t[z:]); part = t[a : z + q.start() if q else len(t)]
    return part if not WHOLE.search(fam) or POLAR.search(part) else t.rstrip(".!")

LEADS = ["Good to know: {}.", "What's here: {}.", "On the list: {}.", "Your stay at a glance: {}.", "- {}", "{}.", "Here's the short version: {}.", "The details: {}.", "Worth packing for: {}."]
TEST_LEADS = ["In brief: {}.", "Three things before you go: {}.", "* {}", "{}.", "This season: {}."]

def fill(t, slots):
    for k, v in slots.items(): t = t.replace("{" + k + "}", str(v))
    return re.sub(r"\b([Aa]) (?=(8|11|18|80)\b|eight|eleven|eighteen)", r"\1n ", t)

def row(split, seed, i, bank, full):
    R = random.Random(f"r4-{split}-{seed}-{i}")
    size = R.randint(230, 300) if full or R.random() < 0.34 else R.randint(45, 220)
    w = World(R, split, size); got = list(claims(R, w, split, R.randint(8, 13))); out = []
    def stmt(c, text, sent):
        if text not in sent: text = text[0].upper() + text[1:]
        out.append(dict(type=c["fam"], relation=c["rel"], keys=c["keys"], accept=None, text=text, sentence=sent, new_kind=c["held_out"], work=c["work"]))
    listed, single = [], []
    for c in got:
        s, p = bank.get(c["fam"], ([], []))
        (listed if p and (R.random() < 0.4 or not s) else single if s else []).append(c)
    while listed:
        k = R.choice([1, 2, 2, 3]); part, listed = listed[:k], listed[k:]
        texts = [fill(R.choice(bank[c["fam"]][1]), c["slots"]) for c in part]
        body = texts[0] if len(texts) == 1 else ", ".join(texts[:-1]) + R.choice([" and ", ", and ", ", plus "]) + texts[-1]
        lead = R.choice(TEST_LEADS if split == "test" else LEADS); sent = lead.format(body)
        if lead.startswith("{}"): sent = sent[0].upper() + sent[1:]
        for c, t in zip(part, texts): stmt(c, t if t in sent else t[0].upper() + t[1:], sent)
    for c in single:
        raw = R.choice(bank[c["fam"]][0]); text, sent = fill(span(R, raw, c["fam"], c["slots"]), c["slots"]), fill(raw, c["slots"])
        sent = sent[0].upper() + sent[1:]
        if R.random() < 0.3:  # a neutral sentence before or after, as emails run on
            extra = R.choice(bank["no_fact"][0]) if bank["no_fact"][0] else ""
            if len(extra) < 90 and "{" not in extra and R.random() < 0.5: sent = f"{extra} {sent}" if R.random() < 0.5 else f"{sent} {extra}"
        stmt(c, text, sent)
    R.shuffle(out); h = w.hotels[0]
    return dict(id=f"r4-{split}-{seed}-{i:04d}", hotel=h["name"], group=w.group, region=h["region"], send=f"2026-{R.randint(10, 12)}-{R.randint(10, 28)}", catalog=w.catalog, records=len(w.recs), statements=out)

def main():
    ap = argparse.ArgumentParser(description=__doc__); ap.add_argument("split", choices=["train", "test"]); ap.add_argument("rows", type=int); ap.add_argument("seed", type=int); ap.add_argument("out"); ap.add_argument("--full", action="store_true"); ap.add_argument("--avoid")
    a = ap.parse_args(); bank = load_bank(a.split); D = [row(a.split, a.seed, i, bank, a.full) for i in range(a.rows)]
    if a.avoid:  # a test never repeats a sentence of the training rows
        known = {s["sentence"].lower() for l in open(a.avoid) for s in json.loads(l)["statements"]}
        for r in D: r["statements"] = [s for s in r["statements"] if s["sentence"].lower() not in known]
    D = [r for r in D if len(r["statements"]) >= 4]
    open(a.out, "w").write("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in D)); S = [s for r in D for s in r["statements"]]
    print(len(D), "rows", len(S), "claims", dict(collections.Counter(s["relation"] for s in S)), "records", sum(r["records"] for r in D) // len(D), "characters", sum(len(r["catalog"]) for r in D) // len(D))
    bad = [s for s in S if s["text"] not in s["sentence"] or "{" in s["sentence"]]; print("bad", len(bad), bad[:2]); print(collections.Counter(s["type"].split("_")[0] if s["type"].startswith("unfiled") else s["type"].split(".")[-1] for s in S).most_common(60))

if __name__ == "__main__": main()
