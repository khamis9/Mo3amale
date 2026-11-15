# rag-lab integration

The supplied `../rag-lab` project is a retrieval system around Groq's
`qwen/qwen3.8-27b`, with local E5 and challenger Qwen embeddings. It does not expose
a self-hosted chat-completions endpoint. Barry therefore uses the existing Groq
adapter for `agent` and `qa`, and a separate read-only service for retrieval.
Document reading and extraction keep their existing Qwen route; Prompt Guard
keeps its dedicated classifier. Model IDs and prices remain in `config/pipeline.json`.

## Start locally

1. Keep the lab's existing dependencies, cached E5 model and completed search/vector
   indexes in place. This integration never downloads weights or rebuilds the corpus.
2. Set `RAG_RETRIEVAL_URL=http://127.0.0.1:4318/search` in `.env.local`.
   `RAG_LAB_DIR` optionally overrides the default sibling `../rag-lab` location.
   Existing Groq credentials and the free-tier confirmation are used only by the
   app's Groq adapter. The retrieval service reads no lab credentials.
3. In one terminal, run `npm run rag:serve`; in another, run `npm run dev`.
   The service binds only to `127.0.0.1:4318`, rejects browser origins and unknown
   Host headers, and exposes `GET /health` and `POST /search` with `{ "query": "..." }`.
4. Use Barry's office or staff Q&A to ask a legal research question in Arabic, or
   run `npm run ask -- FAKE-0001 "Search the law for this FAKE matter"`.

`npm run rag:serve -- --lexical` explicitly selects retrieval without embeddings.
Normal startup requires the completed E5 vector index and cached model; it never
silently substitutes lexical search. The lab's query expansion, related-source
selection and context packing are reused directly. Only compact excerpts and
source metadata pass back to Barry; the corpus stays outside the Next.js bundle.

## Review and failure behavior

`search_law` returns `articles` from the reviewed office library and, separately,
`research_candidates` with `verified: false` and `review_required: true`. Titles,
URLs, scope, provenance, effective-state indicators, excerpt and amendment warnings
are retained. Candidate text and article IDs stay outside the model's discovery
response. If Barry nevertheless cites a retrieved candidate as an article, code
requires a corrected answer within the existing step budget. Repealed candidates
are excluded. Being indexed or marked in force
does not establish lawyer review. Barry can identify these leads for review;
legal requirements and verified citations still require reviewed office articles.
The legal library and approval gates are not changed.

If configured retrieval is down, its status is `unavailable` with an explicit error;
Barry must not report an outage as a successful search with no matches. Without
`RAG_RETRIEVAL_URL`, optional retrieval is disabled and office-library search still
works. Queries are sent to the loopback service, not case files or credentials.
As before, the app's model provider receives the question and selected tool context.

Groq calls allow at most ten seconds of cumulative automatic token-budget pacing
and HTTP 429 retry waiting per call. A longer provider queue returns an explicit
rate-limit error, including the suggested retry delay. Rate-limited document tools
stop the run instead of asking Barry to retry them. Text requests have a 30-second
network timeout; scanned-document requests retain their 120-second timeout. These
are per-call limits, not a promise that a multi-document run finishes in ten seconds.

This is a local development integration. A hosted deployment needs the retrieval
service alongside the app and provisioned lab data/models; a sibling directory on
this computer does not become available on a deployment automatically.

## Check the connection before benchmarking

```powershell
npm run rag:check
npm run rag:check -- --live
npm run rag:check -- --live --work
```

The first checks actual retrieval without generation. Live mode runs Barry's
production Q&A model (or the demo's work mode with `--work`), real research tool and local service on an in-memory FAKE
case, requires the model to call research and finish, and confirms that no retrieved
citation is attached to a discovery-only response, with no tool-input correction needed.
It records tokens and estimated model cost through the
same agent meter. No Supabase rows, uploads, approvals or outgoing messages are
created. Reports are separate ignored files under `output/evals/rag-*-smoke.json`.
These are connection checks, not an accuracy benchmark or a fine-tuning run.

Unit tests cover source validation, endpoint restrictions, outages, propagation
through the agent tool loop, repealed-source filtering and citation non-verification.
Database tests still require `SUPABASE_DB_URL`; this integration adds no migrations.
