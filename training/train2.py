#!/usr/bin/env python3
"""QLoRA training of the 4-bit Muse Glimmer 1.5 30B on one DGX Spark. This is the round 2 trainer.

Each row becomes the prompt from evaluate.py and a target: the worked steps as reasoning, then the JSON answer.
The loss covers the target only.
Speed: selective checkpointing. The expensive matmul and attention outputs are kept, as far as memory allows,
instead of computed twice. A fused layer does the small steps in fewer passes over memory.
Safety: preflight, 48 GiB hard GPU cap (self-tested), memory and temperature watchdog, pause when hot,
no retry after out-of-memory, deadline, STOP file (next to this script or in the output folder).
Exit codes: 2 refused to start, 8 too hot, 9 low system memory, 12 GPU out of memory, 13 loss not finite.
"""

import argparse
import datetime
import functools
import json
import math
import os
import pathlib
import random
import shutil
import signal
import subprocess
import sys
import threading
import time

from evaluate import messages

HERE = pathlib.Path(__file__).resolve().parent
CAP_GIB, START_GIB, FLOOR_GIB = 48, 100, 55  # GPU cap; free memory needed to start; free memory that ends the run
HOT, COOL, KILL = 80, 70, 86  # degrees C: pause, go on, end the run
THINK, PREFIX, END = " to=self<|message|>", " to=user<|message|>", "<|eot|>"
MODULES = {
    "all": (r"self_attn\.(q|k|v|o)_proj|mlp\.(gate|up|down)_proj", 7),
    "attn": (r"self_attn\.(q|k|v|o)_proj", 4),
    "mlp": (r"mlp\.(gate|up|down)_proj", 3),
}
N_LAYERS = 52  # self_attn.gate_proj (an extra attention gate) is left out on purpose
GIB = 2**30


# ---------- safety ----------
def available_gib():
    with open("/proc/meminfo") as f:
        for line in f:
            if line.startswith("MemAvailable"):
                return int(line.split()[1]) / 2**20
    raise RuntimeError("MemAvailable not found")


def smi(query):
    r = subprocess.run(
        ["nvidia-smi", query, "--format=csv,noheader,nounits"], capture_output=True, text=True, timeout=10
    )
    if r.returncode:
        raise RuntimeError("nvidia-smi failed: " + (r.stderr or r.stdout)[:200])
    return r.stdout.strip()


def die(code, msg):
    try:
        os.write(2, f"\n!!! {msg} (exit {code})\n".encode())
    finally:
        os._exit(code)


def preflight():
    """Call before CUDA is touched."""
    a = available_gib()
    if a < START_GIB:
        die(2, f"refusing to start: MemAvailable {a:.1f} GiB is below {START_GIB}")
    try:
        apps = [s for s in smi("--query-compute-apps=pid,process_name,used_memory").splitlines() if s.strip()]
        temp = int(smi("--query-gpu=temperature.gpu"))
    except Exception as e:
        die(2, f"refusing to start: cannot check the GPU: {e!r}")
    if apps:
        die(2, f"refusing to start: other GPU compute process: {apps}")
    print(f"preflight ok: MemAvailable {a:.1f} GiB, GPU {temp} C, no other compute process", flush=True)
    for k in ("PYTORCH_CUDA_ALLOC_CONF", "PYTORCH_ALLOC_CONF"):
        os.environ.pop(k, None)  # cudaMallocAsync would ignore the cap
    os.environ.update(
        HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1", TOKENIZERS_PARALLELISM="false"
    )
    return temp


class Guard:
    def __init__(self, temp):
        self.temp, self.seen, self.min_avail, self.paused = temp, time.time(), available_gib(), 0.0
        threading.Thread(target=self._mem, daemon=True).start()
        threading.Thread(target=self._heat, daemon=True).start()

    def _mem(self):
        while True:
            try:
                a = available_gib()
            except Exception as e:
                die(9, f"watchdog cannot read memory: {e!r}")
            self.min_avail = min(self.min_avail, a)
            if a < FLOOR_GIB:
                die(9, f"watchdog: MemAvailable {a:.1f} GiB is below {FLOOR_GIB}")
            time.sleep(0.25)

    def _heat(self):
        while True:
            try:
                self.temp, self.seen = int(smi("--query-gpu=temperature.gpu")), time.time()
            except Exception as e:
                if time.time() - self.seen > 60:
                    die(8, f"watchdog: no GPU temperature for 60 s: {e!r}")
            if self.temp >= KILL:
                die(8, f"watchdog: GPU at {self.temp} C")
            time.sleep(2)

    def cool(self, stop=lambda: False):
        """Pause while hot. Returns seconds waited."""
        if self.temp < HOT:
            return 0.0
        t = time.time()
        while self.temp > COOL and not stop():
            time.sleep(0.5)
        self.paused += time.time() - t
        return time.time() - t


