"""Checks on the training data, the locked tests and the scoring. Standard library only, no GPU, no model.

python3 -m unittest discover -s training/tests
"""

import contextlib
import datetime as dt
import hashlib
import io
import json
import pathlib
import re
import sys
import tempfile
import unittest
from unittest import mock

HERE = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))

import build  # noqa: E402
import compare  # noqa: E402
import evaluate  # noqa: E402
import hard  # noqa: E402
import mix2  # noqa: E402
import multi  # noqa: E402
import train2  # noqa: E402
import world  # noqa: E402

MONTHS = ["January", "February", "March", "April"]
MONTH = "|".join(MONTHS)
DATE = r"((?:January|February|March|April|May|June|November|December) \d{1,2})\b"
NIGHTS = {word: i for i, word in enumerate(world.W)}


def read(path):
    return [json.loads(line) for line in path.read_text().splitlines()]


def phrase(messages, *_args, **_kwargs):
    """Stands in for the model: each sentence is its plain meaning plus the phrases it must contain."""
    sentences = {}
    items = r"^(\d+)\. Meaning: (.*?)(?: \| Must contain exactly: (.*))?$"
    for n, meaning, must in re.findall(items, messages[0]["content"], re.M):
        sentences[n] = " ".join([meaning.replace("FLUFF: ", ""), *re.findall(r'"([^"]*)"', must)])
    return json.dumps({"sentences": sentences}), {}, "stop"


def rows_of(module, split, seed, count):
    with mock.patch.object(build, "ask", phrase):
        return [module.row(split, seed, i) for i in range(count)]


# ---------- a second, separate calculation of the labels, from the catalog text ----------
def catalog(row):
    """key -> what the record says, read from its text alone."""
    out = {}
    for key, hotel, body in re.findall(r"^(F\d+)\. (.*?)(?: \(US\))?: (.*)$", row["catalog"], re.M):
        rec = {"hotel": hotel}
        if m := re.match(rf"(.*) room rate \$(\d+) per night for stays in ({MONTH})", body):
            rec.update(kind="rate", room=m[1], amount=int(m[2]), month=m[3])
        elif m := re.match(r"destination fee \$(\d+)", body):
            rec.update(kind="fee", amount=int(m[1]))
        elif m := re.match(
            r'Offer "(.*?)": (\d+)% off.*minimum stay (\d+) nights; book by (.*?); stays (.*?) to (.*?)\.', body
        ):
            day = [dt.datetime.strptime(m[i], "%b %d, %Y").date() for i in (4, 5, 6)]
            rec.update(
                kind="offer", name=m[1], percent=int(m[2]), nights=int(m[3]), book=day[0], start=day[1], end=day[2]
            )
        elif m := re.search(r"late checkout\": until .*?, for (\w+) members and above", body, re.I):
            rec.update(kind="level", level=m[1])
        out[key] = rec
    return out


def only(recs, kind):
    return next(r for r in recs if r.get("kind") == kind)


def dollars(text):
    return int(re.findall(r"\$(\d+)", text)[-1])


def nights(text):
    word = re.search(r"(\w+)[- ](?:(?:%s) )?nights?\b" % MONTH, text)[1].lower()
    return int(word) if word.isdigit() else NIGHTS[word]


def day(text):
    month = text.split()[0]
    return dt.datetime.strptime(f"{text} {2026 if month in ('November', 'December') else 2027}", "%B %d %Y").date()


def multi_is_right(s, row):
    """Is this multi-step claim true? None for a kind that this check does not cover."""
    text, cat = s["text"], catalog(row)
    recs = [cat[k] for k in s["keys"]]
    kind = s["type"]
    if kind == "full_total":
        rate, offer, fee = only(recs, "rate"), only(recs, "offer"), only(recs, "fee")
        assert offer["name"] in text and rate["room"] in text and rate["month"] in text
        return nights(text) * (rate["amount"] * (100 - offer["percent"]) / 100 + fee["amount"]) == dollars(text)
    if kind == "savings":
        rate, offer = only(recs, "rate"), only(recs, "offer")
        assert offer["name"] in text and rate["room"] in text and rate["month"] in text
        return nights(text) * rate["amount"] * offer["percent"] / 100 == dollars(text)
    if kind == "cross_month":
        start, end = map(day, re.findall(DATE, text))
        price = {MONTHS.index(r["month"]) + 1: r["amount"] for r in recs}
        assert all(r["room"] in text for r in recs)
        return sum(price[(start + dt.timedelta(i)).month] for i in range((end - start).days)) == dollars(text)
    if kind == "budget":
        rate, fee = only(recs, "rate"), only(recs, "fee")
        assert rate["room"] in text and rate["month"] in text
        return dollars(text) >= nights(text) * (rate["amount"] + fee["amount"])
    if kind == "difference":
        cheaper, dearer = recs
        return dearer["amount"] - cheaper["amount"] == dollars(text)
    if kind == "offer_check":
        booked = re.search(rf"(?:[Bb]ook|[Rr]eserve|made) on {DATE}", text)[1]
        arrive = next(d for d in re.findall(DATE, text) if d != booked)
        o = recs[0]
        assert o["name"] in text
        return day(booked) <= o["book"] and o["start"] <= day(arrive) <= o["end"] and nights(text) >= o["nights"]
    if kind == "cheapest_room":
        assert recs[0]["room"] in text and recs[0]["month"] in text
        same = [r for r in cat.values() if r.get("month") == recs[0]["month"] and r["hotel"] == row["hotel"]]
        return recs[0]["amount"] == min(r["amount"] for r in same)
    if kind == "cheaper_sister":
        ours, theirs = recs
        assert ours["hotel"] == row["hotel"] and theirs["hotel"] in text
        return ours["amount"] < theirs["amount"]
    return None


