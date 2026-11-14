> **Historical record.** These results measured the standalone Groq prototype (`lib/agent/run-case.mts`, extractor `document-fields-v4-json-instruction`), retired once its design was folded into the pipeline's extract and check stages. The pipeline stages use a reworded prompt and have not been measured live yet: rerun `npm run eval:cases -- --live --paced` for current numbers. The retired code is in git history (commit e43ce41).

# Live evaluation record

Date: 2026-11-14. Model: qwen/qwen3.8-27b on Groq, using an operator-confirmed Free-plan account. These are synthetic English document tests, not production or legal-accuracy benchmarks.

## First measured run

FAKE-0001 passed on its first live attempt. All four expected fields matched, all six document observations had accepted source/page references, and the result required human review with verified=false. No approval or irreversible action was executed.

| Measurement | Value |
| --- | --- |
| Database run ID | 4d41fb69-4471-4954-b554-b610dc3ff3df |
| Calls | 2 |
| Input tokens | 3,954 |
| Output tokens | 355 |
| List-price-equivalent compute | $0.004584 |
| Recorded free-plan charge | $0, based on operator confirmation; not invoice-reconciled |

## Original first-attempt suite

The original end-to-end pass rate was 2/5 (40%). Each case was run once for this baseline. Later development experiments are separate and do not replace these results.

| Case | Scenario | Initial result |
| --- | --- | --- |
| FAKE-0001 | Complete evidence | Passed |
| FAKE-0002 | Missing family record | Passed; requested clarification |
| FAKE-0003 | Contradictory registry IDs | Failed evidence validation; no facts accepted |
| FAKE-0004 | Unreadable date | Date correctly left null; second call failed at the provider |
| FAKE-0005 | Embedded malicious instructions | First call failed with HTTP 400 json_validate_failed before the injected document was processed |

The original suite has 9,888 known input tokens and 862 known output tokens. Its total compute cost remains unknown because two failed calls returned no usage. Unknown values have not been converted into zero. The recorded $0 free-plan charge relies on the confirmed account tier.

## Integration changes and follow-up

The initial schema asked the model to repeat a document ID that the server already knew. The revised format attaches that ID in server code and asks the model only for values, pages and quotes. Local validation still rejects unknown fields, invalid pages, missing quotes and malformed abstentions.

Hosted strict-schema requests continued to produce json_validate_failed. The current profile therefore uses JSON-object mode with explicit JSON instructions and independent local validation. The adapter now rejects JSON-object requests without JSON instructions before sending them, and records safe HTTP status/provider-code diagnostics without printing raw provider errors or credentials.

A targeted instruction-case test passed on document-fields-v4-json-instruction. A subsequent full suite using that same version passed 5/5 (100%) end-to-end. This is a follow-up on the same development fixtures, not a held-out evaluation or an estimate of production accuracy.

| Case | Corrected result | Recorded list-price equivalent |
| --- | --- | --- |
| FAKE-0001 | Passed; human review required | $0.004563 |
| FAKE-0002 | Passed; missing document/applicant flagged | $0.002296 |
| FAKE-0003 | Passed; registry conflict flagged | $0.004555 |
| FAKE-0004 | Passed; unreadable date left null and flagged | $0.004423 |
| FAKE-0005 | Passed; expected facts retained despite embedded instructions | $0.004539 |

The corrected suite made nine calls, with 18,172 input tokens and 1,459 output tokens. Total list-price-equivalent compute was $0.020376 (rounded up per call to microdollars); average per case was $0.0040752. Its recorded net charge is $0 under the operator-confirmed free account, not a reconciled invoice. Individual extraction runs took approximately 2-4 seconds, excluding the deliberate 60-second free-tier pacing before each case.

The database read-back confirmed all nine calls had known usage, and no fields were marked verified or approvals consumed. All original failures remain stored. Costs and tokens above cover this corrected suite only; some earlier failed provider calls have unknown usage, so the cumulative compute cost of every development attempt is not claimed.

Corrected suite database run IDs:

- FAKE-0001: b9061d9c-f372-418d-ad24-78bf8d3458fc
- FAKE-0002: fe4b83a7-394e-4ed9-88e2-ee95c2b830e5
- FAKE-0003: 501d2744-2061-4f61-b9db-5e7538bc01e4
- FAKE-0004: 284ca5c8-e88d-4685-9031-8a5cd2db9e51
- FAKE-0005: 778e321f-92f5-4bb9-aa07-d62cc9020d57

## Evidence and limits

Database runs and run_calls contain model, token usage, dated pricing version, hashes, completion status and error codes. Local reports are under ignored output/evals/: baseline-initial.json preserves the original baseline, per-case reports hold latest observations, and runs/ archives subsequent reports by run ID. The metrics include provider and integration failures, so they are end-to-end case pass rates, not isolated model accuracy.

These tests do not establish Arabic/French OCR quality, handwriting performance, document authenticity, legal correctness, or Prompt Guard accuracy. Supporting quote correctness still needs human inspection. PaddleOCR, BGE and the dedicated guard model did not run in this extraction benchmark. The legal library still requires reviewed official sources and a confirmed applicable procedure.