def cap_gpu(torch):
    total = torch.cuda.get_device_properties(0).total_memory
    # prove that the cap is enforced, with a harmless size
    torch.cuda.set_per_process_memory_fraction(1 * GIB / total, 0)
    try:
        torch.empty(2 * GIB, dtype=torch.uint8, device="cuda:0")
    except torch.OutOfMemoryError:
        pass
    else:
        die(2, "refusing to continue: the PyTorch memory cap is not enforced")
    torch.cuda.set_per_process_memory_fraction(CAP_GIB * GIB / total, 0)
    print(
        f"GPU memory cap: {CAP_GIB} GiB of {total / GIB:.1f} GiB (fraction {CAP_GIB * GIB / total:.4f}), enforcement tested",
        flush=True,
    )


# ---------- text ----------
def load_tokenizer(path):
    from transformers import AutoTokenizer

    tok = AutoTokenizer.from_pretrained(str(path))
    for t in ("<|message|>", "<|eom|>", "<|start|>", END):
        if len(tok(t, add_special_tokens=False).input_ids) != 1:
            raise SystemExit(f"{t} is not a single special token")
    return tok


def render(tok, msgs, gen):
    return tok.apply_chat_template(
        msgs, tokenize=False, add_generation_prompt=gen, reasoning_effort="low", current_date=""
    )


def ids(tok, text):
    return tok(text, add_special_tokens=False).input_ids  # the template already writes the bos token


def answer(row):
    """The JSON answer that the app expects."""
    links = [
        {"n": i + 1, "keys": [] if s["relation"] == "not_covered" else list(s["keys"] or []), "relation": s["relation"]}
        for i, s in enumerate(row["statements"])
    ]
    return json.dumps({"links": links}, separators=(",", ":"), ensure_ascii=False)


def work(row):
    """Code-written worked steps, one numbered line per statement. Every statement must have one: no answer without a thought."""
    S = row["statements"]
    if not S or not all(isinstance(s.get("work"), str) and s["work"].strip() for s in S):
        raise SystemExit(f"row {row.get('id')}: a statement has no work")
    return "\n".join(f"{i + 1}. {s['work']}" for i, s in enumerate(S))


def parts(row):
    """(messages, work, answer, target text)"""
    w, a = work(row), answer(row)
    return messages(row), w, a, THINK + w + "<|eom|><|start|>assistant" + PREFIX + a + END


def full_text(tok, msgs, w, a):
    return render(tok, msgs + [{"role": "assistant", "content": a, "reasoning_content": w}], False)


def encode(tok, row):
    """Token ids of prompt and target. The text must equal what the chat template writes for a finished answer, for every row."""
    msgs, w, a, tgt = parts(row)
    prompt = render(tok, msgs, True)
    if any("<|" in s for s in (msgs[1]["content"], w, a)):
        raise SystemExit(f"row {row.get('id')}: contains special-token text")
    if prompt + tgt != full_text(tok, msgs, w, a):
        raise SystemExit(f"row {row.get('id')}: prompt + target does not match the chat template")
    return ids(tok, prompt), ids(tok, tgt)


def check_template(tok, row):
    """Same check on tokens: no token may cross the prompt/target border."""
    msgs, w, a, _ = parts(row)
    p, t = encode(tok, row)
    if p + t != ids(tok, full_text(tok, msgs, w, a)):
        raise SystemExit("prompt + target tokens do not match the chat template")
    print(
        "template check ok. Prompt tail:",
        repr(tok.decode(p[-25:])),
        "\n  target:",
        repr(tok.decode(t)[:400]),
        "...",
        repr(tok.decode(t[-60:])),
        flush=True,
    )


def load_rows(tok, path, max_tokens):
    raw = [json.loads(line) for line in open(path) if line.strip()]
    if not raw:
        raise SystemExit(f"{path} is empty")
    check_template(tok, raw[0])
    rows = [encode(tok, r) for r in raw]
    return [r for r in rows if size(r) <= max_tokens], len(rows)  # too long: left out whole, never cut


def size(r):
    return len(r[0]) + len(r[1])


