"""mix4.py <rows file> <out.jsonl> <old rows>   The new rows plus a share of round 3's rows (multi-step sums), shuffled. Keeps 12 new rows aside for the loss."""
import json, random, sys, pathlib
new = [json.loads(l) for l in open(sys.argv[1])]; old = [json.loads(l) for l in open(pathlib.Path(__file__).parent.parent / "train2.jsonl")]
R = random.Random(4); R.shuffle(old); held, new = new[:12], new[12:]; rows = new + old[: int(sys.argv[3])]; R.shuffle(rows)
w = lambda p, D: open(p, "w").write("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in D))
w(sys.argv[2], rows); w(sys.argv[2].replace(".jsonl", "-eval.jsonl"), held); print(len(rows), "rows", len(held), "held out")
