"""Checks the confidence and the cut-off of round 4b without a model."""

import importlib.util
import math
import pathlib
import unittest

SMALL = pathlib.Path(__file__).resolve().parents[1] / "small"


def load(name):
    spec = importlib.util.spec_from_file_location(f"small_{name}", SMALL / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


evaluate, cutoff = load("evaluate"), load("cutoff")


def claim(gold, pred, p):
    return dict(gold=gold, pred=pred, p_verdict=p, p_step=p / 2)


class Confidence(unittest.TestCase):
    def test_reads_each_step_and_ignores_the_json(self):
        words = [("1", 0.5), (". King -> x", 1), (" ->", 1), (" same", 0.8), (" F1\n", 0.1), ("2. a", 1), (" ->", 1)]
        words += [(" not", 0.5), ("_covered", 0.5), ("\n</think>", 1), ("3. z -> same", 0.1)]
        got = evaluate.confidence([dict(token=t, logprob=math.log(p)) for t, p in words])
        self.assertEqual(set(got), {1, 2})
        self.assertAlmostEqual(got[1][0], 0.8)
        self.assertAlmostEqual(got[1][1], 0.4)
        self.assertAlmostEqual(got[2][0], 0.25)


class CutOff(unittest.TestCase):
    rows = [claim("conflicts", "same", p) for p in (0.9, 0.7, 0.2)] + [claim("conflicts", "conflicts", 0.99)] * 7
    rows += [claim("same", "same", p) for p in (0.95, 0.8, 0.7, 0.1)]

    def test_keeps_to_the_target_and_doubts_no_more_than_needed(self):
        cut = cutoff.pick(self.rows, "p_verdict", 0.1)
        self.assertEqual(cut, 0.8)  # a tie with a wrong claim (0.7) is not accepted
        self.assertEqual(cutoff.counts(self.rows, "p_verdict", cut), (1, 10, 2, 4))

    def test_no_cut_when_the_target_is_already_met(self):
        self.assertEqual(cutoff.pick(self.rows, "p_verdict", 0.3), 0.0)

    def test_zero_target_accepts_no_wrong_claim(self):
        cut = cutoff.pick(self.rows, "p_verdict", 0.0)
        self.assertEqual(cutoff.counts(self.rows, "p_verdict", cut)[0], 0)


if __name__ == "__main__":
    unittest.main()
