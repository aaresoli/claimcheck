#!/usr/bin/env python3
"""Standalone validator for Holdout U (data/corpus/holdout-u/).

Reads raw JSON files and parses IDs/status/windows/scopes directly from data/*.ts
as plain text. Imports NO project or checker code.
"""

from collections import Counter
from datetime import date
import hashlib
import json
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
CORPUS = os.path.join(ROOT, "data", "corpus", "holdout-u")
EMAILS_DIR = os.path.join(CORPUS, "emails")
TRUTH_DIR = os.path.join(CORPUS, "truth")

VALID_BRANDS = {"w-hotels", "courtyard"}
VALID_PROPS = {
    "w-riverton": ("w-hotels", "US"),
    "courtyard-riverton-downtown": ("courtyard", "US"),
    "courtyard-riverton-airport": ("courtyard", "US"),
    "courtyard-lisbon-sample": ("courtyard", "EU"),
}
VALID_FOOTERS = {
    "w-riverton": "W Riverton · 100 Harbor Street, Riverton\nRates and offers subject to availability. Terms apply.\nUnsubscribe | Manage preferences",
    "courtyard-riverton-downtown": "Courtyard Riverton Downtown · 250 Market Avenue, Riverton\nRates and offers subject to availability. Terms apply.\nUnsubscribe | Manage preferences",
    "courtyard-riverton-airport": "Courtyard Riverton Airport · 8 Runway Drive, Riverton\nRates and offers subject to availability. Terms apply.\nUnsubscribe | Manage preferences",
    "courtyard-lisbon-sample": "Courtyard Lisbon Sample · 12 Rua Exemplo, Lisbon\nRates and offers subject to availability. Terms apply.\nUnsubscribe | Manage preferences",
}
VALID_VERDICTS = {"PASS", "CLARIFY", "ESCALATE"}
REASON_TO_VERDICT = {
    "LEGAL_RULE": "ESCALATE",
    "FEE_DISCLOSURE": "ESCALATE",
    "UNAPPROVED_LINK": "ESCALATE",
    "SOURCE_CONFLICT": "ESCALATE",
    "EXCEPTION_ACTIVE": "ESCALATE",
    "AUDIENCE_NOT_ELIGIBLE": "ESCALATE",
    "CONTRADICTS_SOURCE": "ESCALATE",
    "EXPIRED": "CLARIFY",
    "NOT_YET_VALID": "CLARIFY",
    "NOT_PARTICIPATING": "CLARIFY",
    "OUT_OF_SCOPE": "CLARIFY",
    "PARTIAL_COVERAGE": "CLARIFY",
    "STALE_SOURCE": "CLARIFY",
    "LINK_NOT_REGISTERED": "CLARIFY",
    "UNRESOLVED_PLACEHOLDER": "CLARIFY",
    "NO_SOURCE": "CLARIFY",
    "VERIFIED": "PASS",
}
VALID_CLAIM_TYPES = {
    "rate", "fee", "offer", "loyalty_perk", "property_fact",
    "brand_rule", "legal_rule", "link", "partner_mark",
}
VALID_TIERS = {"Silver", "Gold", "Platinum", "Titanium", "Ambassador"}
VALID_PARTS = {"subject", "preheader", "body"}


def read_text(rel_path):
    with open(os.path.join(ROOT, rel_path), "r", encoding="utf-8") as f:
        return f.read()