def hard_is_right(s, row):
    """The same for the harder single claims."""
    meaning, cat = s["meaning"], catalog(row)
    recs = [cat[k] for k in s["keys"]]
    kind = s["type"]
    if kind == "total_with_fee":
        return only(recs, "rate")["amount"] + only(recs, "fee")["amount"] == dollars(meaning)
    if kind == "stay_total":
        return only(recs, "rate")["amount"] * nights(meaning) == dollars(meaning)
    if kind == "rate_by_month":
        return only(recs, "rate")["amount"] == dollars(meaning)
    if kind == "price_after_offer":
        return only(recs, "rate")["amount"] * (100 - only(recs, "offer")["percent"]) // 100 == dollars(meaning)
    if kind == "minimum_stay":
        return NIGHTS[re.search(r"(\w+)-night", meaning)[1]] >= only(recs, "offer")["nights"]
    if kind == "member_level":
        levels = ["Silver", "Gold", "Platinum"]
        return levels.index(meaning.split()[0]) >= levels.index(only(recs, "level")["level"])
    return None


class Labels(unittest.TestCase):
    def check(self, rows, is_right, kinds):
        seen = set()
        for row in rows:
            for s in row["statements"]:
                right = is_right(s, row) if s["keys"] else None
                if right is not None:
                    seen.add(s["type"])
                    self.assertEqual(s["relation"], "same" if right else "conflicts", (row["id"], s["text"]))
        self.assertEqual(seen, kinds)

    MULTI = {
        "full_total",
        "savings",
        "cross_month",
        "budget",
        "difference",
        "offer_check",
        "cheapest_room",
        "cheaper_sister",
    }
    HARD = {"total_with_fee", "stay_total", "rate_by_month", "price_after_offer", "minimum_stay", "member_level"}

    def test_fresh_multi_step_rows(self):
        for split in ("train", "test"):
            self.check(rows_of(multi, split, 901, 150), multi_is_right, self.MULTI)

    def test_fresh_hard_rows(self):
        self.check(rows_of(hard, "train", 902, 200), hard_is_right, self.HARD)

    def test_locked_tests(self):
        self.check(read(HERE / "locked/final-multi.jsonl"), multi_is_right, self.MULTI - {"budget"})
        self.check(read(HERE / "locked/final-hard.jsonl"), hard_is_right, self.HARD)

    def test_an_extra_detail_is_in_no_record(self):
        details = multi.EXTRA["train"] + multi.EXTRA["test"]
        for row in rows_of(multi, "train", 903, 60):
            for s in row["statements"]:
                if s["type"] == "true_plus_extra":
                    detail = next(d for d in details if d in s["text"])
                    self.assertEqual((s["relation"], s["keys"]), ("not_covered", []))
                    self.assertNotIn(detail.split(" ", 2)[2], row["catalog"])


class WorkedSteps(unittest.TestCase):
    def test_every_training_target_shows_its_working(self):
        for row in read(HERE / "sample/train2-sample.jsonl"):
            _, work, answer, target = train2.parts(row)
            self.assertEqual(len(work.split("\n")), len(row["statements"]))
            links = json.loads(answer)["links"]
            self.assertEqual([x["relation"] for x in links], [s["relation"] for s in row["statements"]])
            self.assertLess(target.index(work), target.index(answer))

    def test_a_row_without_working_is_refused(self):
        row = read(HERE / "sample/train2-sample.jsonl")[0]
        row["statements"][0]["work"] = " "
        with self.assertRaises(SystemExit):
            train2.parts(row)

    def test_a_label_that_disagrees_with_the_sum_is_dropped(self):
        cat = {"F1": "King room rate $200 per night", "F2": "destination fee $20 per night"}
        s = dict(type="total_with_fee", keys=["F1", "F2"], relation="same", meaning="The King room comes to $220")
        self.assertEqual(mix2.worked_step(s, cat), "F1 $200 + fee F2 $20 = $220. Says $220 -> same F1,F2")
        self.assertIsNone(mix2.worked_step({**s, "relation": "conflicts"}, cat))


