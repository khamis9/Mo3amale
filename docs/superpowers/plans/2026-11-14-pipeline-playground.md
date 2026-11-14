# Pipeline Playground Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A local page (`npm run playground`) that drives a FAKE case through the whole pipeline against the linked Supabase project and shows every step, through approval and the outbox.

**Architecture:** A `node:http` server bound to 127.0.0.1 serves one static HTML page and a few JSON endpoints that call `lib/` directly (pipeline, sender) plus three small Supabase helpers. All LLM tasks run on Groq, or on a scripted provider that answers from the FAKE transcripts. Approving signs in as the existing paralegal with the anon key, so RLS and the approvals trigger decide.

**Tech Stack:** Node 26 (`node:http`, `--env-file`), TypeScript run directly (`.mts`/`.ts`, explicit extensions), `@supabase/supabase-js`, zod, `node:test`. No new dependencies; `@anthropic-ai/sdk` is removed.

**Spec:** `docs/superpowers/specs/2026-11-14-pipeline-playground-design.md`

## Global Constraints

- Groq only: every task in `config/pipeline.json` uses provider `groq`, model `qwen/qwen3.8-27b`; no Anthropic code, env var or dependency remains.
- Test-only toggles are applied in memory only; `config/*.json` is never written by the playground.
- Bind to `127.0.0.1` only; port `4317`; refuse requests whose `Host` is not `127.0.0.1:4317` or `localhost:4317`.
- Only references matching `/^FAKE-\d{4}$/`; reuse the existing case with that reference, never create a second one.
- Approve only through a paralegal session (`PLAYGROUND_PARALEGAL_EMAIL`, `PLAYGROUND_PARALEGAL_PASSWORD`, read in one file); never with the service key.
- Env values are never printed or returned in a response.
- Conventions (CONVENTIONS.md): relative imports with `.ts` extensions in `lib/`, `scripts/`, `tests/`; file header + doc comment per export; `Result` for expected failures; a new folder gets a one-line `README.md`.

## Review Focus

1. Groq answers 429 (free-tier rate limit) mid-run → the run is closed `failed` with the error, and the page shows that error verbatim (covered by existing pipeline failure tests; the page must display `error` from `/api/run`).
2. A paralegal login missing from `.env.local` → `/api/approve` returns a message naming both variables and makes no network call (Task 3 test).
3. A request from another origin (DNS rebinding: `Host: evil.example`) → 403 before any handler runs (Task 4 test).
4. "Prepare" clicked twice → no duplicate `documents` rows and no second upload (Task 3 test of `missingDocuments`).
5. A case in a non-runnable status (e.g. READY_TO_DRAFT) → "Run" shows the pipeline's refusal; "Reset to REVIEWING" makes it runnable (manual check in Task 5).

---

### Task 1: Every LLM task on Groq; remove Anthropic

**Files:**
- Modify: `config/pipeline.json` (tasks `read`, `classify` → `groq` / `qwen/qwen3.8-27b`; drop the `claude-opus-5-5` pricing entry)
- Delete: `lib/llm/anthropic.ts`, `tests/unit/llm/anthropic.test.mts`
- Modify: `lib/agent/run-case.ts` (providers `[createGroqProvider()]`), `scripts/eval-cases.mts` (same), `lib/llm/README.md`, `.env.example` (remove `ANTHROPIC_API_KEY` lines), `README.md` (model/provider mentions)
- Modify: `package.json` / `package-lock.json` via `npm uninstall @anthropic-ai/sdk`

**Interfaces:**
- Produces: `config/pipeline.json` where `llm.tasks.{read,classify,extract}.provider === "groq"`.

- [ ] **Step 1: Write the failing test** in `tests/unit/config/load.test.mts`:

```ts
test("every LLM task in the real config runs on Groq (team decision: no Anthropic)", async () => {
  const r = await loadConfig(path.join(process.cwd(), "config"));
  assert.ok(r.ok, r.ok ? "" : r.error);
  for (const task of LLM_TASKS) assert.equal(r.value.pipeline.llm.tasks[task].provider, "groq", task);
});
```
(import `LLM_TASKS` from `lib/config/schema.ts`)

- [ ] **Step 2: Run it** — `node --test tests/unit/config/load.test.mts` → FAIL on `read`.
- [ ] **Step 3: Change `config/pipeline.json`, delete the adapter and its test, update the two registrations, run `npm uninstall @anthropic-ai/sdk`, clean the docs.** `git grep -i anthropic -- lib scripts config tests package.json .env.example README.md` must print nothing.
- [ ] **Step 4: Verify** — `npm run test:unit`, `npm run typecheck`, `npm run lint` all pass.
- [ ] **Step 5: Commit** — `git commit -m "Run every LLM task on Groq and remove the Anthropic adapter"`

---

### Task 2: Scripted transcript provider and test-only config overrides

**Files:**
- Create: `lib/eval/transcript-provider.ts`, `lib/eval/test-config.ts`
- Test: `tests/unit/eval/transcript-provider.test.mts`, `tests/unit/eval/test-config.test.mts`
- Modify: `tests/unit/eval/run-eval-case.test.mts` (use `createTranscriptProvider` instead of its local `transcriptReader`)

**Interfaces:**
- Produces:
  - `createTranscriptProvider(casesDir: string, bundle: { reference: string; category: string }): LlmProvider` — name `"scripted"`, MIME types `["image/png"]`, every call reports `tokensIn: 0, tokensOut: 0`. Per `req.task`:
    - `read` → `{ kind_guess: <"Document kind:" line>, language: "en", issue_date: null, summary: <the "Label: value" lines joined with "; ", max 600 chars> }`
    - `classify` → `{ category: bundle.category, confidence: 1, reason: "scripted: category from the FAKE manifest" }`
    - `extract` → the requested keys from the transcript, using `LABEL_TO_KEY` (`Deceased name`→`deceased_name`, `Registry identifier`→`registry_id`, `Date of death`→`death_date`, `Applicant name`→`applicant_name`); values starting with `[` (e.g. `[ILLEGIBLE IN SOURCE]`) are abstentions.
    - The transcript is `cases/<reference>/<attachment name without .png>.transcript.txt`; a missing transcript returns `fail(...)`.
  - `testConfig(config: LoadedConfig, opts: { scripted: boolean; confirmPlaybook: string | null }): LoadedConfig` — returns a deep copy; `scripted` sets every task's provider to `"scripted"`; `confirmPlaybook` sets that category's `status` to `"active"`. Never mutates its input.

- [ ] **Step 1: Write the failing tests.**
  - `transcript-provider.test.mts`: "read reports the kind from the transcript" (FAKE-0001 `death-record.png` → `kind_guess: "death-record"`); "classify answers the manifest category with confidence 1"; "extract abstains on an illegible value" (FAKE-0004 death record, key `death_date` → `{ value: null, page: null, quote: null }`); "usage is always zero tokens"; "a missing transcript fails".
  - `test-config.test.mts`: "scripted routes every task to the scripted provider"; "confirmPlaybook activates only that category"; "the input config is not changed" (`deepEqual` before/after).
- [ ] **Step 2: Run them** — FAIL: modules not found.
- [ ] **Step 3: Implement both files**, then switch `run-eval-case.test.mts` to `createTranscriptProvider` (its five per-bundle tests must still pass; keep its `misread` test by wrapping the provider).
- [ ] **Step 4: Verify** — `npm run test:unit` passes.
- [ ] **Step 5: Commit** — `git commit -m "Add a scripted transcript provider and test-only config overrides"`

---

### Task 3: Supabase helpers for the playground