def parse_registry():
    """Extract source IDs, statuses, publishWindow, scope, and participation IDs from data/*.ts."""
    sources_txt = read_text("data/sources.ts")
    links_txt = read_text("data/links.ts")
    rights_txt = read_text("data/rights.ts")
    part_txt = read_text("data/participation.ts")

    records = {}

    # Constants for windows and scopes used in data/sources.ts and data/rights.ts and data/links.ts
    ALWAYS = ("2026-01-01", "2027-12-31")
    SCOPE_MAP = {
        "W_SCOPE": ({"w-hotels"}, {"w-riverton"}, {"US"}),
        "CY_SCOPE": ({"courtyard"}, {"courtyard-riverton-downtown"}, {"US"}),
        "CYA_SCOPE": ({"courtyard"}, {"courtyard-riverton-airport"}, {"US"}),
        "LIS_SCOPE": ({"courtyard"}, {"courtyard-lisbon-sample"}, {"EU"}),
        "ALL": (set(), set(), set()),
    }
    PROP_VAR = {
        "W": ("w-hotels", "w-riverton", "US"),
        "CY": ("courtyard", "courtyard-riverton-downtown", "US"),
        "CYA": ("courtyard", "courtyard-riverton-airport", "US"),
        "LIS": ("courtyard", "courtyard-lisbon-sample", "EU"),
    }

    # Parse factSheet(...)
    for m in re.finditer(r"factSheet\((W|CY|CYA|LIS)\)", sources_txt):
        v = m.group(1)
        code = {"W": "WRV", "CY": "CYR", "CYA": "CYA", "LIS": "CYL"}[v]
        b, p, r = PROP_VAR[v]
        records[f"SRC-FACT-{code}"] = {
            "status": "approved",
            "publishWindow": ALWAYS,
            "scope": ({b}, {p}, {r}),
            "campaignId": None,
        }

    # Parse rate(...) helper calls in data/sources.ts
    for m in re.finditer(
        r'rate\("(SRC-RATE-[A-Z0-9-]+)",\s*(W|CY|CYA|LIS),\s*"([^"]+)",\s*(\d+),\s*"([^"]+)",\s*monthWindows\("(\d{4}-\d{2}-\d{2})",\s*"(\d{4}-\d{2}-\d{2})",\s*"(\d{4}-\d{2}-\d{2})"\)(?:,\s*\{([^}]*)\})?\)',
        sources_txt,
        re.S,
    ):
        sid, pvar, _room, _amt, _period, loaded, _sstart, send, opts = m.groups()
        b, p, r = PROP_VAR[pvar]
        sm = re.search(r'status:\s*"(approved|draft|retired)"', opts or "")
        status = sm.group(1) if sm else "approved"
        records[sid] = {
            "status": status,
            "publishWindow": (loaded, send),
            "scope": ({b}, {p}, {r}),
            "campaignId": None,
        }

    # Parse elite bonus map in data/sources.ts
    for code in ("SILVER", "GOLD", "PLAT", "TITANIUM", "AMBASSADOR"):
        records[f"SRC-LOY-ELITE-BONUS-{code}"] = {
            "status": "approved",
            "publishWindow": ALWAYS,
            "scope": (set(), set(), set()),
            "campaignId": None,
        }

    # Parse object literals with id: "SRC-..." in data/sources.ts and data/rights.ts
    def parse_obj_sources(txt):
        # Split on id: "SRC-..."
        matches = list(re.finditer(r'id:\s*"(SRC-[A-Z0-9-]+)"', txt))
        for i, mm in enumerate(matches):
            sid = mm.group(1)
            start = mm.start()
            end = matches[i + 1].start() if i + 1 < len(matches) else len(txt)
            chunk = txt[start:end]
            sm = re.search(r'status:\s*"(approved|draft|retired)"', chunk)
            status = sm.group(1) if sm else "approved"

            pw = None
            pwm = re.search(r'publishWindow:\s*(ALWAYS|w\("(\d{4}-\d{2}-\d{2})",\s*"(\d{4}-\d{2}-\d{2})"\)|\{\s*start:\s*"(\d{4}-\d{2}-\d{2})",\s*end:\s*"(\d{4}-\d{2}-\d{2})"\s*\})', chunk)
            if pwm:
                if pwm.group(1) == "ALWAYS":
                    pw = ALWAYS
                elif pwm.group(2):
                    pw = (pwm.group(2), pwm.group(3))
                else:
                    pw = (pwm.group(4), pwm.group(5))

            sc = (set(), set(), set())
            scm = re.search(r'scope:\s*(W_SCOPE|CY_SCOPE|CYA_SCOPE|LIS_SCOPE|ALL)', chunk)
            if scm:
                sc = SCOPE_MAP[scm.group(1)]
            else:
                scm2 = re.search(r'scope:\s*scope\(\[([^\]]*)\],\s*\[([^\]]*)\],\s*\[([^\]]*)\]\)', chunk)
                if scm2:
                    bs = set(re.findall(r'"([^"]+)"', scm2.group(1)))
                    ps_raw = [x.strip() for x in scm2.group(2).split(",") if x.strip()]
                    ps = set()
                    for tok in ps_raw:
                        if tok in PROP_VAR:
                            ps.add(PROP_VAR[tok][1])
                        else:
                            ps.update(re.findall(r'"([^"]+)"', tok))
                    rs = set(re.findall(r'"([^"]+)"', scm2.group(3)))
                    sc = (bs, ps, rs)

            cm = re.search(r'enterpriseCampaignId:\s*"(CMP-[A-Z0-9-]+)"', chunk)
            cid = cm.group(1) if cm else None
            if sid not in records:
                records[sid] = {
                    "status": status,
                    "publishWindow": pw,
                    "scope": sc,
                    "campaignId": cid,
                }

    parse_obj_sources(sources_txt)
    parse_obj_sources(rights_txt)

    # Parse link(...) calls in data/links.ts
    for m in re.finditer(
        r'link\("(SRC-LNK-[A-Z0-9-]+)",\s*"([^"]+)",\s*"([^"]+)",\s*"([^"]+)",\s*(W_SCOPE|CY_SCOPE|CYA_SCOPE|LIS_SCOPE|ALL|\{[^}]+\})(?:,\s*\{\s*start:\s*"(\d{4}-\d{2}-\d{2})",\s*end:\s*"(\d{4}-\d{2}-\d{2})"\s*\})?(?:,\s*"(CMP-[A-Z0-9-]+)")?\)',
        links_txt,
    ):
        sid, url, _lbl, _purp, sc_raw, pw_s, pw_e, cid = m.groups()
        if sc_raw in SCOPE_MAP:
            sc = SCOPE_MAP[sc_raw]
        else:
            rs = set(re.findall(r'"(US|EU)"', sc_raw))
            sc = (set(), set(), rs)
        pw = (pw_s, pw_e) if pw_s else ALWAYS
        records[sid] = {
            "status": "approved",
            "publishWindow": pw,
            "scope": sc,
            "campaignId": cid,
            "url": url,
        }

    # Parse participation OPT-*
    opt_by_id = {}
    opt_by_camp_prop = {}
    matches = list(re.finditer(r'id:\s*"(OPT-[A-Z0-9-]+)"', part_txt))
    for i, mm in enumerate(matches):
        oid = mm.group(1)
        chunk = part_txt[mm.start():(matches[i + 1].start() if i + 1 < len(matches) else len(part_txt))]
        cm = re.search(r'campaignId:\s*"(CMP-[A-Z0-9-]+)"', chunk)
        pm = re.search(r'propertyId:\s*"([^"]+)"', chunk)
        sm = re.search(r'status:\s*"(opted_in|declined)"', chunk)
        if cm and pm and sm:
            opt_by_id[oid] = (cm.group(1), pm.group(1), sm.group(1))
            opt_by_camp_prop[(cm.group(1), pm.group(1))] = (oid, sm.group(1))
            records[oid] = {
                "status": sm.group(1),
                "publishWindow": ALWAYS,
                "scope": (set(), {pm.group(1)}, set()),
                "campaignId": cm.group(1),
            }

    return records, opt_by_camp_prop


