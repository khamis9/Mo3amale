# Mo3amala: Barry, the AI paralegal

AlphaHack 2026 project. Barry takes a client file at a Lebanese law office (a *mo3amle*), reads the
documents, works out what kind of transaction it is, and prepares it for the lawyer. Nothing
irreversible happens without a signed-in human's approval; that lock lives in Postgres.

Read in this order: [CLAUDE.md](CLAUDE.md) (hard rules), [CONVENTIONS.md](CONVENTIONS.md) (how we write
code), [PLAN.md](PLAN.md) (the product plan, a working draft).

**All data is FAKE.** No real clients, documents or fees.

## Evaluating extraction on the FAKE cases

`cases/FAKE-0001` to `FAKE-0005` are five FAKE inheritance bundles (complete, missing document,
conflicting registry id, illegible date, embedded instructions), each with an `expected.json`
written before the code. `npm run eval:cases` validates them offline; `npm run eval:cases -- --live --paced`
runs the pipeline's real extract and check stages on them with the extract model from
`config/pipeline.json` (Groq free tier: needs `GROQ_API_KEY` and `GROQ_FREE_TIER_CONFIRMED=true`).

The extraction design came from a standalone Groq prototype, since folded into the pipeline.
Its measured live results are in [docs/evaluations/2026-11-14-groq-prototype.md](docs/evaluations/2026-11-14-groq-prototype.md);
plans for specialist models (OCR, embeddings, prompt guard) are in
[docs/plans/specialist-models.md](docs/plans/specialist-models.md).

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
| `npm test` | Everything, including the database lock tests (needs `SUPABASE_DB_URL`) |
| `npm run agent -- FAKE-0001` | Run Barry's pipeline on one case and print the summary |
| `npm run ask -- FAKE-0002 "What documents are missing?"` | Give Barry one request; he picks his tools and answers with checked citations |
| `npm run eval:cases` | Score extract + check on the FAKE bundles (offline by default, `--live` to call the model) |
| `npm run send -- <approval-id>` or `-- --all` | Release approved messages through the outbox (contacts no one yet) |
| `npm run playground` | Local page (127.0.0.1:4317) to run a FAKE case through every stage, approve and send |

## The pipeline

Every case goes through the same stages. The pipeline knows no transaction type; everything
category-specific is data in `config/`.

```
read ──► classify ──► extract ──► check ──► investigate ──► brief ──► draft
real      real         real        real      real            real      real
```

- **read**: one model call per document: kind, language, issue date, summary.
- **classify**: picks one of the categories in `config/pipeline.json`, or `unknown` when nothing
  clearly fits or confidence is below the threshold. With `unknown`, only `brief` runs after it.
- **extract**: copies the playbook's `output_form.fields` from each document whose kind a field
  lists, every value with a page and a verbatim quote. A playbook with no fields is a stub.
- **check**: generic checks from `lib/checks` (required documents, required fields, documents agree,
  real dates). No model call. Only an `active` playbook's checks can move a case; a `stub`
  playbook's checks are shown but never decisive. Passing means consistent, never verified.
- **investigate**: resolves a failed check when a playbook rule allows it (today: a spelling variant of a
  field whose `variant_anchors` all agree), and routes the rest to the client or the lawyer. No model call.
- **brief**: built by code from the checks (no model call): facts citing the document pages that
  showed them, one issue per failed check, and a rule only when the playbook's `legal_basis` links
  the check to a reviewed article in `config/legal-library.json` (empty until the lawyer supplies texts).
- **draft**: one client request from the playbook's template (`config/templates/`), listing what the
  client must supply, worded from playbook labels only. When the checks are decisive, the pipeline files
  it as a **pending** `send_message` approval (`request_approval`); nothing is ever sent without a human.
- **stubs** return `status: "stub"`, are tagged `TODO(_tag)` (`git grep "TODO(_"`), and can never
  mark a case verified or READY.
- Every run writes one `runs` row (model, tokens, cost, minutes) and one `stage_results` row per stage.

Code map: `lib/agent` (pipeline and stages), `lib/llm` (provider-agnostic model access; one Groq
adapter today), `lib/checks` (pure check functions), `lib/eval` (FAKE-case eval), `lib/config` (config
loading), `lib/supabase` (database access), `scripts/` (CLI).

## Add a category

1. Add its slug to `categories` in `config/pipeline.json`.
2. Create `config/mo3amle.<slug>.json` (copy an existing one).
3. Run `npm run test:unit`. No code change.

## Change the model

Edit `llm.tasks` (and `llm.pricing`) in `config/pipeline.json`. A new provider is one file in
`lib/llm/` implementing `LlmProvider`, registered in `lib/llm/providers.ts`.

## Lebanese-law RAG integration

The default workspace is Barry's companion workspace: start a matter by typing,
return to its conversation in history, and explore the source index alongside it.
Substantive conversation and source questions use a context-planning call followed
by one answer call; greetings skip planning. Explicit document
review/drafting uses the agent tools. The Deep work option lets you choose that
path explicitly. PNG/JPG attachments use the existing private upload flow.
Recorded steps and drafts are available in Working memory; this shows tool
activity rather than private model reasoning.

Transcripts and extracted facts are cached in append-only `stage_results` rows,
scoped to the case, document revision, model settings and preprocessing prompts.
This reuses the existing schema and grants. Reused quotes are checked again;
neither cache reuse nor a matching quotation establishes authenticity.

Barry's conversation/planning and agent decisions use Gemini 3.6 Flash with low
thinking effort. Document preprocessing still uses Groq Qwen; the model routes
live in `config/pipeline.json`. Set `GEMINI_API_KEY` in `.env.local`.
Gemini app subscriptions do not establish the API project's paid quota; verify
the project's tier in Google AI Studio. API billing is separate.

His `search_law` tool also queries the sibling `rag-lab` local E5 index. With
`RAG_RETRIEVAL_URL=http://127.0.0.1:4318/search` in `.env.local`, `npm run dev`
starts or reuses that sidecar automatically. `npm run dev:ui` starts only Next.js;
`npm run rag:serve` starts retrieval separately.
Run `npm run rag:check` to check retrieval, or `npm run rag:check -- --live` for
one FAKE in-memory agent run through the configured model.

Retrieved sources are research leads pending lawyer review; they never become
verified legal citations automatically. Setup, architecture, and test boundaries:
[RAG integration](docs/rag-integration.md).

## What is fake

- All cases, documents and people are synthetic and labeled FAKE.
- Five categories exist as stubs. Only `inheritance_deed` lists documents and fields, and those are
  FAKE prototype data, not confirmed legal requirements.
- Approved messages are released to the outbox only (no email or
  WhatsApp channel yet). The legal library is empty,
  so briefs carry no rules yet.
