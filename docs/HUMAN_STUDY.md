# Human review study protocol

## Purpose and consent

This study tests whether ClaimCheck changes the time and accuracy of a human decision on promotional email copy. The software is a university capstone prototype using sample data; it does not send email. Consent line shown before enrollment: “I consent to my timed, deidentified review responses being used for this capstone study. I may stop at any time.” A participant uses initials or an assigned code, not a full name. Do not include personal information in notes.

## Experimental design and assignment scheme

To eliminate confounding between email difficulty and review condition, the study uses a deterministic, counterbalanced 2×2 crossover block design:
- Participants are grouped into blocks of four (indices 0–3, 4–7, etc.).
- For each block, eight distinct emails with known planted mistakes are drawn from eligible sets (`holdout`, `holdout-v2`, `main`, `v2`), stratified so both conditions receive a balanced mix of sets (one email per set in manual, one email per set in ClaimCheck).
- Within each 4-participant block, the emails are divided into two 4-email groups (Group A and Group B). Over the block, every drawn email appears under both conditions equally often (two participants review it manually, and two review it with ClaimCheck).
- Condition presentation order alternates across participants: even indices start with manual review (AB order: manual first, then tool), while odd indices start with ClaimCheck (BA order: tool first, then manual).
- Assignment is strictly deterministic based on participant index `p` and eligible corpus items.

### Assignment table for Block 0 (participants 0–3)

| Participant | Block | Order | Tasks 1–4 (First condition) | Tasks 5–8 (Second condition) | Condition sequence |
|---|---|---|---|---|---|
| **0** | 0 | Manual first | **Group A** (Manual): `HO-01`, `HV-01`, `TE-C01`, `V2-01` | **Group B** (Tool): `HO-02`, `HV-02`, `TE-C02`, `V2-02` | Manual → Tool |
| **1** | 0 | Tool first | **Group A** (Tool): `HO-01`, `HV-01`, `TE-C01`, `V2-01` | **Group B** (Manual): `HO-02`, `HV-02`, `TE-C02`, `V2-02` | Tool → Manual |
| **2** | 0 | Manual first | **Group B** (Manual): `HO-02`, `HV-02`, `TE-C02`, `V2-02` | **Group A** (Tool): `HO-01`, `HV-01`, `TE-C01`, `V2-01` | Manual → Tool |
| **3** | 0 | Tool first | **Group B** (Tool): `HO-02`, `HV-02`, `TE-C02`, `V2-02` | **Group A** (Manual): `HO-01`, `HV-01`, `TE-C01`, `V2-01` | Tool → Manual |

In this block, every email (`HO-01`, `HO-02`, `HV-01`, `HV-02`, `TE-C01`, `TE-C02`, `V2-01`, `V2-02`) is reviewed twice under manual inspection and twice under ClaimCheck.

## Participant marking instructions

1. For each email, reviewers inspect the copy against authority records (the printable source packet in manual mode, or the ClaimCheck interface in tool mode).
2. Reviewers mark problematic phrases using offset-based selections:
   - **Mouse selection**: Highlight words in the rendered copy and click **Add selected text**.
   - **Keyboard-accessible input**: Choose the section (`body`, `subject`, or `preheader`), enter the phrase into the phrase input box, and press Enter or click **Add mark**. Keyboard text selection within the email container is also supported.
3. **Specific phrase rule**: Reviewers must mark the specific offending words (e.g. price, perk name, date, link), not whole sentences or the entire email. Marks longer than `max(80 characters, sentence containing the mark)` are rejected with the message: *“Mark the specific words, not the whole email”*.
4. **Active marks**: Marked spans are visibly highlighted with yellow markers in the rendered email text and enumerated in the active marks list with character offsets and a **Remove** button.
5. **Decision note**: Reviewers add a concise explanation for their decision before submitting.
6. **In-progress persistence**: In-progress answers (marks, note, rating) are automatically saved to `localStorage` keyed by participant code and task ID, so reloads do not cause data loss.

## Scoring and adjudication rules

1. **Catch criteria**:
   - A planted mistake is credited as **caught** when a valid mark overlaps its ground-truth span (`Math.max(markStart, spanStart) < Math.min(markEnd, spanEnd)`).
   - **Adjacency**: Marks that touch a planted span boundary without overlapping (e.g., ending where the mistake begins or beginning where it ends) do **not** receive credit.
   - **Multiple marks**: Multiple marks overlapping the same planted mistake count once.
   - **Short spans**: Short spans (e.g., 4-character prices like `"$429"`) are fully creditable.
   - **Invalid/Over-long marks**: Marks exceeding the maximum allowed length earn 0 catches.
2. **False flags**:
   - Any valid mark that overlaps no planted mistake span counts as a **false flag**.
   - Any mark that overlaps an annotated ground-truth correct claim additionally increments **false flags on correct claims** (`falseFlagsOnCorrect`).
3. **Adjudication protocol**:
   - Ground-truth mistake spans and correct claim annotations remain immutable.
   - If a participant flags an issue that is ambiguous or not recognized by automated span overlap, the study lead inspects the reviewer's decision note against the exact packet/registry state at task time.
   - Adjudication decisions are logged separately as descriptive commentary; ground-truth corpus files are never modified post-hoc.

## Server-authoritative recording and verification

The backend enforces tamper-resistant, server-authoritative study records stored under `/.study/<sessionId>.json` (version 2 schema):
1. **Server timing**:
   - Opening a task (via `/evaluate/study` or `/review`) invokes `openStudyTask` server-side, stamping `startedAt`.
   - Subsequent page reloads preserve the original `startedAt`.
   - Submitting records `endedAt` on the server and computes `durationMs = endedAt - startedAt`. Client-supplied timers are ignored.
2. **ClaimCheck verification evidence**:
   - In the ClaimCheck condition, running the check on the assigned draft computes `resultDigest(claims, verdicts, emailChecks)` via `lib/review/hash.ts` and saves it on the session task record (`checkDigest`).
   - Any tool-condition submission without a recorded check is rejected: *“No ClaimCheck run recorded for this email. Run the check before recording your decision.”*
3. **Brand blind test session binding**:
   - When the blind test starts (`/evaluate/blind`), the server issues an 8-item session (`/.study/blind/<id>.json`).
   - Submissions are accepted only when they provide answers for exactly those 8 items, each once, while the session is open. Completed sessions cannot be resubmitted.
4. **Data export**:
   - `GET /api/study?format=json` and `GET /api/study?format=csv` export all sessions including `block`, `order`, server `startedAt`, `endedAt`, `durationMs`, `checkDigest`, offset-based `marks`, `caught`, `plantedTotal`, `falseFlags`, and `falseFlagsOnCorrect`.

*Note: No human participant results exist yet; all reported tables reflect the fixed protocol specification.*
