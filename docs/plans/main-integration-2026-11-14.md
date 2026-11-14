# Main integration, 2026-11-14

The integration branch combines the upstream five-category pipeline with the committed Groq inheritance extraction benchmark. Original backend work is preserved at backup/backend-overhaul-e43ce41, and a verified complete Git bundle is under the ignored .local-backups directory.

The root PLAN.md retains upstream's complete five-category product scope. The earlier extraction plan is preserved in docs/plans/inheritance-evaluation.md; EVALUATION.md retains the initial 40% and corrected 100% synthetic-case evaluation records.

The two entry points are intentionally preserved rather than silently replacing one implementation with the other:

- lib/agent/run-case.ts and npm run agent: upstream's database-document read/classify pipeline with typed later-stage stubs. Its config/pipeline.json currently selects Anthropic. Do not run it expecting the Groq free-tier configuration.
- lib/agent/run-case.mts and npm run demo:case / eval:cases: the measured Groq free-tier extraction prototype using the local FAKE bundles, explicit confirmation switches, and per-call telemetry. All imports use explicit extensions, so these entry points remain distinct.

No paid inference or database migration is required to merge the code. Existing .env.local and ignored evaluation/demo outputs remain local. Migration 20261114010000_stage_results.sql uses the upstream canonical definition of the already-applied table; the later run_telemetry migration remains present and is not replayed against the hosted project during this merge.

The next architectural integration can connect the measured extractor to the upstream stage/provider interfaces. That is a separate behavior change and is not required to preserve either working implementation.

Validation: 73 upstream unit tests, 15 inference tests and 11 extraction/legal-library tests passed (99 total), as did TypeScript, ESLint, offline validation of all five bundles, and the production Next.js build. The production build required network access for its existing Google Fonts. PostgreSQL transaction tests were not run because SUPABASE_DB_URL is not configured; the merge did not modify the hosted database or make model calls. The existing local keys and ignored run reports were retained.