def is_valid_iso(s):
    if not isinstance(s, str) or not re.match(r"^\d{4}-\d{2}-\d{2}$", s):
        return False
    try:
        date.fromisoformat(s)
        return True
    except ValueError:
        return False


def find_occurrence(haystack, needle, occ):
    if occ < 1:
        return None
    idx = -1
    for _ in range(occ):
        idx = haystack.find(needle, idx + 1)
        if idx == -1:
            return None
    return (idx, idx + len(needle))


def overlaps(a, b):
    return a[0] < b[1] and b[0] < a[1]


def main():
    records, opt_by_camp_prop = parse_registry()
    errors = []
    warnings = []

    email_files = sorted(f for f in os.listdir(EMAILS_DIR) if f.endswith(".json"))
    truth_files = sorted(f for f in os.listdir(TRUTH_DIR) if f.endswith(".json"))

    if email_files != truth_files:
        errors.append(f"Email/truth filename mismatch: {set(email_files) ^ set(truth_files)}")
    if len(email_files) != 40:
        errors.append(f"Expected 40 emails, found {len(email_files)}")

    reason_counts = Counter()
    verdict_counts = Counter()
    claim_type_counts = Counter()
    error_type_counts = Counter()
    prop_counts = Counter()
    prop_controls = Counter()
    prop_planted = Counter()
    prop_correct = Counter()
    kind_counts = Counter()
    word_counts = []
    total_planted = 0
    total_correct = 0

    for fname in email_files:
        eid = fname[:-5]
        if not re.match(r"^HU-\d{2}$", eid):
            errors.append(f"Bad ID format: {eid}")
        with open(os.path.join(EMAILS_DIR, fname), "r", encoding="utf-8") as f:
            em = json.load(f)
        with open(os.path.join(TRUTH_DIR, fname), "r", encoding="utf-8") as f:
            tr = json.load(f)

        # Schema checks
        if em.get("id") != eid or tr.get("emailId") != eid:
            errors.append(f"{eid}: ID mismatch")
        kind = em.get("kind")
        if kind not in {"holdout", "control"}:
            errors.append(f"{eid}: invalid kind {kind}")
        kind_counts[kind] += 1

        camp = em.get("campaign", {})
        bid = em.get("brandId")
        pid = camp.get("propertyId")
        reg = camp.get("region")
        if bid not in VALID_BRANDS or camp.get("brandId") != bid:
            errors.append(f"{eid}: invalid brandId {bid}")
        if pid not in VALID_PROPS:
            errors.append(f"{eid}: invalid propertyId {pid}")
        else:
            exp_b, exp_r = VALID_PROPS[pid]
            if bid != exp_b or reg != exp_r:
                errors.append(f"{eid}: brand/region mismatch for {pid}")
        prop_counts[pid] += 1
        if kind == "control":
            prop_controls[pid] += 1

        aud = camp.get("audienceSegment")
        if not isinstance(aud, dict) or aud.get("kind") not in {"all_guests", "members", "min_tier"}:
            errors.append(f"{eid}: invalid audienceSegment {aud}")
        elif aud["kind"] == "min_tier" and aud.get("minTier") not in VALID_TIERS:
            errors.append(f"{eid}: invalid minTier {aud}")
        elif aud["kind"] != "min_tier" and "minTier" in aud:
            errors.append(f"{eid}: unexpected minTier {aud}")

        sd = camp.get("sendDate")
        bw = camp.get("bookingWindow", {})
        sw = camp.get("stayWindow", {})
        for label, d in [("sendDate", sd), ("bw.start", bw.get("start")), ("bw.end", bw.get("end")), ("sw.start", sw.get("start")), ("sw.end", sw.get("end"))]:
            if not is_valid_iso(d):
                errors.append(f"{eid}: invalid ISO date {label}={d}")
        if is_valid_iso(bw.get("start")) and is_valid_iso(bw.get("end")) and bw["start"] > bw["end"]:
            errors.append(f"{eid}: bookingWindow reversed")
        if is_valid_iso(sw.get("start")) and is_valid_iso(sw.get("end")) and sw["start"] > sw["end"]:
            errors.append(f"{eid}: stayWindow reversed")
        if is_valid_iso(sd) and is_valid_iso(bw.get("end")) and sd > bw["end"]:
            errors.append(f"{eid}: sendDate > bookingWindow.end")

        email_obj = em.get("email", {})
        body = email_obj.get("body", "")
        exp_footer = VALID_FOOTERS.get(pid, "")
        if not body.endswith(exp_footer):
            errors.append(f"{eid}: footer missing or does not match {pid}")
        body_no_footer = body[: -len(exp_footer)].rstrip() if body.endswith(exp_footer) else body
        body_cutoff = len(body_no_footer)
        wc = len(body_no_footer.split())
        word_counts.append(wc)
        if wc < 100 or wc > 200:
            warnings.append(f"{eid}: body word count {wc} outside 100-200")

        planted = tr.get("planted", [])
        correct = tr.get("correct", [])
        if kind == "control" and planted:
            errors.append(f"{eid}: control email has planted mistakes")
        if kind == "holdout" and not planted:
            errors.append(f"{eid}: holdout email has no planted mistakes")

        planted_spans_by_part = {p: [] for p in VALID_PARTS}
        seen_mids = set()
        for pm in planted:
            total_planted += 1
            prop_planted[pid] += 1
            mid = pm.get("id")
            if mid in seen_mids or not mid or not mid.startswith(f"{eid}-m"):
                errors.append(f"{eid}: bad/duplicate planted id {mid}")
            seen_mids.add(mid)
            ev = pm.get("expectedVerdict")
            er = pm.get("expectedReason")
            if ev not in VALID_VERDICTS or er not in REASON_TO_VERDICT:
                errors.append(f"{mid}: invalid verdict/reason {ev}/{er}")
            elif REASON_TO_VERDICT[er] != ev:
                errors.append(f"{mid}: verdict {ev} does not match reason {er} (expected {REASON_TO_VERDICT[er]})")
            verdict_counts[ev] += 1
            reason_counts[er] += 1
            error_type_counts[pm.get("errorType")] += 1

            sids = pm.get("sourceIds", [])
            if not isinstance(sids, list):
                errors.append(f"{mid}: sourceIds not a list")
            elif er != "UNRESOLVED_PLACEHOLDER" and not sids:
                errors.append(f"{mid}: missing sourceIds")
            for sid in sids:
                if sid not in records:
                    errors.append(f"{mid}: unknown sourceId {sid}")

            for sp in pm.get("spans", []):
                part = sp.get("part")
                txt = sp.get("text")
                occ = sp.get("occurrence", 1)
                if part not in VALID_PARTS:
                    errors.append(f"{mid}: invalid part {part}")
                    continue
                hay = email_obj.get(part, "")
                rng = find_occurrence(hay, txt, occ)
                if rng is None:
                    errors.append(f"{mid}: span not found in {part} (occ={occ}): {txt!r}")
                else:
                    if part == "body" and rng[1] > body_cutoff:
                        errors.append(f"{mid}: span reaches into footer: {txt!r}")
                    planted_spans_by_part[part].append((rng, mid, txt))
                    if find_occurrence(hay, txt, 2) is not None and occ == 1:
                        warnings.append(f"{mid}: span occurs multiple times in {part} (using occ=1): {txt!r}")

        correct_spans_by_part = {p: [] for p in VALID_PARTS}
        for idx, cc in enumerate(correct):
            total_correct += 1
            prop_correct[pid] += 1
            part = cc.get("part")
            txt = cc.get("text")
            occ = cc.get("occurrence", 1)
            ct = cc.get("claimType")
            if ct not in VALID_CLAIM_TYPES:
                errors.append(f"{eid}: correct[{idx}] invalid claimType {ct}")
            claim_type_counts[ct] += 1
            if cc.get("expectedVerdict") != "PASS" or cc.get("expectedReason") != "VERIFIED":
                errors.append(f"{eid}: correct[{idx}] verdict/reason should be PASS/VERIFIED")

            sids = cc.get("sourceIds", [])
            if not sids:
                errors.append(f"{eid}: correct[{idx}] missing sourceIds for {txt!r}")
            for sid in sids:
                if sid not in records:
                    errors.append(f"{eid}: correct[{idx}] unknown sourceId {sid}")
                    continue
                rec = records[sid]
                if rec["status"] != "approved":
                    errors.append(f"{eid}: correct[{idx}] cites non-approved source {sid} (status={rec['status']}) for {txt!r}")
                pw = rec["publishWindow"]
                if pw and is_valid_iso(sd) and not (pw[0] <= sd <= pw[1]):
                    errors.append(f"{eid}: correct[{idx}] sendDate {sd} outside {sid} publishWindow {pw} for {txt!r}")
                bs, ps, rs = rec["scope"]
                if bs and bid not in bs:
                    errors.append(f"{eid}: correct[{idx}] brand {bid} outside {sid} scope {bs}")
                if ps and pid not in ps:
                    errors.append(f"{eid}: correct[{idx}] property {pid} outside {sid} scope {ps}")
                if rs and reg not in rs:
                    errors.append(f"{eid}: correct[{idx}] region {reg} outside {sid} scope {rs}")
                cid = rec["campaignId"]
                if cid:
                    opt = opt_by_camp_prop.get((cid, pid))
                    if not opt or opt[1] != "opted_in":
                        errors.append(f"{eid}: correct[{idx}] property {pid} not opted_in for {cid} ({sid})")

            if part not in VALID_PARTS:
                errors.append(f"{eid}: correct[{idx}] invalid part {part}")
                continue
            hay = email_obj.get(part, "")
            rng = find_occurrence(hay, txt, occ)
            if rng is None:
                errors.append(f"{eid}: correct[{idx}] span not found in {part} (occ={occ}): {txt!r}")
            else:
                if part == "body" and rng[1] > body_cutoff:
                    errors.append(f"{eid}: correct[{idx}] span reaches into footer: {txt!r}")
                for prng, mid, ptxt in planted_spans_by_part[part]:
                    if overlaps(rng, prng):
                        errors.append(f"{eid}: correct[{idx}] {txt!r} overlaps planted {mid} {ptxt!r}")
                for crng, cidx, ctxt in correct_spans_by_part[part]:
                    if overlaps(rng, crng):
                        errors.append(f"{eid}: correct[{idx}] {txt!r} overlaps correct[{cidx}] {ctxt!r}")
                correct_spans_by_part[part].append((rng, idx, txt))
                if find_occurrence(hay, txt, 2) is not None and occ == 1:
                    warnings.append(f"{eid}: correct[{idx}] occurs multiple times in {part} (using occ=1): {txt!r}")

        # Scan unlabelled text (outside planted & substantiated correct spans) for accidental risky wording
        risky_patterns = [
            (r"\b(finest|#1|best|ultimate|unbeatable|cheapest|most luxurious)\b", "superlative"),
            (r"\b(guaranteed|guarantee|100% satisfaction)\b", "guarantee"),
            (r"\b(eco-friendly|carbon-neutral|sustainable|green hotel)\b", "environmental"),
            (r"\b(only \d+ rooms|hurry|last chance|almost gone|almost sold out|won't last)\b", "scarcity"),
            (r"\b(NEEDS SOURCE|TBD|TODO|TK)\b", "placeholder"),
            (r"\b(Starwood Preferred Guest|SPG|Marriott Rewards|Ritz-Carlton Rewards|Bonvoy Rewards)\b", "retired_brand"),
            (r"\b(Super Bowl|Olympic|World Cup|March Madness|Final Four|Academy Awards|Oscars)\b", "protected_mark"),
            (r"\b(Nespresso|Dyson|Peloton|Le Labo|Aesop|Diptyque|Starbucks|Expedia|Booking\.com|Tripadvisor|Airbnb|Bvlgari|Gucci|Chanel|Hermès)\b", "third_party_brand"),
        ]
        for part in VALID_PARTS:
            hay = email_obj.get(part, "")
            if part == "body":
                hay = hay[:body_cutoff]
            covered = [r for r, _, _ in planted_spans_by_part[part]] + [r for r, _, _ in correct_spans_by_part[part]]
            for pat, tag in risky_patterns:
                for rm in re.finditer(pat, hay, re.I):
                    # Allow "Best Available Rate" and "Best Rate Guarantee" when covered
                    if tag == "superlative" and hay[rm.start():rm.start() + 19].lower() in ("best available rate", "best rate guarantee"):
                        continue
                    rng = (rm.start(), rm.end())
                    if not any(overlaps(rng, c_rng) for c_rng in covered):
                        warnings.append(f"{eid}: unlabelled {tag} in {part}: {rm.group(0)!r}")

    # Compute SHA-256 over sorted relative paths + contents
    h = hashlib.sha256()
    for sub in ("emails", "truth"):
        d = os.path.join(CORPUS, sub)
        for fn in sorted(os.listdir(d)):
            if not fn.endswith(".json"):
                continue
            rel = f"{sub}/{fn}"
            h.update(rel.encode("utf-8") + b"\0")
            with open(os.path.join(d, fn), "rb") as f:
                h.update(f.read() + b"\0")
    digest = h.hexdigest()

    print(f"Registry records parsed: {len(records)}")
    print(f"Emails: {len(email_files)} (holdout={kind_counts['holdout']}, control={kind_counts['control']})")
    print(f"Planted: {total_planted} | Correct: {total_correct}")
    print(f"Body word counts (pre-footer): min={min(word_counts)}, max={max(word_counts)}, avg={sum(word_counts)/len(word_counts):.1f}")
    print(f"By property:")
    for pid in VALID_PROPS:
        print(f"  {pid}: {prop_counts[pid]} emails ({prop_controls[pid]} controls), {prop_planted[pid]} planted, {prop_correct[pid]} correct")
    print(f"By verdict: {dict(verdict_counts.most_common())}")
    print(f"By reason: {dict(reason_counts.most_common())}")
    print(f"By claimType: {dict(claim_type_counts.most_common())}")
    print(f"By errorType: {dict(error_type_counts.most_common())}")
    print(f"SHA-256: {digest}")
    print(f"\nWarnings ({len(warnings)}):")
    for w in warnings:
        print(f"  WARN: {w}")
    print(f"\nErrors ({len(errors)}):")
    for e in errors:
        print(f"  ERR:  {e}")
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
