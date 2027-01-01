"""The numbers published for round 4b are the ones in the evidence file."""

import pathlib
import sys
import unittest

HERE = pathlib.Path(__file__).resolve().parents[1]
sys.path[:0] = [str(HERE), str(HERE / "round4"), str(HERE / "small")]

import report  # noqa: E402

# model: fully right, wrong accepted and true doubted on the locked tests, then both again with the cut-off
LOCKED = {
    "stock": (471, 370, 30, None, None),
    "round3": (854, 15, 107, 9, 153),
    "round4a": (845, 57, 64, None, None),
    "round4b": (933, 22, 34, 12, 93),
    "round4b-seed2": (920, 46, 24, 13, 140),
    "round4b-dpo": (870, 47, 72, 11, 227),
}
PROJECT = {"round4b": (805, 43, 55, 9, 193), "round4b-seed2": (818, 58, 35, 10, 277), "round4b-dpo": (761, 32, 110, 2, 465)}


class Published(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.claims = report.load()

    def numbers(self, model, tests):
        some = report.answers(self.claims, model, tests)
        cut = report.cutoff_of(self.claims, model)
        bad, _, doubted, _ = report.counts(some)
        after = report.counts(some, *cut) if cut else (None,) * 4
        return sum(x["ok"] for x in some), bad, doubted, after[0], after[2]

    def test_counts(self):
        for tests, table in ((report.NEW, LOCKED), (("project",), PROJECT)):
            for model, want in table.items():
                with self.subTest(model=model, tests=tests):
                    self.assertEqual(self.numbers(model, tests), want)

    def test_readme_and_plan_say_the_same(self):
        for name in ("README.md", "plans/round-4b.md"):
            text = (HERE / name).read_text()
            for model in ("stock", "round3", "round4b", "round4b-seed2", "round4b-dpo"):
                self.assertIn(f"{LOCKED[model][0]} (", text)


if __name__ == "__main__":
    unittest.main()
