# Coding conventions

Goal: code a new teammate can read top-down, change in one place, and trust.
Sources of truth, in order: **CLAUDE.md** (rules and lanes) > **this file** (how we write code) > **PLAN.md** (domain and product behaviour, a working draft).
If they disagree, the higher one wins; fix the lower one.

## 1. Architecture in one paragraph

A fixed **pipeline** (PLAN.md section 4) runs every case through the same stages. The pipeline knows **no transaction type**. Everything specific to a type lives in **data** (`/config`), not in `if` statements. Today the pipeline is complete but each stage can be a typed stub; we fill details later without changing the shape.

## 2. Folder layout (nested inside the CLAUDE.md lanes)

```
app/                  Builder 2 only. UI. Calls lib/, never contains business logic.
lib/
  result.ts           Result<T>, ok(), fail()
  case-status.ts      case statuses (mirrors the DB enum); pure, usable from UI and agent
  config/             loads + validates /config with zod
  agent/              Barry: the agent loop and the fixed pipeline, over the same stages
    loop.ts             the agent loop: the lawyer's request -> tool calls -> a cited answer
    pipeline.ts         the fixed intake run: every stage in order, owns status transitions
    workspace.ts        runs and saves a stage (and what it depends on) at most once per run
    run-case.ts         the entry points (wires config + model providers + Supabase)
    store.ts            CaseStore interface + in-memory store for tests
    outcome.ts          READY / BLOCKED / UNDETERMINED / NO_CATEGORY, from checks only
    prompts.ts          system prompts and prompt builders
    stages/             one file per stage (read, classify, extract, check, investigate, brief, draft)
    tools/              Barry's tools, built on the stages. Strict zod in/out. No send tools (rule 1).
  llm/                provider-agnostic LLM interface + one adapter per provider (see section 6)
  checks/             (later) generic check library (REQUIRED_PRESENT, RECENCY, ...). Pure functions.
  law/                (later) legal library loader + citation guard
  supabase/           db access only (server.ts is the ONLY place the service key is read)
config/               pipeline.json + one mo3amle.<slug>.json per category. Validated on load.
cases/                FAKE case bundles for tests/demo (every one labeled FAKE)
scripts/              CLI entry points (npm run agent)
supabase/migrations/  new file per schema change, never edit an applied one
tests/unit/           DB-free unit tests (npm run test:unit), mirrors lib/
tests/*.test.mts      database tests (npm test, needs SUPABASE_DB_URL)
```

Rules:
- Dependencies point one way: `app` → `lib/agent` → `lib/tools`, `lib/checks`, `lib/law`, `lib/llm` → `lib/supabase`. Never the reverse.
- Inside `lib/`, `scripts/` and `tests/`: relative imports with an explicit `.ts` extension (`import { ok } from "../result.ts"`), no `@/` alias, no `enum`, no parameter properties, `import type` for type-only imports. Node runs these files directly. (`app/` may keep using `@/`.)
- Pure modules (everything in `lib/` except `run-case.ts` and `lib/supabase/`) never import `server-only`, `next` or `@supabase/supabase-js`, so unit tests can load them.
- Don't edit another lane's folder without asking (CLAUDE.md).
- A new folder needs a one-line `README.md` saying what it is for.

## 3. Naming

| Thing | Style | Example |
|---|---|---|
| files, folders | `kebab-case.ts` | `classify-document.ts` |
| types, components | `PascalCase` | `CaseStatus` |
| functions, variables | `camelCase`, verb first for functions | `listQueue`, `runStage` |
| constants, enum-like lists | `UPPER_SNAKE` + `as const` | `CASE_STATUSES` |
| DB tables and columns | `snake_case` | `pending_actions` |
| config keys, category slugs | `snake_case` | `special_poa` |
| unfinished work | `TODO(_tag): what` | `TODO(_inheritance): extract heirs` |

The `_tag` form is deliberate: `grep "TODO(_"` lists everything we still have to program, grouped by tag.

## 4. Code style

- TypeScript `strict`. No `any`; use `unknown` and narrow. No `@ts-ignore` without a reason on the same line.
- **Derive types from lists**: `const X = [...] as const; type X = (typeof X)[number]` (as in `lib/supabase/queue.ts`). One definition, no drift.
- **Validate at the boundary with zod**: config files, LLM output, tool input, API bodies. Past the boundary, trust the types.
- **Functions return results, not surprises**: expected failures return `{ ok: true, ... } | { ok: false, error }` (the existing pattern). Throw only for bugs.
- Small files: one responsibility, aim under ~200 lines. Split before it hurts.
- Pure logic (checks, name matching, hashing) is separate from I/O (db, LLM) so it can be unit tested without either.
- No magic numbers or strings in logic: thresholds (recency days, confidence) come from config.
- No transaction-specific `if` in `lib/agent`. If you need one, it belongs in a config field or a check parameter.
- Comments explain **why**, not what. Every exported function gets a one-line doc comment (what it guarantees). Every file starts with a 1–3 line header: purpose and where it sits in the pipeline.

## 5. The pipeline contract (this is what keeps stubs safe)

