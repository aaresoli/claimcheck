#!/usr/bin/env python3
"""DPO on single steps: teaches the tuned model to prefer the right step over the wrong one it wrote itself.

    python round4/dpo.py --model model/Qwen3-4B --init runs/a/final --pairs pairs.jsonl --out runs/dpo --deadline 07:00

Each pair from mine.py shares the prompt and the steps before; only one line differs, so the loss looks at that line alone.
The reference is the model as it was at the start (its scores are worked out first, once). A small extra term keeps the right line
likely in itself, because plain DPO may lower both. Same safety code as ../train2.py.
"""

import argparse
import datetime
import json
import math
import pathlib
import random
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "small"))

import train as sft  # noqa: E402  small/train.py
import train2 as base  # noqa: E402

GIB = base.GIB


def encode(tok, pair):
    prompt = tok.apply_chat_template(pair["prompt"], tokenize=False, add_generation_prompt=True, enable_thinking=True)
    before = base.ids(tok, prompt + "<think>\n" + pair["before"])
    return before, base.ids(tok, pair["chosen"]), base.ids(tok, pair["rejected"])


def logp(torch, model, before, line):
    """Log probability of the line after the text before it."""
    x = torch.tensor([before + line], device="cuda:0")
    y = torch.tensor(line, device="cuda:0")
    with torch.autocast("cuda", dtype=torch.bfloat16):
        logits = model(input_ids=x, use_cache=False, logits_to_keep=len(line) + 1).logits
    return -torch.nn.functional.cross_entropy(logits[0, :-1].float(), y, reduction="sum")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--model", required=True)
    ap.add_argument("--init", required=True, help="the adapter to start from")
    ap.add_argument("--pairs", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--deadline", required=True, help="HH:MM today")
    ap.add_argument("--epochs", type=float, default=1)
    ap.add_argument("--lr", type=float, default=3e-5)
    ap.add_argument("--beta", type=float, default=0.1)
    ap.add_argument("--anchor", type=float, default=0.1, help="weight of the term that keeps the right line likely")
    ap.add_argument("--accum", type=int, default=4)
    ap.add_argument("--cap", type=int, default=50)
    ap.add_argument("--keep", type=int, default=15, help="GiB of kept activations for each of the two lines")
    a = ap.parse_args()
    hour, minute = map(int, a.deadline.split(":"))
    end = datetime.datetime.now().replace(hour=hour, minute=minute, second=0).timestamp() - 30
    if end < time.time() + 60:
        sys.exit("deadline is in the past")
    guard = base.Guard(base.preflight())

    from transformers import AutoModelForCausalLM, AutoTokenizer

    tok = AutoTokenizer.from_pretrained(a.model)
    pairs = [encode(tok, json.loads(line)) for line in open(a.pairs)]
    random.Random(3407).shuffle(pairs)

    import torch
    from peft import PeftModel

    base.CAP_GIB = a.cap
    base.cap_gpu(torch)
    torch.manual_seed(3407)
    try:
        model = AutoModelForCausalLM.from_pretrained(
            a.model, dtype=torch.bfloat16, device_map={"": 0}, attn_implementation="sdpa", use_kernels=False
        )
        model.config.use_cache = False
        model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant": False})
        layers, hidden = model.model.layers, model.config.hidden_size
        model = PeftModel.from_pretrained(model, a.init, is_trainable=True)
        params = [p for p in model.parameters() if p.requires_grad]
        opt = torch.optim.AdamW(params, lr=a.lr, weight_decay=0.0, fused=True)

        def reference(some):
            model.eval()
            out = []
            with torch.no_grad():
                for before, good, bad in some:
                    guard.cool()
                    out.append((logp(torch, model, before, good).item(), logp(torch, model, before, bad).item()))
            model.train()
            return out

        ref = reference(pairs)
        prefers = sum(g > b for g, b in ref)
        sft.log(f"{len(pairs)} pairs; right line already likelier in {prefers}")
        steps = max(1, int(a.epochs * len(pairs) / a.accum))
        t0, why, done = time.time(), "steps done", 0
        for step in range(steps):
            avg = (time.time() - t0) / step if step else 0
            if time.time() + avg > end or (pathlib.Path(a.out) / "STOP").exists():
                why = "deadline or STOP file"
                break
            for group in opt.param_groups:
                group["lr"] = a.lr * min(1, (step + 1) / 5) * 0.5 * (1 + math.cos(math.pi * step / steps))
            total = margin = 0.0
            for k in range(a.accum):
                guard.cool()
                i = (step * a.accum + k) % len(pairs)
                before, good, bad = pairs[i]
                sft.fit_layers(layers, hidden, len(before) + max(len(good), len(bad)), a.keep)
                lg, lb = logp(torch, model, before, good), logp(torch, model, before, bad)
                gain = (lg - ref[i][0]) - (lb - ref[i][1])
                loss = -torch.nn.functional.logsigmoid(a.beta * gain) - a.anchor * lg / len(good)
                if not math.isfinite(loss.item()):
                    base.die(13, "loss is not finite")
                (loss / a.accum).backward()
                total, margin = total + loss.item() / a.accum, margin + gain.item() / a.accum
            torch.nn.utils.clip_grad_norm_(params, 1.0)
            opt.step()
            opt.zero_grad(set_to_none=True)
            done = step + 1
            if step < 3 or done % 5 == 0:
                sft.log(
                    f"step {done}/{steps} loss {total:.4f} gain {margin:+.2f} "
                    f"peak {torch.cuda.max_memory_allocated() / GIB:.1f} GiB avail {base.available_gib():.0f} temp {guard.temp}C"
                )
        base.save(model, pathlib.Path(a.out), "final")
        sft.log(f"stopped: {why}. {done} steps, {time.time() - t0:.0f}s, lowest MemAvailable {guard.min_avail:.0f} GiB")
        after = reference(pairs[:40])
        better = sum(g > b for g, b in after), sum(g > b for g, b in ref[:40])
        sft.log(f"saved; right line likelier in {better[0]} of the first 40 pairs (before: {better[1]})")
    except torch.OutOfMemoryError as e:
        base.die(12, f"GPU out of memory under the cap: {str(e)[:200]}")


if __name__ == "__main__":
    main()
