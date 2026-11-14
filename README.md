# Mo3amala: Barry, the AI paralegal

AlphaHack 2026 project. Barry takes a client file at a Lebanese law office (a *mo3amle*), reads the
documents, works out what kind of transaction it is, and prepares it for the lawyer. Nothing
irreversible happens without a signed-in human's approval; that lock lives in Postgres.

Read in this order: [CLAUDE.md](CLAUDE.md) (hard rules), [CONVENTIONS.md](CONVENTIONS.md) (how we write
code), [PLAN.md](PLAN.md) (the product plan, a working draft).

**All data is FAKE.** No real clients, documents or fees.

## Measured Groq extraction demo

The free-tier document extraction prototype is preserved alongside the pipeline below.
Run `npm run demo:case -- FAKE-0003` to show a live FAKE registry-conflict case, or
`npm run eval:cases -- --offline` to validate the five local bundles without model calls.
Its measured results are in [EVALUATION.md](EVALUATION.md), and setup is in
[RUN_CASE.md](RUN_CASE.md). It uses `lib/agent/run-case.mts` and
`config/inference.deployments.json`; the upstream pipeline uses `lib/agent/run-case.ts`
and `config/pipeline.json`. The latter currently selects Anthropic, so use the demo
command for the confirmed Groq free-tier flow.

The earlier extraction implementation plan is preserved in
[docs/plans/inheritance-evaluation.md](docs/plans/inheritance-evaluation.md).

## Setup

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill in each variable (names only are listed there).
   `.env.local` is gitignored. Never commit or print its values.
3. Apply the migrations in `supabase/migrations/` **in filename order** to your Supabase project
   (SQL editor, or `psql "$SUPABASE_DB_URL" -f <file>`), then run `supabase/seed.sql`.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the workspace UI |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `npm run test:unit` | Fast unit tests, no database or API key needed |
| `npm run test:inference` | Groq/HTTP adapter and evidence-validation tests, no external calls |
| `npm run test:agent` | Extraction runner and legal-library prototype tests, no external calls |
| `npm test` | Everything, including the database lock tests (needs `SUPABASE_DB_URL`) |
| `npm run agent -- FAKE-0001` | Run Barry's pipeline on one case and print the summary |

## The pipeline

Every case goes through the same stages. The pipeline knows no transaction type; everything
category-specific is data in `config/`.

```
read ──► classify ──► extract ──► check ──► investigate ──► brief ──► draft
real      real         stub        stub      stub            stub      stub
```

- **read**: one model call per document: kind, language, issue date, summary.
- **classify**: picks one of the categories in `config/pipeline.json`, or `unknown` when nothing
  clearly fits or confidence is below the threshold. With `unknown`, only `brief` runs after it.
- **stubs** return `status: "stub"`, are tagged `TODO(_tag)` (`git grep "TODO(_"`), and can never
  mark a case verified or READY.
- Every run writes one `runs` row (model, tokens, cost, minutes) and one `stage_results` row per stage.

Code map: `lib/agent` (pipeline and stages), `lib/llm` (provider-agnostic model access; Anthropic is
one adapter), `lib/config` (config loading), `lib/supabase` (database access), `scripts/` (CLI).

## Add a category

1. Add its slug to `categories` in `config/pipeline.json`.
2. Create `config/mo3amle.<slug>.json` (copy an existing one).
3. Run `npm run test:unit`. No code change.

## Change the model

Edit `llm.tasks` (and `llm.pricing`) in `config/pipeline.json`. A new provider is one file in
`lib/llm/` implementing `LlmProvider`, registered in `lib/agent/run-case.ts`.

## What is fake

- All cases, documents and people are synthetic and labeled FAKE.
- Five categories exist as stubs; their document lists and rules are not filled in yet.
- Extraction, checks, investigation, the cited brief and drafts are stubs in the upstream pipeline; the separate Groq extraction prototype above has real field extraction and consistency checks.
