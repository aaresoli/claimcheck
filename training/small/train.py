#!/usr/bin/env python3
"""LoRA training of a small Qwen3 model on one DGX Spark. This is the trainer of rounds 3 and 4.

    python small/train.py --model model/Qwen3-4B --data data/train2.jsonl --eval-data data/train2-eval.jsonl \\
        --out small/runs/4b --deadline 13:10

Same prompts, same worked steps and answers, and same safety code as ../train2.py. What differs: the weights are bf16
instead of 4-bit, the worked steps go inside Qwen's <think> block, and the GPU memory cap is 40 GiB.
Round 4 trains on longer rows: --max-tokens 14000 --cap 50 --keep 32. A file named STOP in the output folder ends the run
early and saves; --save-every keeps a copy on the way.
--check reads the rows and shows one, without the GPU.
"""

import argparse
import datetime
import json
import math
import pathlib
import random
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))  # first, so that "evaluate" is ../evaluate.py

import train2 as base  # noqa: E402
from evaluate import messages  # noqa: E402

GIB = base.GIB
CAP_GIB = 40
MAX_TOKENS = 9000
KEEP_GIB = 22  # for the activations that are kept for the backward pass
KEPT_BYTES = 75  # kept per token and hidden unit, in one layer
TARGETS = ["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"]


def target(row):
    """What the model learns to write: the worked steps where it thinks, then the JSON answer."""
    return f"<think>\n{base.work(row)}\n</think>\n\n{base.answer(row)}<|im_end|>"


def encode(tok, row):
    """Token ids of prompt and target."""
    prompt = tok.apply_chat_template(messages(row), tokenize=False, add_generation_prompt=True, enable_thinking=True)
    return base.ids(tok, prompt), base.ids(tok, target(row))


def fit_layers(layers, hidden, tokens, budget_gib=KEEP_GIB):
    """Keeps the activations of as many layers as the budget allows. The rest are computed again in the backward pass.
    Short rows keep all."""
    keep = int(budget_gib * GIB / (tokens * hidden * KEPT_BYTES))
    for i, layer in enumerate(layers):
        layer.gradient_checkpointing = i >= keep


def load_rows(tok, path, max_tokens=MAX_TOKENS):
    """(the rows that fit, the number of all rows). A row that is too long is left out whole, never cut."""
    with open(path) as f:
        rows = [encode(tok, json.loads(line)) for line in f if line.strip()]
    return [r for r in rows if base.size(r) <= max_tokens], len(rows)


def check(tok, path, max_tokens=MAX_TOKENS):
    rows, n = load_rows(tok, path, max_tokens)
    sizes = sorted(map(base.size, rows))
    with open(path) as f:
        prompt, answer = encode(tok, json.loads(f.readline()))
    print(f"{n} rows, {len(rows)} fit; longest {sizes[-1]}, mean {sum(sizes) / len(sizes):.0f}, total {sum(sizes)}")
    print(f"...{tok.decode(prompt[-20:])!r}\n{tok.decode(answer)[:300]!r}\n...{tok.decode(answer[-40:])!r}")


def log(text):
    print(time.strftime("%H:%M:%S ") + text, flush=True)