# ---------- model ----------
def load_model(torch, path):
    import transformers.modeling_utils as mu
    from transformers import MuseGlimmerForConditionalGeneration

    if hasattr(mu, "caching_allocator_warmup"):
        mu.caching_allocator_warmup = lambda *a, **k: None  # no single 20+ GiB burst
    t = time.time()
    m = MuseGlimmerForConditionalGeneration.from_pretrained(
        str(path),
        device_map={"": 0},
        dtype=torch.bfloat16,
        low_cpu_mem_usage=True,
        attn_implementation="sdpa",
        use_kernels=False,
    )
    for p in m.parameters():
        p.requires_grad_(False)
    q = m.model.language_model.layers[0].mlp.up_proj
    print(
        f"model loaded in {time.time() - t:.0f}s: {type(q).__name__}, compute {getattr(q, 'compute_dtype', '?')}, GPU {torch.cuda.memory_allocated() / GIB:.1f} GiB, MemAvailable {available_gib():.1f} GiB",
        flush=True,
    )
    if "4bit" not in type(q).__name__:
        raise SystemExit("language layers are not 4-bit")
    return m


def add_lora(torch, m, rank, dropout=0.0, modules="all", init=None):
    from peft import LoraConfig, PeftConfig, PeftModel, get_peft_model

    m.config.use_cache = False
    m.config.text_config.use_cache = False
    m.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant": False})
    if init:
        cfg = PeftConfig.from_pretrained(str(init))
        cfg.lora_dropout = dropout
        cfg.inference_mode = False
        m = PeftModel.from_pretrained(m, str(init), is_trainable=True, config=cfg)
        print(f"continuing from {init}: rank {cfg.r}, alpha {cfg.lora_alpha} (new optimizer state)", flush=True)
        want = None
    else:
        pat, k = MODULES[modules]
        want = N_LAYERS * k
        m = get_peft_model(
            m,
            LoraConfig(
                r=rank,
                lora_alpha=rank,
                lora_dropout=dropout,
                bias="none",
                target_modules=rf".*language_model\.layers\.\d+\.({pat})",
                task_type="CAUSAL_LM",
            ),
        )
    m.train()
    hit = [n for n, x in m.named_modules() if hasattr(x, "lora_A")]
    params = [(n, p) for n, p in m.named_parameters() if p.requires_grad]
    layers = m.get_base_model().model.language_model.layers
    if (
        len(hit) not in ([want] if want else [N_LAYERS * k for _, k in MODULES.values()])
        or any("vision" in n for n in hit)
        or any("lora_" not in n for n, _ in params)
        or len(params) != 2 * len(hit)
    ):
        raise SystemExit(f"wrong LoRA targets: {len(hit)} modules, {len(params)} trainable tensors")
    if init and not any(p.abs().sum().item() > 0 for n, p in params if "lora_B" in n):
        raise SystemExit("the adapter to continue from is empty (all lora_B zero)")
    if any(p.dtype != torch.float32 for _, p in params):
        raise SystemExit("LoRA weights are not float32")
    if len(layers) != N_LAYERS or not all(x.gradient_checkpointing and x.training for x in layers):
        raise SystemExit("gradient checkpointing is not active on every layer")
    print(
        f"LoRA: {len(hit)} modules, {sum(p.numel() for _, p in params) / 1e6:.1f}M parameters, {params[0][1].dtype}; checkpointing on {len(layers)} layers",
        flush=True,
    )
    return m, [p for _, p in params]