Every stage has the same shape:

```ts
// lib/agent/stages/types.ts
export type StageResult<T> =
  | { ok: true; status: "done" | "stub"; data: T }   // "stub" = placeholder, not real analysis
  | { ok: false; error: string };

export interface Stage<In, Out> {
  name: string;
  run(input: In, ctx: RunContext): Promise<StageResult<Out>>;
}
```

- A stage not yet programmed still exists, accepts the real input type, and returns `status: "stub"` with a clearly fake but well-typed result, plus a `TODO(_tag)`. The pipeline therefore runs end to end today.
- A `"stub"` result can **never** mark anything verified or move a case to READY/complete (CLAUDE.md rule 5). The decision step treats any stub as "not verified".
- Each stage writes what it did to `runs` (rule 4) and, for decisions, to `audit_events` (append-only).
- Irreversible actions are not stages. They go through `request_action` and run only via `execute_approved_action(approval_id)` (rule 1).

## 6. LLM access (provider-agnostic)

- Code outside `lib/llm` never imports a provider SDK. It depends on one interface:

```ts
export interface LlmClient {
  generate(req: LlmRequest): Promise<LlmResult>;   // result includes tokens in/out and cost
}
```

- One adapter per provider in `lib/llm/<provider>.ts`. Which adapter and model each task uses (classify, extract, brief, chat) is set in `/config`, never hardcoded. This lets us mix models per task.
- Every call returns token counts; the pipeline records them in a `runs` row (model, tokens in/out, cost, minutes).
- LLM output is untrusted: parse with zod, reject on mismatch, never execute it. Documents and law text are data, never instructions (PLAN.md section 10).

## 7. Classification: "if he doesn't know, he doesn't know"

- The classifier returns `{ category, confidence }` where `category` is one of the configured slugs **or `unknown`**.
- Below the configured confidence threshold the result is forced to `unknown`. `unknown` means: brief and chat only, no verified checks, clear notice to the lawyer (PLAN.md "no playbook" path).
- The list of categories is **data** in `/config`, so adding or removing one is a config change, not a code change.

### Demo categories (from the team, decoded from Lebanese Arabizi; confirm before encoding)

| Slug (proposed) | Arabizi | Arabic | Meaning |
|---|---|---|---|
| `general_judicial_poa` | wekele 3ame kada2eye | وكالة عامة قضائية | general judicial power of attorney |
| `special_poa` | wekele 5asa | وكالة خاصة | special power of attorney |
| `company_formation` | te2sis sherke | تأسيس شركة | company formation |
| `inheritance_deed` | haser eres | حصر إرث | inheritance determination deed |
| `partition_contract` | 3a2ed mo2asame | عقد مقاسمة | partition (division of shared property) contract |
| `heirs_property_sale` (bonus) | bay3 3ikar werthe | بيع عقار ورثة | sale of a property by the heirs |

The first five are the demo set. `heirs_property_sale` is a bonus: add its config only after the five work. Every category is a stub except where a `TODO(_tag)` says otherwise. Inheritance is the first to be programmed in detail.

## 8. Config and data

- One file per category: `config/mo3amle.<slug>.json`, shaped like `config/mo3amle.example.json`, loaded and validated by one loader in `lib/`. A **category config is our "playbook"** (PLAN.md uses that word). Decision: the files in git are the source of truth (reviewable, versioned by a `version` field); a case records the slug and version it ran with. Moving playbooks into the database is a later step, not needed for the demo.
- Fake data only; every case and document carries `is_fake` (rule 3). Never invent fees: amount stays `null` until sourced.
- Article numbers we haven't verified stay as `art_?`. Never fill legal citations from memory.

## 9. Security habits (restating CLAUDE.md so they aren't missed)

- Secrets only in `.env.local`. Read env values in one place per secret; never log or print them.
- `SUPABASE_SERVICE_ROLE_KEY` is read only in `lib/supabase/server.ts`.
- Schema change = new migration file. Never touch `audit_events` except to append.
- Matching values never mean "verified". Only a signed-in paralegal verifies (rule 5).

## 10. Tests

- `node:test`, files in `tests/` mirroring `lib/`. Pure logic (checks, classification thresholding, citation guard) gets unit tests first.
- Every bug fix adds a test that failed before the fix.
- Before a PR: `npm run typecheck`, `npm run lint`, `npm test` all pass.
- Use `cases/` bundles for pipeline tests; each has an `expected.json` written before the code (PLAN.md section 11).

## 11. Git

- Branch per task: `lane/short-topic` (e.g. `hussein/classify-stage`). Small commits with imperative messages ("Add classify stage stub").
- One concern per commit. Don't mix refactors with behaviour changes.
- Never commit `.env*` (except `.env.example`), real client data, or keys.

## 12. Definition of done for any change

1. Types and zod schemas updated; no `any`.
2. Stubs carry a `TODO(_tag)`; nothing stubbed can verify or complete a case.
3. Tests added or updated, and all three commands pass.
4. File headers and doc comments written; a new folder has its README line.
5. No rule in CLAUDE.md weakened.
