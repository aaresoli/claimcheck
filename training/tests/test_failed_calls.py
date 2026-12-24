"""A failed call to the server must never pass as a model's answer. Standard library only, no GPU, no model.

python3 -m unittest discover -s training/tests
"""

import contextlib
import importlib.util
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

import compare  # noqa: E402
import evaluate  # noqa: E402
import llm  # noqa: E402

USAGE = {"completion_tokens": 5, "prompt_tokens": 7}
DATA = HERE / "locked/final-hard.jsonl"


def no_server(*_args, **_kwargs):
    raise OSError("connection refused")


def unreadable(*_args):
    return "I can't say.", USAGE, "stop"


def empty(*_args):
    return '{"links": []}', USAGE, "stop"


def small(name):
    spec = importlib.util.spec_from_file_location(f"small_{name}", HERE / "small" / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class FailedCalls(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = pathlib.Path(tmp.name)

    def run_main(self, module, *argv):
        """(standard output, standard error)"""
        out, err = io.StringIO(), io.StringIO()
        with mock.patch.object(sys, "argv", ["x", *map(str, argv)]):
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                module.main()
        return out.getvalue(), err.getvalue()

    def evaluate(self, name, ask):
        path = self.dir / name
        with mock.patch.object(llm, "ask", ask):
            out, _ = self.run_main(evaluate, DATA, path)
        return path, json.loads(evaluate.meta_path(path).read_text()), out

    def test_failed_calls_are_recorded_and_shown_first(self):
        path, meta, out = self.evaluate("a.json", no_server)
        self.assertEqual((meta["failed_calls"], meta["unreadable"], meta["prompts"]), (40, 0, 40))
        self.assertIn("connection refused", meta["first_error"])
        self.assertTrue(out.startswith("!!! 40 of 40 calls FAILED"), out[:80])
        self.assertIsInstance(json.loads(path.read_text()), list)
        again, _ = self.run_main(evaluate, "--report", path)
        self.assertTrue(again.startswith("!!! 40 of 40 calls FAILED"), again[:80])

    def test_an_unreadable_answer_is_the_models_own_failure(self):
        path, meta, out = self.evaluate("a.json", unreadable)
        self.assertEqual((meta["failed_calls"], meta["unreadable"]), (0, 40))
        self.assertNotIn("!!!", out)
        self.run_main(compare, path, path)

    def test_a_call_that_works_the_second_time_is_not_a_failure(self):
        row = json.loads(DATA.read_text().splitlines()[0])
        with mock.patch.object(llm, "ask", mock.Mock(side_effect=[OSError("x"), empty()])):
            self.assertEqual(evaluate.answer(row, "low")[1:], (5, 7, None, None))

    def test_compare_refuses_failed_calls_unless_told_otherwise(self):
        good, _, _ = self.evaluate("good.json", empty)
        bad, _, _ = self.evaluate("bad.json", no_server)
        for pair in ((good, bad), (bad, good)):
            with self.assertRaisesRegex(SystemExit, "refusing: 40 calls failed"):
                self.run_main(compare, *pair)
            out, err = self.run_main(compare, *pair, "--allow-failed")
            self.assertIn("n=360", out)
            self.assertIn("40 calls failed", err)

    def test_older_results_without_a_record_work_with_a_note(self):
        path, _, _ = self.evaluate("old.json", empty)
        evaluate.meta_path(path).unlink()
        out, err = self.run_main(compare, path, path)
        self.assertIn("n=360", out)
        self.assertIn("no record of failed calls", err)

    def test_the_model_page_entry_refuses_failed_calls(self):
        bad, _, _ = self.evaluate("4b-final-hard-tuned.json", no_server)
        with self.assertRaisesRegex(SystemExit, "refusing"):
            small("card_entry").load(bad)

    def test_a_failed_call_ends_a_small_model_run_and_saves_nothing(self):
        path = self.dir / "s.json"
        with mock.patch.object(llm, "cool"), mock.patch("urllib.request.urlopen", no_server):
            with self.assertRaises(OSError):
                self.run_main(small("evaluate"), DATA, path, "--model", "tuned", "--mode", "tuned")
        self.assertEqual(list(self.dir.iterdir()), [])


class RoundTwoRule(unittest.TestCase):
    """The README must state the whole rule from the plan, with the numbers of the model card."""

    readme = " ".join((HERE / "README.md").read_text().split())

    def test_both_parts_of_the_safety_rule_are_there(self):
        self.assertIn("not below -1 point", (HERE / "plans/round-2.md").read_text())
        self.assertIn("No drop of more than 1 point. **Met:** +1.1 points (−0.2 to +2.5)", self.readme)
        self.assertIn(
            "No more wrong claims accepted than the stock model. **Missed:** 2 against 1, of 129", self.readme
        )
        self.assertIn("only name a date", self.readme)
        self.assertIn("+0.8 points (−0.6 to +2.3)", self.readme)

    def test_the_round_two_table_matches_the_model_card(self):
        card = json.loads((HERE.parent / "data/model-card.json").read_text())
        rounds = next(r for r in card["rounds"] if r["name"] == "Round 2")
        for test in rounds["comparisons"]:
            r = test["result"]
            low, high = (f"{x:+.1f}".replace("-", "−") for x in r["changeRange"])
            wrong = r["wrongAccepted"]
            row = f"| {r['claims']} | {r['stock']['right']} | {r['tuned']['right']} | "
            end = f" ({low} to {high}) | {wrong['stock']} → {wrong['tuned']} of {wrong['of']} |"
            self.assertRegex(self.readme, f"{re.escape(row)}[^|]*{re.escape(end)}")


if __name__ == "__main__":
    unittest.main()
