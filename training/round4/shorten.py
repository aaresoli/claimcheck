"""Step 1 of round 4: the project's claims again with a shorter catalog. own: only the first group. top40: the 40 best by word overlap."""
import json, math, re, sys
from collections import Counter
rows = [json.loads(l) for l in open("real-dev.jsonl")]
words = lambda t: [re.sub(r"(ing|es|s|ed)$", "", x) for x in re.findall(r"[a-z0-9]+", t.lower()) if len(x) > 1]
def bm25(q, docs):
    N = len(docs); toks = [Counter(words(d)) for d in docs]; df = Counter(t for d in toks for t in d); L = sum(sum(d.values()) for d in toks) / N
    return [sum(math.log(1 + (N - df[t] + .5) / (df[t] + .5)) * d[t] * 2.2 / (d[t] + 1.2 * (.25 + .75 * sum(d.values()) / L)) for t in set(q) if t in d) for d in toks]
own, top = [], []
for r in rows:
    head, rest = r["catalog"].split("\n\n"); own.append({**r, "catalog": head})
    A, B = head.split("\n"), rest.split("\n"); docs = A[1:] + B[1:]; best = Counter()
    ranks = []
    for s in r["statements"]:
        sc = bm25(words(s["text"] + " " + s["sentence"]), docs)
        sc = [x * (1.3 if i < len(A) - 1 else 1) for i, x in enumerate(sc)]
        ranks.append(sorted(range(len(docs)), key=lambda i: -sc[i]))
    keep = set(); k = 0
    while len(keep) < 40:
        for q in ranks: keep.add(q[k])
        k += 1
    n = len(A) - 1
    top.append({**r, "catalog": "\n".join([A[0]] + [docs[i] for i in range(n) if i in keep]) + "\n\n" + "\n".join([B[0]] + [docs[i] for i in range(n, len(docs)) if i in keep])})
for name, R in (("real-own", own), ("real-top40", top)):
    open(name + ".jsonl", "w").write("".join(json.dumps(r) + "\n" for r in R)); print(name, sum(r["catalog"].count("\nF") for r in R) / len(R))
