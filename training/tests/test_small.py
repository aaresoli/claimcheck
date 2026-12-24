"""Checks on the round 3 scripts in small/. Standard library only, no GPU, no model.

python3 -m unittest discover -s training/tests
"""

import hashlib
import importlib.util
import json
import pathlib
import re
import sys
import unittest
from types import SimpleNamespace

HERE = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))


def load(name):
    """small/ has a train.py and an evaluate.py of its own, so they get other names here."""
    spec = importlib.util.spec_from_file_location(f"small_{name}", HERE / "small" / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


train, evaluate, card_entry = load("train"), load("evaluate"), load("card_entry")


def sample():
    return [json.loads(line) for line in (HERE / "sample/train2-sample.jsonl").read_text().splitlines()]


class Target(unittest.TestCase):
    def test_working_inside_think_then_json_that_gives_back_the_labels(self):
        for row in sample():
            text = train.target(row)
            match = re.fullmatch(r"<think>\n(.*)\n</think>\n\n(\{.*\})<\|im_end\|>", text, re.S)
            self.assertIsNotNone(match, row["id"])
            self.assertEqual(text.count("<think>") + text.count("</think>") + text.count("<|im_end|>"), 3)
            steps = match[1].split("\n")
            self.assertEqual(steps, [f"{i}. {s['work']}" for i, s in enumerate(row["statements"], 1)])
            want = [{"n": i, "keys": s["keys"], "relation": s["relation"]} for i, s in enumerate(row["statements"], 1)]
            self.assertEqual(json.loads(match[2])["links"], want)

    def test_the_evaluator_scores_a_perfect_target_as_all_right(self):
        for row in sample():
            links, error = evaluate.read_answer(train.target(row).removesuffix("<|im_end|>"), "stop")
            self.assertIsNone(error)
            self.assertTrue(all(x["ok"] for x in evaluate.score(row, links)), row["id"])

    def test_a_row_without_working_is_refused(self):
        row = sample()[0]
        del row["statements"][0]["work"]
        with self.assertRaises(SystemExit):
            train.target(row)


class LayerBudget(unittest.TestCase):
    def kept(self, tokens, hidden=2560, count=36, **options):
        layers = [SimpleNamespace() for _ in range(count)]
        train.fit_layers(layers, hidden, tokens, **options)
        flags = [not layer.gradient_checkpointing for layer in layers]
        self.assertEqual(flags, sorted(flags, reverse=True), "the kept layers come first")
        return sum(flags)

    def test_never_more_than_the_budget(self):
        for hidden in (1024, 2048, 2560):
            for budget in (1, 8, train.KEEP_GIB):
                for tokens in range(200, train.MAX_TOKENS + 1, 200):
                    kept = self.kept(tokens, hidden, budget_gib=budget)
                    self.assertLessEqual(kept * tokens * hidden * train.KEPT_BYTES, budget * train.GIB)

    def test_short_rows_keep_all_and_long_rows_do_not(self):
        self.assertEqual(self.kept(1000), 36)
        self.assertLess(self.kept(train.MAX_TOKENS), 36)
        self.assertGreater(self.kept(train.MAX_TOKENS), 0)

    def test_a_short_row_after_a_long_one_keeps_all_again(self):
        layers = [SimpleNamespace() for _ in range(36)]
        train.fit_layers(layers, 2560, train.MAX_TOKENS)
        train.fit_layers(layers, 2560, 1000)
        self.assertFalse(any(layer.gradient_checkpointing for layer in layers))


class AnswerParser(unittest.TestCase):
    good = '{"links":[{"n":1,"keys":["F1"],"relation":"same"}]}'
    links = [{"n": 1, "keys": ["F1"], "relation": "same"}]

    def test_readable_answers(self):
        for text in (self.good, f"<think>\nx\n</think>\n\n{self.good}", f"```json\n{self.good}\n```"):
            self.assertEqual(evaluate.read_answer(text, "stop"), (self.links, None))

    def test_json_inside_the_thinking_is_not_the_answer(self):
        self.assertEqual(evaluate.read_answer(f'{{"links":[]}}</think>{self.good}', "stop"), (self.links, None))
        self.assertEqual(evaluate.read_answer(f"{self.good}</think>", "stop"), ([], "unreadable answer"))

    def test_cut_off_answers(self):
        for text in (None, "", self.good[:30], self.good[:-2]):
            self.assertEqual(evaluate.read_answer(text, "length"), ([], "cut off"))

    def test_broken_answers(self):
        for text in (None, "", "no JSON here", "{broken}", '{"answer":[]}', self.good[:-2]):
            self.assertEqual(evaluate.read_answer(text, "stop"), ([], "unreadable answer"))

    def test_links_that_are_not_a_list_give_no_answers(self):
        self.assertEqual(evaluate.read_answer('{"links":5}', "stop"), ([], None))


class CardEntry(unittest.TestCase):
    def test_missing_files_give_pending_and_ranges_are_paired(self):
        def side(oks):
            return {("r", n): dict(ok=ok, gold="conflicts", pred="same") for n, ok in enumerate(oks)}

        none = {"multi": None, "hard": None}
        a, b = {"multi": side([1, 1]), "hard": side([1, 0])}, {"multi": side([0, 0]), "hard": side([1, 0])}
        self.assertEqual(card_entry.score(none, "pooled"), "pending")
        self.assertEqual(card_entry.change(a, none, "pooled"), "pending")
        self.assertEqual(card_entry.change(a, a, "pooled"), [0.0, 0.0])
        self.assertEqual(card_entry.change(a, b, "multi"), [100.0, 100.0])
        got = card_entry.score(a, "pooled")
        self.assertEqual((got["right"], got["claims"]), (3, 4))
        self.assertEqual(got["wrongAccepted"], {"accepted": 4, "of": 4})


class Plan(unittest.TestCase):
    def test_the_plan_is_the_one_written_before_training(self):
        digest = hashlib.sha256((HERE / "plans/round-3.md").read_bytes()).hexdigest()
        self.assertEqual(digest, "41770c78318ea33d4a4898eac3bcaf1f95ecc465565729e0057cd5a848720adc")


if __name__ == "__main__":
    unittest.main()
