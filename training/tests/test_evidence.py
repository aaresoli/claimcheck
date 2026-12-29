"""The published fine-tuning numbers, worked out again from every answer in evidence/.

python3 -m unittest discover -s training/tests
"""

import csv
import json
import pathlib
import sys
import unittest

HERE = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))

import recount  # noqa: E402

DATA = HERE.parent / "data"
CLAIMS = {test: recount.load(test) for test in recount.TESTS}


def card(name):
    return json.loads((DATA / name).read_text())


class Published(unittest.TestCase):
    def test_the_labels_are_those_of_the_locked_tests(self):
        for test in ("multi", "hard"):
            rows = [json.loads(line) for line in (HERE / f"locked/final-{test}.jsonl").read_text().splitlines()]
            locked = {(row["id"], n): s["relation"] for row in rows for n, s in enumerate(row["statements"])}
            self.assertEqual({(x["row"], x["n"]): x["gold"] for x in CLAIMS[test]}, locked)

    def same(self, test, run, score):
        right, accepted, wrong = recount.count(CLAIMS[test], run)
        want = (score["right"], score["wrongAccepted"]["accepted"], score["wrongAccepted"]["of"], score["claims"])
        self.assertEqual((right, accepted, wrong, len(CLAIMS[test])), want, f"{run} on {test}")

    def test_small_models(self):
        small = card("small-models.json")
        for test, score in small["reference"]["tests"].items():
            self.same(test, "30b-stock", score)
        for model in small["models"]:
            short = f"{model['paramsB']}b"
            for test in recount.TESTS:
                self.same(test, f"{short}-tuned", model["tuned"][test])
                # The untrained model was asked in two ways on the locked tests; the better one counts.
                ways = [f"{short}-{way}" for way in ("think", "direct") if f"{short}-{way}" in recount.runs(CLAIMS[test])]
                pool = CLAIMS["project" if test == "project" else "pooled"]
                self.same(test, max(ways, key=lambda run: recount.count(pool, run)[0]), model["stock"][test])
            for test, published in model["againstReference"]["changeRange"].items():
                got = recount.change(CLAIMS[test], "30b-stock", f"{short}-tuned")
                self.assertEqual([round(x, 1) for x in got], published, f"{short} on {test}")

    def test_round_2(self):
        comparisons = card("model-card.json")["rounds"][1]["comparisons"]
        for test, x in zip(("multi", "hard", "project"), comparisons, strict=True):
            result = x["result"]
            for run in ("stock", "tuned"):
                right, accepted, wrong = recount.count(CLAIMS[test], f"30b-{run}")
                want = (result[run]["right"], result["wrongAccepted"][run], result["wrongAccepted"]["of"])
                self.assertEqual((right, accepted, wrong), want, f"{run} on {test}")
            got = recount.change(CLAIMS[test], "30b-stock", "30b-tuned")
            self.assertEqual([round(v, 1) for v in got], result["changeRange"], test)


class Losses(unittest.TestCase):
    def test_every_run_has_its_steps_and_a_held_out_loss_that_fell(self):
        with open(HERE / "evidence/loss.csv") as f:
            rows = list(csv.DictReader(f))
        for run, steps in {"30b-round-2": 175, "4b": 146, "1.7b": 160, "0.6b": 160}.items():
            held = [(int(x["step"]), float(x["loss"])) for x in rows if x["run"] == run and x["split"] == "held_out"]
            self.assertEqual(held[0][0], 0, run)
            self.assertGreaterEqual(held[-1][0], steps - 15, run)
            self.assertLess(held[-1][1], held[0][1] / 10, run)


if __name__ == "__main__":
    unittest.main()