class Saver:
    """Selective checkpointing. Level 0: recompute the whole layer in the backward pass.
    Level 1: keep the outputs of mlp.down_proj and attention (27 KB per token). Level 2: keep every large matmul output (147 KB per token)."""

    KB1, KB2 = 27, 147

    def __init__(self, torch, model):
        import bitsandbytes  # noqa: F401  registers torch.ops.bitsandbytes, used below
        from torch.utils.checkpoint import CheckpointPolicy as P
        from torch.utils.checkpoint import checkpoint, create_selective_checkpoint_contexts

        self.torch, self.layers = torch, model.get_base_model().model.language_model.layers
        aten = torch.ops.aten
        # gemm_4bit does dequantize and matmul in one op; keeping its output skips both
        mm = {
            torch.ops.bitsandbytes.gemm_4bit.default,
            aten.mm.default,
            aten.matmul.default,
            aten.linear.default,
            aten.bmm.default,
        }
        sdpa = {
            getattr(aten, n).default
            for n in (
                "_scaled_dot_product_flash_attention",
                "_scaled_dot_product_efficient_attention",
                "_scaled_dot_product_attention_math",
                "_scaled_dot_product_cudnn_attention",
            )
            if hasattr(aten, n)
        }
        self.seen = {}

        def policy(level, ctx, op, *args, **kw):
            keep = False
            if op in sdpa:
                keep = True
            elif op in mm:
                n_in = args[0].shape[-1]  # 6656, or 19968 for down_proj, or the LoRA rank for lora_B (cheap: recompute)
                keep = n_in > 10000 or (level == 2 and n_in > 1024)
            if keep:
                self.seen[str(op)] = self.seen.get(str(op), 0) + 1
            return P.MUST_SAVE if keep else P.PREFER_RECOMPUTE

        def fn(level):
            return functools.partial(
                checkpoint,
                use_reentrant=False,
                context_fn=lambda: create_selective_checkpoint_contexts(functools.partial(policy, level)),
            )

        self.fns = [functools.partial(checkpoint, use_reentrant=False), fn(1), fn(2)]

    def set(self, n1, n2):
        """n2 layers at level 2, the next n1 at level 1, the rest at level 0."""
        for i, layer in enumerate(self.layers):
            layer._gradient_checkpointing_func = self.fns[2 if i < n2 else 1 if i < n2 + n1 else 0]
        self.plan = (n1, n2)

    def fit(self, tokens, budget_gib):
        """Fill the budget (GiB for kept outputs): first level 1 everywhere, then level 2 on as many layers as fit."""
        per1, per2 = tokens * self.KB1 * 1024 / GIB, tokens * self.KB2 * 1024 / GIB
        n1 = min(N_LAYERS, max(0, int(budget_gib / per1)))
        n2 = min(N_LAYERS, max(0, int((budget_gib - N_LAYERS * per1) / (per2 - per1)))) if n1 == N_LAYERS else 0
        self.set(n1 - n2, n2)


def micro(torch, model, p, t, scale):
    x = torch.tensor([p + t], device="cuda:0")
    y = torch.tensor(t, device="cuda:0")
    with torch.autocast("cuda", dtype=torch.bfloat16):
        logits = model(input_ids=x, use_cache=False, logits_to_keep=len(t) + 1).logits
    if logits.shape[1] != len(t) + 1:
        raise SystemExit("logits_to_keep was ignored")
    loss = torch.nn.functional.cross_entropy(logits[0, :-1].float(), y)
    del logits
    if scale:
        (loss * scale).backward()
    return loss.item()