**Files:**
- Create: `lib/supabase/fake-case.ts` (server-only), `lib/supabase/case-view.ts` (server-only), `lib/supabase/paralegal-session.ts` (server-only), `lib/eval/missing-documents.ts` (pure)
- Test: `tests/unit/eval/missing-documents.test.mts`, `tests/unit/supabase/paralegal-session.test.mts`
- Modify: `.env.example` (add `PLAYGROUND_PARALEGAL_EMAIL=`, `PLAYGROUND_PARALEGAL_PASSWORD=` with a "local playground only" comment)

**Interfaces:**
- Consumes: `FakeBundle` and `loadFakeBundle` from `lib/eval/bundle.ts`; `createServiceClient()` from `lib/supabase/server.ts`.
- Produces:
  - `missingDocuments(existing: { kind: string; file_name: string | null }[], bundle: FakeBundle): DocumentRecord[]` (pure) — the bundle documents whose `(kind, fileName)` pair is not already present.
  - `ensureFakeCase(bundle: FakeBundle): Promise<Result<{ caseId: string; documentsAdded: number }>>` — finds the case by `reference` (inserts one with `client_name: "FAKE Client <reference>"` only if absent), uploads each missing document's bytes to bucket `case-files` at its `storagePath` (`upsert: false`), and inserts its `documents` row (`kind`, `file_name`, `storage_path`, `mime_type: "image/png"`, `sha256` from the manifest).
  - `readCaseView(caseId: string): Promise<Result<CaseView>>` with `CaseView = { case: { id, reference, status, mo3amle_type }; documents: { id, kind, file_name }[]; latestRun: { id, run_status, usage_status, config_version, tokens_in, tokens_out, cost_usd, result } | null; stages: { stage, status, data, error }[] /* of latestRun */; brief: { id, version, body } | null; approvals: { id, action, status, summary, payload, consumed_at }[]; messages: { id, approval_id, status, channel, subject, body, error }[] }`.
  - `approveAsParalegal(approvalId: string, env?: Record<string, string | undefined>): Promise<Result<void>>` — reads `PLAYGROUND_PARALEGAL_EMAIL`, `PLAYGROUND_PARALEGAL_PASSWORD`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (default `process.env`); signs in with `signInWithPassword` on an anon-key client (`persistSession: false`), then `update approvals set status = 'approved' where id = approvalId` and checks one row changed; signs out after.

- [ ] **Step 1: Write the failing tests.**
  - `missing-documents.test.mts`: "documents already attached are not added again" (existing has `death-record`/`death-record.png` → only the family record returned); "nothing missing returns an empty list".
  - `paralegal-session.test.mts`: "without a paralegal login it fails naming both variables and calls nothing" (`env = { NEXT_PUBLIC_SUPABASE_URL: "https://x.invalid", NEXT_PUBLIC_SUPABASE_ANON_KEY: "x" }` → error matches `/PLAYGROUND_PARALEGAL_EMAIL/` and `/PLAYGROUND_PARALEGAL_PASSWORD/`). Run with `--conditions=react-server` (server-only import).
- [ ] **Step 2: Run them** — FAIL: modules not found.
- [ ] **Step 3: Implement the four files** (each with a header; errors never include env values).
- [ ] **Step 4: Verify** — the two test files pass; `npm run typecheck`, `npm run lint` pass.
- [ ] **Step 5: Commit** — `git commit -m "Add Supabase helpers for the pipeline playground"`

---

### Task 4: Playground server and page

**Files:**
- Create: `scripts/playground/server.mts`, `scripts/playground/index.html`, `scripts/playground/local-only.ts` (pure), `scripts/playground/README.md`
- Test: `tests/unit/playground/local-only.test.mts`
- Modify: `package.json` (`"playground": "node --conditions=react-server --env-file-if-exists=.env.local scripts/playground/server.mts"`), `README.md` (one row in the command table), `.gitignore` nothing

