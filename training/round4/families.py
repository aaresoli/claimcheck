"""Round 4 claim families: what a hotel email can say and the plain meaning of each. Code decides every label; Nemotron
only words the sentences (bank.py). Slots in {braces} are filled by code. Families in HELD_OUT never appear in training."""

# id: (record label, words for the thing, aspects)
AMENITIES = {
    "indoor_pool": ("Indoor pool", "an indoor pool", "exists hours"),
    "rooftop_pool": ("Rooftop pool", "a rooftop pool", "exists hours free"),
    "gym": ("Fitness center", "a gym", "exists hours allday free"),
    "spa": ("Spa", "a spa", "exists hours charged"),
    "restaurant": ("Restaurant", "a restaurant on site", "exists hours"),
    "bar": ("Bar / lounge", "a bar", "exists hours"),
    "breakfast": ("Breakfast", "breakfast", "exists hours free charged"),
    "wifi": ("Wi-Fi", "Wi-Fi", "exists free charged"),
    "self_parking": ("Self-parking", "self-parking", "exists free charged price"),
    "valet": ("Valet parking", "valet parking", "exists charged price"),
    "shuttle": ("Airport shuttle / car service", "an airport shuttle", "exists hours free charged"),
    "ev": ("EV charging", "electric car charging", "exists free charged"),
    "pets": ("Pet-friendly", "pets being welcome", "exists free price"),
    "meeting": ("Meeting space", "meeting rooms", "exists"),
    "business": ("Business center", "a business center with a printer", "exists allday free"),
    "laundry": ("Laundry", "a guest laundry", "exists charged"),
    "room_service": ("Room service", "room service, food brought to the room", "exists hours allday"),
    "bikes": ("Bikes", "bikes for guests to borrow", "exists hours free price"),
    "desk": ("Concierge", "a concierge desk that handles requests", "exists allday free"),
    "accessible": ("Accessible rooms", "accessible rooms", "exists free"),
    "fridge": ("In-room refrigerator", "a refrigerator in the room", "exists free"),
    "microwave": ("In-room microwave", "a microwave on request", "exists free"),
    "music": ("Live music", "live music in the evening", "exists free"),
    "shop": ("Lobby shop", "a lobby shop with snacks", "exists hours allday"),
    "mobile_key": ("Mobile check-in", "check-in and room key on the phone", "exists"),
    "kids_club": ("Kids club", "a supervised kids club", "exists hours free"),
    "sauna": ("Sauna", "a sauna", "exists hours free"),
}
ASPECT = {
    "exists": "The hotel offers {thing}. Nothing else about it: no price, no hours",
    "hours": "The hotel offers {thing}, and it is open or runs from {a} to {b}",
    "allday": "The hotel offers {thing}, and it is available 24 hours a day (word this freely, for example that it never closes)",
    "free": "The hotel offers {thing}, and it costs guests nothing",
    "charged": "The hotel offers {thing}, for an extra charge that is not in the room rate. Give no amount",
    "price": "The hotel offers {thing}, and it costs {x}",
}
OTHER = {
    "rate": "A {room} room costs {x} per night",
    "rate_tax": "A {room} room costs {x} per night, before taxes",
    "rate_from": "{room} rooms are available from {x} a night",
    "rate_fee": "A {room} room costs {x} per night with the mandatory destination fee already included",
    "rate_nights": "{n} nights in a {room} room cost {x} in total, before fees",
    "rate_offer": "With the offer called {offer}, a {room} room comes to {x} per night",
    "plus_tax": "Prices do not include taxes: taxes are added on top. The marked part is short, such as 'plus taxes'",
    "tax_in": "Prices already include all taxes",
    "dest_fee": "A mandatory destination fee of {x} per night is added to every stay",
    "no_dest_fee": "The hotel charges no destination or resort fee",
    "offer_pct": "The offer called {offer} gives {x} off the room rate",
    "offer_pct_min": "The offer called {offer} gives {x} off when guests stay at least {n} nights",
    "offer_min": "The offer called {offer} needs a stay of at least {n} nights. Name no discount",
    "offer_include": "The offer called {offer} comes with {item} at no extra cost",
    "offer_package": "The offer called {offer} is a package for {n} nights that costs {x} in total",
    "offer_third": "With the offer called {offer}, the third night is free",
    "offer_refund": "The offer called {offer} is prepaid and cannot be refunded",
    "offer_flex": "The offer called {offer} can be cancelled for a refund",
    "offer_ahead": "The offer called {offer} must be booked at least {n} days ahead",
    "offer_name": "Only the name of the offer called {offer} is mentioned, as an invitation. No terms",
    "member_rate": "Members of the loyalty program save {x} when they book direct",
    "points": "Members earn {x} points on their stay",
    "bonus": "Members earn {x} bonus points for a stay",
    "tier_bonus": "{tier} members earn {x} more points",
    "late": "{tier} members can check out late, until {t}, if available",
    "tier_breakfast": "{tier} members get free breakfast during their stay",
    "upgrade": "{tier} members get a better room at check-in when one is available",
    "gift": "{tier} members get a welcome gift when they arrive",
    "member_wifi": "Members get free Wi-Fi",
    "walk": "{place} is {n} minutes from the hotel on foot",
    "drive": "{place} is {n} minutes from the hotel by car",
    "renovated": "The hotel's {what} were renovated in {when}",
    "refreshed": "The hotel's {what} have been renovated recently. Give no date",
    "partner": "The hotel offers {deal}, together with an outside company of that name",
    "green": "The hotel runs on 100% renewable electricity",
    "no_fact": "No fact at all: a greeting, a mood, a call to action or a sign-off, without any hotel feature, price or offer",
    "praise": "Vague praise of the hotel or the city that cannot be checked, without any hotel feature, price or offer",
}
UNFILED = ["a small library", "a cinema room", "babysitting", "ski storage", "a rooftop garden", "pillow menus", "a welcome bottle of wine", "guided city walks", "in-room massages", "a helipad",
    "cooking classes", "a dry sauna suit rental", "free umbrellas", "picnic baskets", "early check-in at 9 AM", "a printed newspaper at the door", "a pottery studio", "a photo booth"]
UNFILED[11] = "ski and board rental"
for i, u in enumerate(UNFILED):
    OTHER[f"unfiled_{i}"] = f"The hotel offers {u}. Nothing else about it"
HELD_OUT = {"kids_club", "sauna", "renovated"}


def banks():
    """{bank id: meaning}"""
    out = {}
    for a, (_, thing, aspects) in AMENITIES.items():
        for s in aspects.split():
            out[f"{a}.{s}"] = ASPECT[s].replace("{thing}", thing)
    return {**out, **OTHER}