# ---------- fused layer ----------
# On this machine more than half of the time goes into small elementwise steps (float32 norms, SwiGLU, LoRA clone/scale/add) that read and
# write all activations again and again. This layer does them with a hand-written backward and fewer passes. The forward keeps the original
# operations and rounding to bf16, so activations and loss stay the same as in the unfused model.
def install_fast(torch, model):
    F, Fn, bf = torch.nn.functional, torch.autograd.Function, torch.bfloat16

    def comp(f, outs=1, n=128):
        """Run f on blocks of 128 tokens: the float32 temporaries stay in the GPU cache. Bit for bit the same result, up to twice as fast."""

        def g(*a):
            T, big = a[0].shape[1], [torch.is_tensor(t) and t.dim() == 3 for t in a]
            o = [torch.empty_like(a[0]) for _ in range(outs)]
            for i in range(0, T, n):
                r = f(*(t[:, i : i + n] if b else t for t, b in zip(a, big)))
                for x, y in zip(o, r if outs > 1 else (r,)):
                    x[:, i : i + n].copy_(y)
            return tuple(o) if outs > 1 else o[0]

        return g

    @comp
    def norm(x, w, eps):  # forward: exactly the model's own operations and rounding
        f = x.float()
        return f.mul_(torch.rsqrt(f.pow(2).mean(-1, keepdim=True) + eps)).mul_(1.0 + w.float()).to(x.dtype)

    @comp
    def norm_b(g, x, w, eps):
        f = x.float()
        s = torch.rsqrt(f.pow(2).mean(-1, keepdim=True) + eps)
        h = g.float() * (1.0 + w.float())
        m = (f * h).mean(-1, keepdim=True) * (s * s * s)
        return h.mul_(s).sub_(f.mul_(m)).to(x.dtype)

    @functools.partial(comp, outs=2)
    def glu_b(g, a, b):
        return torch.ops.aten.silu_backward(g * b, a), F.silu(a).mul_(g)

    def gate_b(g, a, b):
        s = torch.sigmoid(b)
        return g * s, torch.ops.aten.sigmoid_backward(g * a, s)

    def qk_b(g, x, k, eps, c, s):  # x: (1, tokens, heads, 128); c, s: rotary cos and sin, or None
        g = g.float()
        if c is not None:
            a, b = g[..., :64], g[..., 64:]
            c, s = c[..., :64].float(), s[..., :64].float()
            g = torch.cat((a * c + b * s, b * c - a * s), -1)
        f = x.float()
        n = torch.rsqrt(f.pow(2).mean(-1, keepdim=True) + eps)
        h = g * k
        m = (f * h).mean(-1, keepdim=True) * (n * n * n)
        return h.mul_(n).sub_(f.mul_(m)).to(x.dtype)

    class Norm(Fn):
        @staticmethod
        def forward(ctx, x, w, eps):
            ctx.save_for_backward(x, w)
            ctx.eps = eps
            return norm(x, w, eps)

        @staticmethod
        def backward(ctx, g):
            x, w = ctx.saved_tensors
            return norm_b(g, x, w, ctx.eps), None, None

    class NormAdd(Fn):
        @staticmethod
        def forward(ctx, res, x, w, eps):
            ctx.save_for_backward(x, w)
            ctx.eps = eps
            return norm(x, w, eps).add_(res)

        @staticmethod
        def backward(ctx, g):
            x, w = ctx.saved_tensors
            return g, norm_b(g, x, w, ctx.eps), None, None

    class Glu(Fn):
        @staticmethod
        def forward(ctx, a, b):
            ctx.save_for_backward(a, b)
            return F.silu(a).mul_(b)

        @staticmethod
        def backward(ctx, g):
            return glu_b(g, *ctx.saved_tensors)

    class Gate(Fn):
        @staticmethod
        def forward(ctx, a, b):
            ctx.save_for_backward(a, b)
            return torch.sigmoid(b).mul_(a)

        @staticmethod
        def backward(ctx, g):
            return gate_b(g, *ctx.saved_tensors)

    class QK(Fn):
        @staticmethod
        def forward(ctx, x, k, eps, c, s):
            ctx.save_for_backward(x, c, s)
            ctx.a = (k, eps)

            n = x.float()
            n = n.mul_(torch.pow(n.pow(2).mean(-1, keepdim=True) + eps, -0.5)).to(x.dtype)
            if k != 1:
                n.mul_(k)
            if c is None:
                return n
            a, b = n[..., :64], n[..., 64:]
            r = torch.cat((-b, a), -1).mul_(s)
            return n.mul_(c).add_(r)

        @staticmethod
        def backward(ctx, g):
            x, c, s = ctx.saved_tensors
            return qk_b(g, x, *ctx.a, c, s), None, None, None, None

    import bitsandbytes.functional as BF

    gemm = torch.ops.bitsandbytes.gemm_4bit.default

    def base(x, w):
        q = w.quant_state
        return gemm(
            x,
            w.view(-1, 1),
            q.shape,
            q.state2.absmax,
            q.blocksize,
            q.quant_type,
            bias=None,
            absmax_8bit=q.absmax,
            absmax_code=q.state2.code,
            absmax_offset=q.offset,
        )

    class Lora(Fn):
        """x W + scale (x A) B, x: (tokens, features)."""

        @staticmethod
        def forward(ctx, x, w, A, B, scale):
            h = torch.mm(x, A.to(bf).t())
            if scale != 1:
                h = h * scale
            ctx.save_for_backward(x, h, A, B)
            ctx.w, ctx.scale = w, scale
            return torch.mm(h, B.to(bf).t()).add_(base(x, w))

        @staticmethod
        def backward(ctx, g):
            x, h, A, B = ctx.saved_tensors
            gA = gB = gx = None
            gh = torch.mm(g, B.to(bf))
            if ctx.scale != 1:
                gh = gh * ctx.scale
            if ctx.needs_input_grad[2]:
                gA = torch.mm(gh.t(), x).to(A.dtype)
            if ctx.needs_input_grad[3]:
                gB = torch.mm(g.t(), h).to(B.dtype)
            if ctx.needs_input_grad[0]:
                gx = torch.mm(g, BF.dequantize_4bit(ctx.w.view(-1, 1), ctx.w.quant_state).to(bf))
                gx.addmm_(gh, A.to(bf))
            return gx, None, gA, gB, None

    def lin(m, x):
        if not hasattr(m, "lora_A"):
            return m(x)
        A, B, d = m.lora_A["default"].weight, m.lora_B["default"].weight, m.lora_dropout["default"]
        f = x.reshape(-1, x.shape[-1])
        if m.training and getattr(d, "p", 0) > 0:
            h = torch.mm(d(f), A.to(bf).t()) * m.scaling["default"]
            y = torch.addmm(m.base_layer(f), h, B.to(bf).t())
        else:
            y = Lora.apply(f, m.base_layer.weight, A, B, float(m.scaling["default"]))
        return y.view(*x.shape[:-1], -1)

    def inner(self, hidden_states, position_embeddings=None, attention_mask=None, position_ids=None, cache=None, **kw):
        if cache is not None:
            raise RuntimeError("the fused layer is for training only")
        a, p, res = self.self_attn, self.mlp, hidden_states
        with torch.autocast("cuda", enabled=False):  # every dtype is explicit here
            x = Norm.apply(res, self.input_layernorm.weight, self.input_layernorm.eps)
            shape = (*x.shape[:-1], -1, a.head_dim)
            c = s = None
            if position_embeddings is not None:
                c, s = (t.unsqueeze(2) for t in position_embeddings)
            eps = a.qk_norm.variance_epsilon
            q = QK.apply(lin(a.q_proj, x).view(shape), a.qk_scale_factor, eps, c, s).transpose(1, 2)
            k = QK.apply(lin(a.k_proj, x).view(shape), 1.0, eps, c, s).transpose(1, 2)
            v = lin(a.v_proj, x).view(shape).transpose(1, 2)
            n = a.num_key_value_groups

            def rep(t):
                return t[:, :, None].expand(-1, -1, n, -1, -1).reshape(t.shape[0], -1, *t.shape[2:])

            o = F.scaled_dot_product_attention(
                q, rep(k), rep(v), attn_mask=attention_mask, is_causal=attention_mask is None, scale=a.scaling
            )
            o = Gate.apply(o.transpose(1, 2).reshape(*x.shape[:-1], -1), a.gate_proj(x))
            res = NormAdd.apply(
                res, lin(a.o_proj, o), self.post_attention_layernorm.weight, self.post_attention_layernorm.eps
            )
            del x, q, k, v, o
            x = Norm.apply(res, self.pre_feedforward_layernorm.weight, self.pre_feedforward_layernorm.eps)
            x = lin(p.down_proj, Glu.apply(lin(p.gate_proj, x), lin(p.up_proj, x)))
            return NormAdd.apply(res, x, self.post_feedforward_layernorm.weight, self.post_feedforward_layernorm.eps)

    def forward(self, hidden_states, **kw):
        # an instance forward bypasses transformers' own checkpointing hook, so do it here
        if self.training and torch.is_grad_enabled():
            return self._gradient_checkpointing_func(functools.partial(inner, self), hidden_states, **kw)
        return inner(self, hidden_states, **kw)

    import types

    layers = model.get_base_model().model.language_model.layers
    q = layers[0].mlp.up_proj
    q = getattr(q, "base_layer", q).weight.quant_state
    if not q.nested or q.state2.blocksize != 256 or q.dtype != bf:
        raise SystemExit("unexpected 4-bit layout; use --plain")
    for layer in layers:
        layer.forward = types.MethodType(forward, layer)
    return dict(Norm=Norm, NormAdd=NormAdd, Glu=Glu, Gate=Gate, QK=QK, Lora=Lora)


