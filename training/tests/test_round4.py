"""Checks the round 4 rows without a model: the labels, the marked phrases, and that training and test share nothing."""

import hashlib
import json
import pathlib
import re
import subprocess
import sys
import tempfile
import unittest

HERE = pathlib.Path(__file__).resolve().parents[1]
sys.path[:0] = [str(HERE), str(HERE / "round4")]

import gen  # noqa: E402
import mine  # noqa: E402

LOCKED = HERE / "locked" / "final-r4.jsonl"


def rows(split, n, seed=5):
    bank = gen.load_bank(split)
    return [gen.row(split, seed, i, bank, False) for i in range(n)]


def record(row, key):
    return next(line.split(": ", 1)[1] for line in row["catalog"].split("\n") if line.startswith(key + ". "))


class Round4(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.train = rows("train", 150)
        cls.locked = [json.loads(line) for line in LOCKED.read_text().splitlines()]
        cls.claims = [(r, s) for r in cls.train + cls.locked for s in r["statements"]]

    def test_statement_is_part_of_its_sentence(self):
        for _, s in self.claims:
            self.assertIn(s["text"], s["sentence"])
            self.assertNotRegex(s["sentence"], r"[{}\[\]]")

    def test_keys_exist_and_match_the_label(self):
        for r, s in self.claims:
            self.assertEqual(s["relation"] == "not_covered", not s["keys"])
            for key in s["keys"]:
                self.assertTrue(record(r, key))
            self.assertRegex(s["work"], mine.LINE.pattern[len(r"^(\d+)\. ") :])

    def test_price_labels_agree_with_the_records(self):
        """Worked out again from the catalog text, not from the generator's own values."""
        checked = 0
        for r, s in self.claims:
            if s["type"] not in ("rate", "rate_from", "rate_tax"):
                continue
            says = re.search(r"[$€£](\d[\d,]*\d)", s["text"])
            own = r["catalog"].split("\n\n")[0]
            prices = re.findall(r": ([\w ]+?) room rate [$€£]([\d,]+) per night", own)
            named = {n for n, _ in prices if n in (s["text"] if any(m in s["text"] for m, _ in prices) else s["sentence"])}
            named = {n for n in named if not any(n != m and n in m for m in named)}  # "King" inside "Corner King"
            if len(named) != 1:
                continue
            room = named.pop()
            on_file = {p for n, p in prices if n == room}
            self.assertEqual(says[1] in on_file, s["relation"] == "same", s["sentence"])
            checked += 1
        self.assertGreater(checked, 100)

    def test_offered_labels_agree_with_the_records(self):
        for r, s in self.claims:
            if s["type"].endswith(".exists") and s["keys"]:
                self.assertEqual("not offered" in record(r, s["keys"][0]), s["relation"] == "conflicts")
            if s["type"].endswith((".free", ".charged")):
                free = "free for every guest" in record(r, s["keys"][0])
                self.assertEqual(free == s["type"].endswith(".free"), s["relation"] == "same")

    def test_training_never_sees_the_held_out_kinds(self):
        held = {"kids_club", "sauna", "renovated"}
        self.assertFalse([s for r in self.train for s in r["statements"] if s["type"].split(".")[0] in held])
        self.assertGreater(sum(s["new_kind"] for r in self.locked for s in r["statements"]), 50)

    def test_training_and_test_share_no_names_or_wordings(self):
        for field in ("groups", "cities", "spots", "offers", "places", "rooms", "partners"):
            self.assertFalse(set(gen.NAMES["train"][field]) & set(gen.NAMES["test"][field]), field)
        train, test = gen.load_bank("train"), gen.load_bank("test")
        for family in train:
            for k in (0, 1):
                self.assertFalse(set(train[family][k]) & set(test[family][k]), family)

    def test_locked_file_is_the_one_that_was_locked(self):
        listed = (LOCKED.parent / "final.sha256").read_text().split()
        self.assertIn(hashlib.sha256(LOCKED.read_bytes()).hexdigest(), listed)

    def test_locked_file_can_be_made_again(self):
        with tempfile.TemporaryDirectory() as d:
            run = lambda *a: subprocess.run([sys.executable, HERE / "round4" / "gen.py", *a], check=True, capture_output=True)  # noqa: E731
            run("train", "1300", "41", f"{d}/train.jsonl")
            run("test", "60", "4242", f"{d}/test.jsonl", "--full", "--avoid", f"{d}/train.jsonl")
            self.assertEqual(pathlib.Path(f"{d}/test.jsonl").read_bytes(), LOCKED.read_bytes())

    def test_mining_keeps_only_wrong_steps(self):
        row = self.train[0]
        right = "\n".join(f"{i + 1}. {s['work']}" for i, s in enumerate(row["statements"]))
        self.assertEqual(mine.pairs(row, right), [])
        lines = right.split("\n")
        lines[1] = "2. No record covers this -> not_covered" if row["statements"][1]["keys"] else "2. F1: x -> same F1"
        got = mine.pairs(row, "\n".join(lines))
        self.assertEqual([p["n"] for p in got], [1])
        self.assertEqual(got[0]["before"], lines[0] + "\n")
        self.assertEqual(got[0]["chosen"], right.split("\n")[1] + "\n")


if __name__ == "__main__":
    unittest.main()