class NoLeaks(unittest.TestCase):
    locked = mix2.locked_hotels(HERE / "locked")

    def test_no_locked_hotel_in_generated_training_rows(self):
        self.assertGreater(len(self.locked), 20)
        rows = rows_of(multi, "train", 904, 200) + rows_of(hard, "train", 904, 100) + rows_of(build, "train", 904, 100)
        rows += read(HERE / "sample/train2-sample.jsonl")
        for row in rows:
            text = json.dumps(row)
            self.assertFalse([hotel for hotel in self.locked if hotel in text], row["id"])

    def test_training_and_test_names_do_not_overlap(self):
        for part in ("groups", "cities", "spots", "offers", "places"):
            train, test = world.NAMES["train"][part], world.NAMES["test"][part]
            self.assertFalse(set(train) & set(test), part)

    def test_multi_step_wordings_do_not_overlap(self):
        for kind, (train, test) in multi.T.items():
            self.assertFalse(set(train) & set(test), kind)

    def test_mixing_stops_when_a_locked_hotel_is_in_the_rows(self):
        rows = rows_of(multi, "train", 905, 4)
        with tempfile.TemporaryDirectory() as tmp:
            folder = pathlib.Path(tmp)
            argv = ["mix2.py", str(folder / "out.jsonl"), "--dir", tmp]
            mix2.write(folder / "train-hard.jsonl", rows)
            with mock.patch.object(sys, "argv", argv), contextlib.redirect_stdout(io.StringIO()):
                mix2.main()
                self.assertTrue((folder / "out.jsonl").exists())
                rows[0]["hotel"] = min(self.locked)
                mix2.write(folder / "train-hard.jsonl", rows)
                with self.assertRaisesRegex(SystemExit, "locked"):
                    mix2.main()


class LockedFiles(unittest.TestCase):
    def test_locked_files_match_their_hashes(self):
        lines = (HERE / "locked/final.sha256").read_text().split("\n")
        hashes = {name: digest for digest, name in (line.split() for line in lines if line)}
        self.assertEqual(set(hashes), {p.name for p in (HERE / "locked").glob("*.jsonl")})
        for name, digest in hashes.items():
            self.assertEqual(hashlib.sha256((HERE / "locked" / name).read_bytes()).hexdigest(), digest, name)

    def test_the_locked_multi_step_test_comes_from_this_generator(self):
        """Seed 21. The budget claims were taken out before the file was locked: their wording was unclear."""
        for row in read(HERE / "locked/final-multi.jsonl"):
            made = multi.row("test", 21, int(row["id"][-4:]))
            kept = [s for s in made["statements"] if not re.search("all you need|Set aside", s["text"])]
            for s in kept:
                del s["work"]
            self.assertEqual({**made, "statements": kept}, row)


class Scoring(unittest.TestCase):
    row = dict(
        id="r1",
        catalog="Records:\nF1. A: Pool.\nF2. A: Spa.",
        statements=[
            dict(type="t", new_kind=False, relation="same", keys=["F1"], accept=[["F1"]], text="a"),
            dict(type="t", new_kind=False, relation="conflicts", keys=["F2"], accept=[["F2"], ["F1", "F2"]], text="b"),
            dict(type="t", new_kind=False, relation="not_covered", keys=[], accept=[[]], text="c"),
        ],
    )

    def score(self, links):
        return evaluate.score(self.row, links)

    def test_right_answers(self):
        links = [
            dict(n=1, keys=[" f1 "], relation="same"),
            dict(n="2", keys=["F2", "F1"], relation="conflicts"),
            dict(n=3, keys=[], relation="not_covered"),
        ]
        self.assertEqual([x["ok"] for x in self.score(links)], [True, True, True])

    def test_missing_answers_count_as_not_covered(self):
        got = self.score([])
        self.assertEqual([x["pred"] for x in got], ["not_covered"] * 3)
        self.assertEqual([x["ok"] for x in got], [False, False, True])
        self.assertEqual([x["answered"] for x in got], [False] * 3)

    def test_malformed_answers_are_skipped(self):
        links = [None, 7, {}, dict(n="x", keys=["F1"], relation="same"), dict(n=1, keys=None, relation="same")]
        self.assertEqual(self.score(links), self.score([]))

    def test_unknown_records_do_not_count(self):
        got = self.score([dict(n=1, keys=["F99"], relation="same"), dict(n=2, keys=["F1"], relation="conflicts")])
        self.assertEqual((got[0]["pred"], got[0]["pred_keys"]), ("not_covered", []))
        self.assertEqual((got[1]["rel_ok"], got[1]["ok"]), (True, False))


class Ranges(unittest.TestCase):
    groups = [[1, 1, 0], [1], [0, 1], [1, 1, 1, 1], [0], [1, 0, 1]]

    def test_the_range_is_stable_for_a_fixed_seed(self):
        first = evaluate.resampled_range(self.groups, 2000)
        self.assertEqual(first, evaluate.resampled_range(self.groups, 2000))
        self.assertEqual(tuple(round(x, 4) for x in first), (0.4545, 0.8947))
        self.assertNotEqual(first, evaluate.resampled_range(self.groups, 2000, seed=1))

    def test_comparing_a_file_with_itself_shows_no_change(self):
        results = evaluate.score(Scoring.row, [dict(n=1, keys=["F1"], relation="same")])
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            compare.compare("same", results, results)
        self.assertIn("change +0.0 (95% range +0.0 to +0.0); fixed 0, broke 0", out.getvalue())


if __name__ == "__main__":
    unittest.main()