# ---------- training ----------
def save(m, out, name, keep=2):
    out.mkdir(parents=True, exist_ok=True)
    tmp, dst = out / (name + ".tmp"), out / name
    if tmp.exists():
        shutil.rmtree(tmp)
    m.save_pretrained(str(tmp), save_embedding_layers=False)
    if dst.exists():
        dst.rename(out / f"{name}-old-{time.strftime('%Y%m%d-%H%M%S')}")  # never overwrite an older adapter
    tmp.rename(dst)
    if name.startswith("ckpt-"):
        old = sorted((p for p in out.glob("ckpt-*") if p.name[5:].isdigit()), key=lambda p: p.stat().st_mtime)[:-keep]
        for p in old:
            shutil.rmtree(p)


def budget(torch, target):
    """GiB that kept outputs may use now. target: planned peak of allocated memory.
    It shrinks when others need the machine's memory."""
    # what this process may reserve in total
    free = available_gib() + torch.cuda.memory_reserved() / GIB - (FLOOR_GIB + 4)
    # 5: work space of one layer, logits, gradients
    return max(0.0, min(target, free - 4) - torch.cuda.memory_allocated() / GIB - 5)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--model", required=True, help="folder with the 4-bit base model")
    ap.add_argument("--data", required=True, help="training rows from mix2.py")
    ap.add_argument("--out", default="adapter", help="folder for the adapters and the log")
    ap.add_argument("--deadline", help="HH:MM local")
    ap.add_argument("--max-steps", type=int, default=0)
    ap.add_argument("--rank", type=int, default=16)
    ap.add_argument("--lr", type=float, default=1e-4)
    ap.add_argument("--accum", type=int, default=4)
    ap.add_argument("--max-tokens", type=int, default=6500)
    ap.add_argument("--lora-dropout", type=float, default=0.0)
    ap.add_argument("--init-adapter", help="continue from this saved adapter (its rank and modules are used)")
    ap.add_argument("--modules", choices=MODULES, default="all")
    ap.add_argument("--save-every", type=float, default=10, help="minutes")
    ap.add_argument("--eval-data")
    ap.add_argument("--eval-every", type=int, default=20, help="steps")
    ap.add_argument("--eval-rows", type=int, default=8)
    ap.add_argument(
        "--target-gib", type=float, default=38, help="planned peak GPU memory; the measured peak is 2-3 GiB higher"
    )
    ap.add_argument("--plain", action="store_true", help="unfused layers: the model's own code, slower")
    ap.add_argument("--check", action="store_true", help="only check the text, no GPU")
    a = ap.parse_args()
    if a.target_gib > 41:
        ap.error("--target-gib above 41 leaves too little room under the cap")
    if a.check:
        tok = load_tokenizer(a.model)
        rows, n = load_rows(tok, a.data, a.max_tokens)
        L = sorted(map(size, rows))
        print(
            f"ok: {n} rows, {len(L)} within {a.max_tokens} tokens; longest {L[-1]}, mean {sum(L) / len(L):.0f}, total {sum(L)}"
        )
        return
    if not (a.deadline or a.max_steps):
        ap.error("give --deadline or --max-steps")
    out, stopfiles = pathlib.Path(a.out), [HERE / "STOP", pathlib.Path(a.out) / "STOP"]
    for f in stopfiles:
        if f.exists():
            die(2, f"refusing to start: remove {f} first")
    if a.init_adapter and not (pathlib.Path(a.init_adapter) / "adapter_config.json").exists():
        die(2, f"no adapter in {a.init_adapter}")
    end = float("inf")
    if a.deadline:
        now = datetime.datetime.now()
        h, mi = map(int, a.deadline.split(":"))
        d = now.replace(hour=h, minute=mi, second=0, microsecond=0)
        if d <= now:
            d += datetime.timedelta(days=1)
        end = d.timestamp() - 60  # leave a minute for saving
        print(f"deadline {d:%a %H:%M}, training stops by {datetime.datetime.fromtimestamp(end):%H:%M:%S}", flush=True)
    stop = {"why": None}
    for s in (signal.SIGTERM, signal.SIGINT):
        signal.signal(s, lambda n, f: stop.update(why=f"signal {n}"))

    def stopping():
        if not stop["why"] and any(f.exists() for f in stopfiles):
            stop["why"] = "STOP file"
        if not stop["why"] and time.time() >= end:
            stop["why"] = "deadline"
        return stop["why"]

    guard = Guard(preflight())
    out.mkdir(parents=True, exist_ok=True)
    logf = open(out / "train.log", "a", buffering=1)

    def log(s):
        s = time.strftime("%H:%M:%S ") + s
        print(s, flush=True)
        logf.write(s + "\n")

    tok = load_tokenizer(a.model)
    rows, n = load_rows(tok, a.data, a.max_tokens)
    if not rows:
        raise SystemExit("no usable rows")
    rows.sort(key=size, reverse=True)
    log(
        f"rows {len(rows)} used, {n - len(rows)} over {a.max_tokens} tokens left out; tokens longest {size(rows[0])}, mean {sum(map(size, rows)) / len(rows):.0f}, mean target {sum(len(r[1]) for r in rows) / len(rows):.0f}"
    )
    held = []
    if a.eval_data:
        held, n = load_rows(tok, a.eval_data, a.max_tokens)
        random.Random(3407).shuffle(held)
        held = held[: a.eval_rows]
        if any(e in rows for e in held):
            raise SystemExit("eval rows are also training rows")
        log(f"eval rows {len(held)} of {n}")

    import torch

    try:
        cap_gpu(torch)
        torch.manual_seed(3407)
        model, params = add_lora(torch, load_model(torch, a.model), a.rank, a.lora_dropout, a.modules, a.init_adapter)
        saver = Saver(torch, model)
        if not a.plain:
            install_fast(torch, model)
        opt = torch.optim.AdamW(params, lr=a.lr, weight_decay=0.01, foreach=False)

        def fit(tokens):
            if torch.cuda.memory_reserved() - torch.cuda.memory_allocated() > 3 * GIB and tokens > fit.last:
                torch.cuda.empty_cache()  # a longer row: start from unfragmented memory
            fit.last = tokens
            saver.fit(tokens, budget(torch, a.target_gib))

        fit.last = 0

        def evaluate():
            model.eval()
            tot = cnt = 0
            try:
                with torch.no_grad():
                    for p, t in held:
                        guard.cool(stopping)
                        if stopping():
                            return None
                        tot += micro(torch, model, p, t, 0) * len(t)
                        cnt += len(t)
            finally:
                model.train()
            return tot / cnt

        def order():
            rng, first = random.Random(3407), True
            while True:
                idx = list(range(len(rows)))
                rng.shuffle(idx)
                if first:
                    idx.remove(0)
                    idx.insert(0, 0)
                    first = False  # longest row first: a memory problem shows at once
                for i in idx:
                    yield rows[i]

        data, limit = order(), a.max_steps or 10**9
        eval_s = 0.0
        if held:
            te = time.time()
            v = evaluate()
            eval_s = time.time() - te
            if v is not None:
                log(f"eval step 0 loss {v:.4f} ({eval_s:.0f}s)")
        warm, step, prog, done_tok, t0, last_save = 5, 0, 0.0, 0, time.time(), time.time()
        busy_all, plan = 0.0, None
        while step < limit and not stopping():
            ts = time.time()
            avg = (ts - t0) / step if step else 0
            if step and ts + avg > end:
                stop["why"] = "deadline (no time for another step)"
                break
            # learning rate: 5 warm-up steps, then cosine to zero at the planned end, re-estimated from real step time
            if step < warm:
                lr = a.lr * (step + 1) / warm
            else:
                plan = int(min(limit, step + (end - ts) / avg)) if end < float("inf") else limit
                prog = min(1.0, max(prog, (step - warm) / max(1, plan - warm)))
                lr = a.lr * 0.5 * (1 + math.cos(math.pi * prog))
            for g in opt.param_groups:
                g["lr"] = lr
            loss_sum, ntok, busy = 0.0, 0, 0.0
            for _ in range(a.accum):
                guard.cool(stopping)
                if stopping():
                    break
                tm = time.time()
                p, t = next(data)
                fit(len(p) + len(t))
                v = micro(torch, model, p, t, 1 / a.accum)
                if not math.isfinite(v):
                    die(13, f"loss is {v} at step {step + 1}; nothing saved")
                loss_sum += v / a.accum
                ntok += len(p) + len(t)
                busy += time.time() - tm
            else:
                gn = torch.nn.utils.clip_grad_norm_(params, 1.0, foreach=False).item()
                if not math.isfinite(gn):
                    die(13, f"gradient norm is {gn} at step {step + 1}; nothing saved")
                opt.step()
                opt.zero_grad(set_to_none=True)
                step += 1
                done_tok += ntok
                busy_all += busy
                log(
                    f"step {step}{'/' + str(plan) if plan and plan < 10**9 else ''} loss {loss_sum:.4f} lr {lr:.2e} gnorm {gn:.2f} tok/s {ntok / busy:.0f} peak {torch.cuda.max_memory_allocated() / GIB:.1f} GiB (reserved {torch.cuda.max_memory_reserved() / GIB:.1f}) avail {available_gib():.1f} GiB (min {guard.min_avail:.1f}) temp {guard.temp}C paused {guard.paused:.0f}s epoch {step * a.accum / len(rows):.2f}"
                )
                if torch.cuda.memory_reserved() > (CAP_GIB - 3) * GIB:
                    torch.cuda.empty_cache()  # release fragments well before the cap
                if time.time() - last_save > a.save_every * 60:
                    save(model, out, f"ckpt-{step}")
                    last_save = time.time()
                    log(f"saved ckpt-{step}")
                if held and step % a.eval_every == 0 and time.time() + 1.5 * eval_s < end:
                    te = time.time()
                    v = evaluate()
                    eval_s = time.time() - te
                    if v is not None:
                        log(f"eval step {step} loss {v:.4f} ({eval_s:.0f}s)")
        why = stop["why"] or "steps done"
        log(
            f"stopped: {why}. {step} steps, {time.time() - t0:.0f}s, {done_tok / max(busy_all, 1e-9):.0f} tok/s, peak {torch.cuda.max_memory_allocated() / GIB:.1f} GiB allocated / {torch.cuda.max_memory_reserved() / GIB:.1f} reserved, lowest MemAvailable {guard.min_avail:.1f} GiB"
        )
        if step:
            save(model, out, "final")
            log(f"saved {out / 'final'}")
        else:
            log("no step finished: nothing saved")
            sys.exit(1)
        if held and time.time() + 1.5 * eval_s < end and step % a.eval_every:
            v = evaluate()
            if v is not None:
                log(f"eval step {step} (final) loss {v:.4f}")
    except torch.OutOfMemoryError as e:
        die(12, f"GPU out of memory under the {CAP_GIB} GiB cap; not retrying, nothing saved now. {str(e)[:300]}")


if __name__ == "__main__":
    main()
