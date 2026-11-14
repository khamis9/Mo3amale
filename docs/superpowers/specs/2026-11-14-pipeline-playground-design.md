# Pipeline playground: design

Date: 2026-11-14. Status: approved (local page; reuse existing FAKE cases and the existing paralegal account).

## Intent

One small local page for the backend team (not the lawyer, not the judges) to drive a FAKE case
through the whole pipeline and see every step: read → classify → extract → check → investigate →
brief → draft → approval → outbox. The product workspace in `/app` stays Builder 2's and is untouched.

## Goals

- Pick a FAKE bundle (`cases/FAKE-0001..0005`), run the real pipeline on it against the linked
  Supabase project, and inspect each stage's output, the `runs` row, the brief, approvals and the outbox.
- Approve a pending message as a real signed-in paralegal, then release it through the outbox, so the
  lock is exercised, never bypassed.

## Non-goals / anti-goals

- Not a product UI: no styling beyond readable, no auth flows for real users, never deployed.
- Never weakens a rule: no service-key approval, no editing config files, nothing labelled non-FAKE.
- No new Anthropic usage (team decision: Groq only).

## Constraints found

- Model keys: only `GROQ_API_KEY` is set. `GROQ_FREE_TIER_CONFIRMED` must be `true` or the adapter refuses.
- `inheritance_deed` is `status: "stub"`, so runs end UNDETERMINED and file no approvals.
- Cases can never be deleted (DB lock), so test cases must be reused, not created per click.
- Approving needs a signed-in paralegal (the approvals trigger checks it).

## Approaches considered

- **A. Local page served by a script (picked).** `npm run playground` starts a `node:http` server bound
  to 127.0.0.1 that calls `lib/` directly and serves one static HTML page. In our lane, never deployed.
- B. A `/dev/pipeline` route in the Next app: same stack, but Builder 2's lane and needs a production guard.

## Design

0. **Models (prerequisite):** route `read` and `classify` to Groq `qwen/qwen3.8-27b` in `config/pipeline.json`
   and remove the Anthropic adapter, its registration, env var and SDK dependency.
1. **Case:** for the chosen bundle, reuse the case whose `reference` equals the bundle reference; if none,
   create it (FAKE client name), upload its PNGs to the private `case-files` bucket and insert `documents`.
2. **Run:** `runPipeline` with the Supabase store. Toggles, both test-only and labelled as such:
   - *Scripted model*: answers from the bundle's hand-written transcripts instead of calling Groq (no tokens).
   - *Treat playbook as confirmed*: sets the playbook's status to `active` in memory for this run only.
3. **Inspect:** latest run's stage results (status + JSON), the `runs` row (status, usage, cost,
   config_version), the latest brief, the case's approvals and outbox messages.
4. **Approve:** the server signs in as a test paralegal (credentials in `.env.local`) with the anon key and
   approves through RLS and the trigger, exactly as the workspace would.
5. **Send:** `sendApproved` with the outbox channel (contacts no one).

## Left to the builder

File layout under `scripts/playground/`, endpoint shapes, how a case in a non-runnable status
(e.g. READY_TO_DRAFT) is shown, and which pure helpers get unit tests.
