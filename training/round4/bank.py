"""Nemotron (local, Ollama) words each family: sentences with the claim marked [[like this]], and short phrases. Code rejects a line
that loses a slot, adds a number, or puts a value outside the mark."""
import json, pathlib, re, subprocess, sys, time, urllib.request
import families
OUT = pathlib.Path(__file__).with_name("bank.jsonl"); URL = "http://127.0.0.1:11434/api/chat"
VALUE = {"{x}", "{a}", "{b}", "{n}", "{t}", "{when}", "{item}", "{deal}"}
FREE = re.compile(r"\b(free|complimentary|no charge|on us|on the house|no extra|no cost|included|gratis)\b", re.I)
import threading
LOCK = threading.Lock()
STYLES = ["warm and chatty", "short and punchy", "plain and factual", "playful and informal", "calm and polished", "like a list of highlights"]

def cool():
    t = lambda: int(subprocess.run(["nvidia-smi", "--query-gpu=temperature.gpu", "--format=csv,noheader"], capture_output=True, text=True).stdout.strip() or 0)
    if t() >= 77:
        while t() > 66: time.sleep(3)

def ask(p, seed):
    cool()
    body = dict(model="nemotron-3.5-lightning:30b", messages=[{"role": "user", "content": p}], stream=False, think=False, keep_alive="10m", options=dict(temperature=1.0, top_p=0.95, seed=seed, num_ctx=8192, num_predict=2500))
    return json.load(urllib.request.urlopen(urllib.request.Request(URL, json.dumps(body).encode(), {"Content-Type": "application/json"}), timeout=300))["message"]["content"]

def clean(line, meaning, phrase):
    t = re.sub(r"^\s*(\d+[.)]|[-*•])\s*", "", line).strip().strip('"“”').replace("**", "").replace("[", "").replace("]", "")
    slots = set(re.findall(r"\{\w+\}", meaning))
    if set(re.findall(r"\{\w+\}", t)) != slots or any(t.count(x) != 1 for x in slots): return None
    if re.search(r"\d", re.sub(r"\{\w+\}", "", t).replace("24/7", "").replace("24-hour", "").replace("24 hours", "")) and not re.search("24|100%|9 AM", meaning): return None
    if re.search(r"24/7|24.hour|around the clock|always open|any ?time|never close", t, re.I) and "24" not in meaning: return None
    if FREE.search(t) and not re.search(r"free|nothing|no extra cost|no destination|include", meaning): return None
    if re.search(r"\{\w+\}\s*%|[$€£]\s*\{|the hotel offers .* and it|marked|placeholder|^here (are|is)", t, re.I): return None
    n = len(t.split())
    return t if (1 <= n <= 14 if phrase else 4 <= n <= 40 and t[-1] in ".!?") else None


KEY = dict(indoor_pool="pool|swim|laps", rooftop_pool="roof", gym="gym|fitness|work ?out|weights|train", spa="spa|treatment|massage", restaurant="restaurant|dinner|dining|dine|table|eat", bar="bar|lounge|cocktail|drinks", breakfast="breakfast|morning meal",
    wifi="wi-?fi|internet|online|connected", self_parking="park|garage", valet="valet|park your car|keys", shuttle="shuttle|ride|airport|terminal", ev="charg|electric|EV", pets="pet|dog|cat|four-legged|furry|paw", meeting="meeting|event|conference|boardroom",
    business="business|print", laundry="laundry|wash|clothes", room_service="room service|to your (room|door)|in-room|in your room", bikes="bike|cycl|ride|pedal", desk="concierge|desk", accessible="accessib|mobility|roll-in|step-free", fridge="fridge|refrigerator",
    microwave="microwave", music="music|band|live|tunes", shop="shop|store|market|snack", mobile_key="phone|mobile|app|digital|key", kids_club="kid|child", sauna="sauna|steam", plus_tax="tax", rate_tax="tax", tax_in="tax", no_dest_fee="fee", dest_fee="fee", rate_fee="fee", offer_third="third|3rd|free night|night free", offer_refund="refund|prepa|final", offer_flex="refund|cancel|flex", tier_breakfast="breakfast", upgrade="upgrade|better|bigger|nicer|room", gift="gift|treat|welcome|surprise", member_wifi="wi-?fi|internet|online", refreshed="renovat|refresh|new|updat|redone|makeover|remodel", renovated="renovat|refresh|new|updat|redone|makeover|remodel", green="renewable|electric|energy|power", late="check|late|stay|sleep|linger")
TURNS = [("plain and factual", "Keep them clear and direct."), ("casual, as a friend would write", "Start most of them with a few neutral words about the trip, then say it."), ("short and lively", "Use under 10 words each. Vary the verbs."),
    ("polished and calm", "Avoid the obvious wording: say it the way a creative copywriter would, but the meaning must stay clear.")]


def main():
    from concurrent.futures import ThreadPoolExecutor
    done = {json.loads(l)["id"] for l in open(OUT)} if OUT.exists() else set(); t0 = time.time()

    def one(item):
        k, (b, meaning) = item
        if b in done: return
        S, P, tried = {}, {}, 0; slots = sorted(set(re.findall(r"\{\w+\}", meaning))); values = [s for s in slots if s in VALUE]; key = KEY.get(b.split(".")[0])
        keep = ""
        if slots: keep = f" Keep {' and '.join(slots)} in every line, exactly as written, once each: code replaces them later with finished values such as \"$120\", \"20%\", \"6 am\" or a name, so write no currency or percent sign beside them."
        for turn, (style, how) in enumerate(TURNS[:2] if b.startswith("unfiled") else TURNS):
            p = f"""You write lines for hotel marketing emails. Every line must clearly say this and nothing more:

{meaning}.

Write 14 different full sentences. Style: {style}. {how} Vary the openings; do not start more than two the same way.{keep} Never invent a number, a price, a time, a condition or another hotel feature.

After the sentences write a line with only ###, then 8 short phrases for a list. Each names the thing and says the same on its own, like "a bar open {{a}} to {{b}}" or "late checkout for members" would for other topics.

One item per line, no numbering, no comments."""
            try: text = ask(p, 1000 * turn + k)
            except Exception as e: print(b, repr(e)[:100], flush=True); continue
            a, _, z = text.partition("###")
            for line in a.split("\n") + ["###"] + z.split("\n"):
                if line == "###": a = None; continue
                if not line.strip(): continue
                tried += 1; c = clean(line, meaning, a is None)
                if c and (not key or re.search(key, c, re.I)): (P if a is None else S)[c.rstrip(".") if a is None else c] = 1
        with LOCK, open(OUT, "a") as f: f.write(json.dumps(dict(id=b, meaning=meaning, sentences=list(S), phrases=list(P)), ensure_ascii=False) + "\n")
        print(b, len(S), len(P), "of", tried, f"{time.time() - t0:.0f}s", flush=True)

    with ThreadPoolExecutor(4) as ex: list(ex.map(one, enumerate(families.banks().items())))


if __name__ == "__main__": main()