def order(rows, seed=3407):
    """Endless rows, shuffled for each pass. The longest row comes first, so a memory problem shows at once."""
    rng, first = random.Random(seed), True
    while True:
        idx = list(range(len(rows)))
        rng.shuffle(idx)
        if first:
            idx.remove(0)
            idx.insert(0, 0)
            first = False
        for i in idx:
            yield rows[i]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--model", required=True, help="folder with the base model")
    ap.add_argument("--data", required=True, help="training rows from ../mix2.py")
    ap.add_argument("--eval-data", help="held-out rows, to watch the loss")
    ap.add_argument("--out", help="folder for the adapter")
    ap.add_argument("--epochs", type=float, default=1)
    ap.add_argument("--deadline", help="HH:MM today, local time")
    ap.add_argument("--rank", type=int, default=16)
    ap.add_argument("--lr", type=float, default=2e-4)
    ap.add_argument("--accum", type=int, default=4, help="rows per step")
    ap.add_argument("--seed", type=int, default=3407, help="order of the rows and starting weights of the adapter")
    ap.add_argument("--max-tokens", type=int, default=MAX_TOKENS, help="longer rows are left out")
    ap.add_argument("--cap", type=int, default=CAP_GIB, help="GPU memory cap in GiB")
    ap.add_argument("--keep", type=int, default=KEEP_GIB, help="GiB for activations that are kept, not computed twice")
    ap.add_argument("--init", help="go on from this adapter instead of starting a new one")
    ap.add_argument("--save-every", type=int, default=0, help="save a copy every N steps")
    ap.add_argument("--check", action="store_true", help="only check the text, no GPU")
    a = ap.parse_args()
    if not a.check and not (a.out and a.deadline):
        ap.error("training needs --out and --deadline")

    from transformers import AutoModelForCausalLM, AutoTokenizer

    tok = AutoTokenizer.from_pretrained(a.model)
    if a.check:
        check(tok, a.data, a.max_tokens)
        return
    hour, minute = map(int, a.deadline.split(":"))
    end = datetime.datetime.now().replace(hour=hour, minute=minute, second=0).timestamp() - 30  # time for saving
    if end < time.time() + 60:
        sys.exit("deadline is in the past")
    guard = base.Guard(base.preflight())
    rows, n = load_rows(tok, a.data, a.max_tokens)
    held = load_rows(tok, a.eval_data, a.max_tokens)[0] if a.eval_data else []
    rows.sort(key=base.size, reverse=True)
    steps = max(1, round(a.epochs * len(rows) / a.accum))
    mean = sum(map(base.size, rows)) / len(rows)
    log(f"{pathlib.Path(a.model).name}: {len(rows)} of {n} rows, mean {mean:.0f} tokens, {steps} steps of {a.accum}")

    import torch
    from peft import LoraConfig, PeftModel, get_peft_model

    base.CAP_GIB = a.cap
    base.cap_gpu(torch)
    torch.manual_seed(a.seed)
    try:
        model = AutoModelForCausalLM.from_pretrained(
            a.model, dtype=torch.bfloat16, device_map={"": 0}, attn_implementation="sdpa", use_kernels=False
        )
        model.config.use_cache = False
        model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant": False})
        layers, hidden = model.model.layers, model.config.hidden_size
        lora = LoraConfig(
            r=a.rank, lora_alpha=a.rank, lora_dropout=0.0, bias="none", target_modules=TARGETS, task_type="CAUSAL_LM"
        )
        model = PeftModel.from_pretrained(model, a.init, is_trainable=True) if a.init else get_peft_model(model, lora)
        model.train()
        params = [p for p in model.parameters() if p.requires_grad]
        log(
            f"LoRA: {sum(p.numel() for p in params) / 1e6:.1f}M trained values, {params[0].dtype}; "
            f"GPU {torch.cuda.memory_allocated() / GIB:.1f} GiB"
        )
        opt = torch.optim.AdamW(params, lr=a.lr, weight_decay=0.01, fused=True)

        def held_out_loss():
            model.eval()
            total = count = 0
            with torch.no_grad():
                for p, t in held:
                    total += base.micro(torch, model, p, t, 0) * len(t)
                    count += len(t)
            model.train()
            return total / max(1, count)

        data, tokens, why = order(rows, a.seed), 0, "steps done"
        log(f"held-out loss before: {held_out_loss():.4f}")
        t0 = time.time()
        for step in range(steps):
            avg = (time.time() - t0) / step if step else 0
            if time.time() + avg > end:
                why = "deadline"
                break
            if (pathlib.Path(a.out) / "STOP").exists():
                why = "STOP file"
                break
            if a.save_every and step and step % a.save_every == 0:
                base.save(model, pathlib.Path(a.out), f"ckpt-{step}")
            # learning rate: 5 warm-up steps, then cosine to zero where training will really end
            left = max(1, min(steps, step + (end - time.time()) / avg if avg else steps) - 5)
            if step < 5:
                lr = a.lr * (step + 1) / 5
            else:
                lr = a.lr * 0.5 * (1 + math.cos(math.pi * min(1, (step - 5) / left)))
            for g in opt.param_groups:
                g["lr"] = lr
            loss = 0.0
            for _ in range(a.accum):
                guard.cool()
                p, t = next(data)
                fit_layers(layers, hidden, len(p) + len(t), a.keep)
                v = base.micro(torch, model, p, t, 1 / a.accum)
                loss += v / a.accum
                tokens += len(p) + len(t)
                if not math.isfinite(v):
                    base.die(13, "loss is not finite")
            torch.nn.utils.clip_grad_norm_(params, 1.0)
            opt.step()
            opt.zero_grad(set_to_none=True)
            if step < 3 or (step + 1) % 10 == 0:
                log(
                    f"step {step + 1}/{steps} loss {loss:.4f} lr {lr:.1e} tok/s {tokens / (time.time() - t0):.0f} "
                    f"peak {torch.cuda.max_memory_allocated() / GIB:.1f} GiB "
                    f"(reserved {torch.cuda.max_memory_reserved() / GIB:.1f}) "
                    f"avail {base.available_gib():.0f} temp {guard.temp}C"
                )
            if torch.cuda.memory_reserved() > (a.cap - 4) * GIB:
                torch.cuda.empty_cache()
        else:
            step = steps
        took = time.time() - t0
        log(
            f"stopped: {why}. {step} steps, {took:.0f}s, {tokens / took:.0f} tok/s, "
            f"peak {torch.cuda.max_memory_allocated() / GIB:.1f} GiB allocated, "
            f"lowest MemAvailable {guard.min_avail:.1f} GiB, paused {guard.paused:.0f}s"
        )
        base.save(model, pathlib.Path(a.out), "final")
        log(f"saved {a.out}/final; held-out loss after: {held_out_loss():.4f}")
    except torch.OutOfMemoryError as e:
        base.die(12, f"GPU out of memory under the cap: {str(e)[:200]}")


if __name__ == "__main__":
    main()
