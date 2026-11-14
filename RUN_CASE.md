# First free-tier case run

The initial implementation is extraction-only. It can read FAKE PNG document pages with Qwen3.8-27B, validate configured fields, preserve cross-document conflicts, and persist usage and result records in Supabase. Each call reads one document, whose ID the server attaches to the extracted observations. The live profile uses JSON-object mode plus independent local validation: strict-schema mode produced provider json_validate_failed errors. It does not approve actions, verify authenticity, determine inheritance shares, or produce a legal opinion.

## What is implemented

- Five visibly FAKE raster bundles under cases/FAKE-0001 through FAKE-0005, each with manifest.json and expected.json. They test a complete case, a missing document, contradictory identifiers, an unreadable date, and document instructions attempting to bypass the workflow.
- Generic extraction configuration in config/mo3amle.inheritance-fake.json. Required flags are prototype evaluation requirements, not verified legal requirements.
- runCase in lib/agent/run-case.mts, plus a Supabase persistence adapter. The CLI is for an authorized operator; it is not an HTTP endpoint. Builder 2 must add signed-in user authorization before calling this from the UI.
- Per-call logging and null handling for unknown usage/cost. The telemetry migration is applied to the connected Mo3amale Supabase project. Service-role write/update permissions were tested in a transaction and rolled back. Local filenames match hosted migration versions, including the previously missing stage_results migration.
- Offline fixture validation and live expected-label evaluation. Expected labels and manual transcripts never go to the model.
- Human-reviewed legal-source filtering and citation-reference checks. The legal library is intentionally empty until the applicable procedure and official sources are reviewed.

These first fixtures are English synthetic pages. They do not establish Arabic/French OCR performance, handwriting performance, document authenticity detection or production accuracy. Add representative multilingual scans and held-out examples before choosing a production route.

## Models in a mature case flow

Full specialist path: PaddleOCR reads pages -> Prompt Guard screens the resulting text -> Qwen extracts fields -> code checks evidence and contradictions -> BGE retrieves reviewed legal passages (optionally reranked) -> Qwen drafts a cited brief -> a paralegal verifies and approves -> existing database approval functions execute the exact approved actions.

Direct visual path: Qwen reads pages -> code checks extracted fields -> paralegal review. The first benchmark uses this smaller path to isolate extraction quality and cost. It does not claim to run Prompt Guard, PaddleOCR or BGE. External-source text must be screened before being reused in later tool-enabled stages.

PaddleOCR hosting, Prompt Guard's exact tokenizer/deployment and BGE embedding deployment are not yet connected. They remain independent services with different request contracts, not extra chat calls. Commercial or dedicated GPU services are not automatically provisioned, and no paid fallback exists.

## Free hosting and local configuration

Groq currently documents Qwen3.8-27B vision/structured-output support and a free plan. Account eligibility, limits and availability still need a live check. This is not the same model version as Qwen3-VL-8B or Qwen3-32B from the earlier shortlist. Hugging Face's current pricing page says free accounts must purchase inference credits; do not assume a model's Hub listing provides free API access.

A gitignored .env.local template is already present. Fill these values locally; never paste secrets in chat:

```dotenv
GROQ_API_KEY=<your Groq key>
NEXT_PUBLIC_SUPABASE_URL=https://xinzbmapyxwfmsgxirig.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<server-only key from your Supabase project>
GROQ_FREE_TIER_CONFIRMED=true
INFERENCE_ALLOW_NETWORK=true
```

Set the two true flags only after confirming that the key belongs to a Groq FREE-plan account. The API does not provide this code with an authoritative billing-tier check. A stale or incorrect account confirmation cannot guarantee zero charges; do not enable live calls on an upgraded/billed account. No card or paid upgrade is needed for our intended free-plan test. Secrets are read exclusively on the server; the service-role key stays in lib/supabase/server.ts.

## Commands

```powershell
npm run inference:check
npm run eval:cases -- --offline
npm run test:inference
npm run test:agent
npm run inference:probe
npm run eval:cases -- FAKE-0001 --live
npm run eval:cases -- --live --paced
npm run eval:summary
```

The first two commands do not make model calls. inference:probe checks authenticated model-list and database access without calling inference. Live commands need the configured key, free-account confirmation, network switch and database credentials. They log a run before inference, then log each call before sending it. Logging failure prevents further model requests. No API keys or document images are printed.

Once FAKE-0001 succeeds, evaluate more cases with the same command and another reference, or omit the reference to request all five. --paced waits 60 seconds before each case for the free-plan test. Free-plan limits can still stop a batch; the code does not retry or switch providers. A stopped/incomplete batch reports skipped cases and no full-suite pass rate. eval:summary refuses to mix different extractor versions.

Reports go to ignored output/evals/latest-offline.json or latest-live.json, with per-case reports and archived reports indexed by database run ID. The original first-attempt baseline is preserved in baseline-initial.json. Offline validation leaves modelPassRate=null; it is not a model score. Live grading checks fields, missing/conflict flags, required human review and known usage. It does not prove that supporting quotes are correct or that a legal claim is valid.

## Cost interpretation

Each completed call records provider-reported tokens and a dated list-price-equivalent calculation. Groq's documented Qwen rates checked on 2026-11-14 are $0.80/million input tokens and $4.00/million output tokens. This gross equivalent is useful for comparisons, not a reconciled invoice. netCostUsd=0 relies on operator confirmation of a free account. Unknown usage yields null gross cost and stops the run; it never masquerades as a zero-cost success.

Sources checked 2026-11-14:

- https://console.groq.com/docs/rate-limits
- https://console.groq.com/docs/vision
- https://console.groq.com/docs/structured-outputs
- https://console.groq.com/docs/models
- https://huggingface.co/docs/inference-providers/pricing