**Interfaces:**
- Consumes: Task 2 (`createTranscriptProvider`, `testConfig`), Task 3 (`ensureFakeCase`, `readCaseView`, `approveAsParalegal`), `runPipeline` + `createSupabaseCaseStore`, `sendApproved` + `createSupabaseOutbox` + `createOutboxChannel`, `loadConfig`, `loadFakeBundle`, `createGroqProvider`.
- Produces:
  - `isLocalRequest(host: string | undefined, port: number): boolean` — true only for `127.0.0.1:<port>` or `localhost:<port>`.
  - `PORT = 4317`. Endpoints (JSON in/out, body ≤ 64 KB, `reference` validated by `/^FAKE-\d{4}$/`):
    - `GET /` → `index.html`; `GET /api/bundles` → `["FAKE-0001", ...]` from `cases/`
    - `POST /api/prepare {reference}` → `{ caseId, documentsAdded }`
    - `GET /api/case?reference=` → `CaseView`
    - `POST /api/run {reference, scripted, confirmPlaybook}` → `PipelineSummary` or `{ error }`; `confirmPlaybook: true` confirms the bundle's manifest category; providers = `[createGroqProvider(), createTranscriptProvider(...)]`
    - `POST /api/reset {reference}` → `advance_case(caseId, 'REVIEWING')` via the service client
    - `POST /api/approve {approvalId}`, `POST /api/send {approvalId}` → `{ ok: true, ... }` or `{ error }`
  - Every error response is `{ error: string }` with HTTP 400 (bad input), 403 (not local) or 500; the page shows `error` verbatim.
  - The page: bundle picker, two checkboxes (labelled "test only"), buttons Prepare / Run / Reset / Refresh, then sections Run (status, usage, cost, config_version), Stages (one `<details>` per stage with status and pretty JSON), Brief (decision, facts, issues with severity/route/resolution), Approvals (each with Approve and Send buttons by state), Outbox. Plain HTML + one inline `<script>`, no external scripts or fonts.

- [ ] **Step 1: Write the failing test** `local-only.test.mts`: "loopback hosts on the port are local"; "another host, another port or no Host header is refused" (`evil.example`, `127.0.0.1:80`, `undefined`).
- [ ] **Step 2: Run it** — FAIL: module not found.
- [ ] **Step 3: Implement `local-only.ts`, the server and the page; add the npm script, README row and folder README.** The server checks `isLocalRequest` before routing and listens on `127.0.0.1` only.
- [ ] **Step 4: Verify** — the test passes; `npm run typecheck`, `npm run lint` pass; `npm run playground` prints `Playground on http://127.0.0.1:4317` and `GET /api/bundles` returns the five references.
- [ ] **Step 5: Commit** — `git commit -m "Add the local pipeline playground page"`

---

### Task 5: End-to-end check (manual, against the linked project)

Writes permanent rows on the existing FAKE cases only (documents, runs, stage results, briefs, approvals, messages); creates no new case.

- [ ] **Step 1:** `npm run playground`, open `http://127.0.0.1:4317`, pick FAKE-0002, **Prepare** → `documentsAdded: 1` (only a death record in that bundle); **Prepare** again → `documentsAdded: 0`.
- [ ] **Step 2:** Scripted + confirmed, **Run** → all seven stages `done`, outcome BLOCKED, run row `needs_clarification` / `known` / `inheritance_deed@4`, brief issues for the missing family record and applicant name, one pending `send_message` approval.
- [ ] **Step 3:** **Approve** (needs the paralegal login in `.env.local`) → status approved; **Send** → outbox row `sent`, channel `outbox`, approval used; **Send** again → refused (`already used`).
- [ ] **Step 4:** **Reset**, then live Groq (scripted off) on FAKE-0001 → compare fields to `cases/FAKE-0001/expected.json`; a 429 shows as the run's error.
- [ ] **Step 5:** Full suite `npm test` passes; note results in the PR description.
