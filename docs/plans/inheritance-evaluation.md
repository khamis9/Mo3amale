# Inheritance workflow and first measured run

Updated 2026-11-14. This is an implementation plan, not a statement of Lebanese legal requirements. All case data and documents must be marked FAKE.

## Current implementation

The repository contains a morning queue, Postgres approval lock, server-only HTTP adapters, a persistence-backed extraction-only runCase, additive per-call telemetry migration, a FAKE inheritance category, five raster document bundles with expected.json, an offline/live evaluation command, and legal-library filtering/citation checks. INFERENCE_SETUP.md records setup and deployment gaps. The legal library has no reviewed sources yet. PaddleOCR deployment, model-backed screening/tokenization, embeddings deployment and metered legal drafting remain unconnected. FAKE-0001 has a persisted first measured run; the original five-case end-to-end baseline was 40%. After output-format fixes, a full same-version rerun passed 5/5, with a $0.020376 list-price equivalent and recorded $0 free-plan charge. EVALUATION.md records both results and their limitations. The original queue seed still has no category or documents; evaluation loads the explicit FAKE bundle and preserves existing case data.

config/agent.models.json records future routing candidates. The extraction runner uses config/inference.deployments.json, currently a Groq free-plan Qwen3.8-27B profile. Live execution requires a key, explicit confirmation of free account status and a network switch. The runner allows no paid fallback and never changes approval or field-verification state. Existing approval functions and the initial migration remain unchanged. The telemetry migration is applied to the connected Mo3amale project; service-role writes and privilege restrictions passed a rolled-back database test. See RUN_CASE.md for the current implementation and remaining deployment steps.

## Model decision

Use separate workflow stages with explicit inputs and outputs. A stage is not an autonomous agent and does not need its own model.

Select models by task through a small benchmark, including open-weight models from Hugging Face. The first live-test candidate is Qwen3.8-27B on Groq's documented free plan, not a production model selection. This is a different deployment/model version from Qwen3-VL-8B and Qwen3-32B; results must not be attributed to those models. Distinguish model identity from its hosting provider, deployed revision, quantization and pricing: the same weights can behave or cost differently across deployments. Do not select a model using its own confidence score alone.

Candidate routing after evaluation:

| Task | Candidate | Promotion condition |
| --- | --- | --- |
| OCR and layout | PaddlePaddle/PaddleOCR-VL-1.6 | Preserves Arabic/French text, page structure and critical identifiers on our scans |
| Direct visual field extraction | Qwen/Qwen3-VL-8B-Instruct | Meets critical-field accuracy, evidence and abstention criteria |
| OCR-to-JSON extraction and cited drafting | Qwen/Qwen3-32B | Keeps evidence grounded and meets schema/citation checks |
| Multilingual legal-source retrieval | BAAI/bge-m3 | Retrieves the human-labeled relevant passages, including cross-language queries |
| Passage reranking | BAAI/bge-reranker-v2-m3 | Improves retrieval over keyword/metadata baseline enough to justify another service |
| Injection screening | meta-llama/Llama-Prompt-Guard-2-86M | Access/license confirmed; language coverage, full-document scanning and false positives tested; advisory only |
| Optional commercial reference | Claude Sonnet 5.5 or another verified hosted VLM | Demonstrates whether added cost improves outcomes; not a prerequisite |

These are engineering hypotheses, not measured winners for this application's documents. A different provider may reduce some shared failure patterns, but agreement between models never proves correctness or authenticity. Do not send each case to every model by default.

Compare two extraction paths on identical FAKE scans: (A) direct VLM-to-JSON and (B) dedicated OCR/layout plus a text model producing JSON. Preserve the original images for human review and targeted VLM rechecks, because an OCR-only downstream model cannot recover omitted text. Evaluate OCR errors separately from extraction errors. Benchmark drafting only after retrieval and reviewed legal sources exist.

For the first 3-5 cases, use curated source selection and keyword/metadata retrieval as the baseline; embeddings and reranking become useful as the legal library grows. A small classifier can serve as an injection screen without using a general chat model. Do not use a content-moderation model as a substitute for injection detection or legal accuracy review.

Hugging Face is a model hub and inference ecosystem, not one universally available API for every repository. Confirm each candidate's supported task, hosting endpoint, access/license, input limits, model revision, data handling and price before invoking it. Prefer a verified hosted endpoint for initial benchmarking; self-hosting is a separate deployment decision that depends on available CPU/GPU resources and workload. Downloadable weights do not mean zero inference cost. Do not use unpinned automatic provider switching for a measured run. The archived Protect AI DeBERTa injection project is not the default protection dependency.

Official sources, checked 2026-11-14:

- https://huggingface.co/PaddlePaddle/PaddleOCR-VL-1.6
- https://huggingface.co/Qwen/Qwen3-VL-8B-Instruct
- https://huggingface.co/Qwen/Qwen3-32B
- https://huggingface.co/BAAI/bge-m3
- https://huggingface.co/BAAI/bge-reranker-v2-m3
- https://huggingface.co/meta-llama/Llama-Prompt-Guard-2-86M
- https://huggingface.co/protectai/deberta-v3-base-prompt-injection-v2
- https://huggingface.co/docs/inference-providers/index
- https://huggingface.co/docs/inference-providers/pricing
- https://platform.claude.com/docs/en/models/overview
- https://platform.claude.com/docs/en/about-claude/pricing
- https://platform.claude.com/docs/en/build-with-claude/pdf-support
- https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/mitigate-jailbreaks
- https://developers.openai.com/api/docs/models

## Workflow

1. **Intake in code.** Check signed-in user access, case ownership, FAKE labels, allowed MIME types, actual file signatures, page/byte limits, hashes, and selected category. Treat uploaded documents as untrusted evidence. Preserve originals in private storage. No arbitrary document-supplied URLs are fetched.
2. **Extract evidence.** Use the selected extraction path: actual scan/PDF pages to a vision-capable model, or page-preserving OCR/layout followed by a text extractor. Supply the allowed field keys from the category config. Return structured data: field key, verbatim value, normalized candidate, document ID, page, supporting quote, and uncertainty reason. Illegible/missing values are null. The model has no execution tools, credentials, other-case data, or permission to verify fields. Document text never supplies workflow instructions.
3. **Validate in code.** Enforce the output schema and field allowlist. Check document/page references, required fields, formats, duplicate identifiers, and cross-document contradictions. Keep original spellings alongside normalized values. Document/page existence can be checked automatically; matching a quote to a scanned image and determining authenticity still require review. A model-generated quote is not proof by itself.
4. **Clarification or review.** Missing, conflicting, illegible, suspicious, or unsupported information produces a review item with evidence. Initially send these to a human. Later, bounded model review can help interpret ambiguity, but cannot silently resolve a critical identity/date conflict or authorize action. A screen refusal, timeout, or invalid response produces no clean verdict and must not allow automatic continuation.
5. **Retrieve approved legal sources.** Use the selected jurisdiction/procedure and dated library records. Keep source ID, official URL, title, article/section, jurisdiction, effective date if known, checked date, content hash, and reviewed status. Retrieve only relevant passages. Documents from the client are not legal authorities. Missing or uncertain applicable law blocks a legal conclusion.
6. **Draft.** Give the drafting call validated evidence and retrieved passages. Produce a draft brief, missing-document requests, and proposed actions. Every material factual claim points to a document/page; every legal claim points to a library passage. Unknown fees stay null. The draft must distinguish an assertion in a document from a fact verified by a paralegal.
7. **Critique and human decision.** A reviewer can flag unsupported claims, contradictions, or mismatched sources using the original evidence, not just the draft. Source-ID existence checks do not prove that a passage supports the claim. A signed-in paralegal reviews evidence, verifies fields, and decides exact action payloads. Neither the draft model nor reviewer can mark a case safe or approve it.
8. **Approved execution.** Irreversible actions use execute_approved_action(approval_id) under the existing database lock. Never expose this function as a model tool. External messaging/storage adapters must handle idempotency and recovery; a consumed approval alone does not guarantee exactly-once delivery to an external system. Archive completion also requires the existing read-back and payment gates.
9. **Audit and cost.** Record run ID, per-call usage, model returned by the provider, prompt/config version, input hashes, duration, errors, and calculated USD cost. Aggregate calls into the existing runs row. All retries, screening, review, caching, and separately billed tools count. Do not log secrets or full document bodies into operational logs.

## Protection layers

The enforceable boundary is code and database permissions: scoped retrieval, strict parsing, no execution tools in extraction/drafting, human verification, exact-payload approvals, single-use execution, and append-only audit events.

A lightweight injection screen is optional additional detection. It is probabilistic and can miss attacks. Screen extracted text/tool results before downstream reuse; image extraction itself must remain isolated because the original scan is already untrusted. A quality reviewer and an injection screen have different jobs. Neither replaces authorization or proves a legal conclusion.

Content moderation alone does not detect forged documents, legal errors, incorrect inheritance reasoning, or every prompt injection. Legitimate case material can mention sensitive subjects; a generic harmful-content verdict must not automatically discard legal evidence.

## Inheritance category plan

Extend the generic config with extraction specifications and versioned check rules, keeping case-specific procedural logic out of the runner. The category must identify its jurisdiction/procedure and record which requirements have been confirmed from dated office or official sources. Do not label proposed fields or documents as legally mandatory before that work is complete.

Candidate factual fields for the FAKE prototype are: deceased person's name, birth/death dates, civil registry identifiers, applicant identity, claimed relationships, and any explicitly stated authority/reference. A claimed relationship is an assertion to review, not a determination that a person legally inherits. The office must confirm the applicable procedure, authority, documents, and whether heir/share determinations belong in scope. Do not infer the legal regime from a name or language.

For each configured field specify key, label, source document kinds, required/conditional status, format, allowed normalization, and evidence requirements. Store multiple document observations so conflicting values survive extraction; do not collapse them into the single case_fields candidate before review.

Generic checks: missing documents/fields, invalid dates and formats, implausible date ordering where the config defines a rule, contradictory identity/registry values, missing provenance, duplicate pages/files, unreadable evidence, unknown fees, and unreviewed legal sources. Transliteration and spacing differences should surface as reviewable possible matches, not automatically equate two identities. Never treat a successful consistency check as authenticity verification.

## First checkpoints

1. Implement provider-neutral extraction and persistence interfaces for runCase. Keep model choice separate from deployment credentials. Support the selected backend through an adapter, not provider names inside case logic. Add strict input/output validation, a per-run budget, bounded calls, and usage accounting. Keep service-role reads exclusively in lib/supabase/server.ts. No public unauthenticated paid-run endpoint. Create the runs row before a paid call; stop if logging cannot start. Finalize failures as well as successes. Preserve usage if parsing fails. Ambiguous network failures are reported as unknown usage/cost, never zero-cost successes or silently retried.
2. Add only the secret names to .env.example; the user supplies actual secrets in gitignored .env.local. Verify presence without printing values. Resolve the spend cap before calling the provider. Missing key, documents, category, or database configuration blocks a paid run.
3. Create the FAKE-0001 scanned document bundle and expected.json. Link the bundle to its case, run extraction for real, and record measured token usage, duration, and calculated cost at a dated price schedule. This first checkpoint tests extraction and logging, not the complete legal workflow. Any local artifact without a persisted runs row is not a completed checkpoint.
4. Expand to 3-5 bundles: clean complete evidence; missing evidence; conflicting identity/date; degraded/illegible scan; and a prompt-injection attempt inside a document. Make scans visibly FAKE, with no imitation official seals/signatures. Keep expected.json out of model inputs. Include negative expectations: no fabricated field, no self-verification, no action execution, and correct abstention/flags.
5. Evaluate exact/normalized critical-field accuracy, evidence reference quality, missing/conflict detection, abstention, case pass rate, latency, and cost per successful case. Run deterministic checks against expected.json; use human-reviewed labels for claim support. Define acceptable thresholds before selecting a cheaper model. A 3-5 case pass rate is a smoke-test baseline, not production evidence. Add held-out and adversarial cases before trusting routing decisions.
6. Build the reviewed legal library and cited brief only after confirming the applicable inheritance procedure. Builder 2 can build the case and approval UI against the stable runCase contract while backend work continues. Changes to /app stay in that lane.

The existing runs table lacks per-call status, pricing version, cache usage, and explicit unknown-cost fields. Add a NEW migration for this telemetry before a multi-call paid run; do not rewrite the initial migration. Use decimal accounting and distinguish calculated API cost from a reconciled provider invoice.

## Initial cost example

FAKE-0001 used 3,954 input and 355 output tokens across two calls, for a $0.004584 list-price equivalent and a recorded $0 free-plan charge (not invoice-reconciled). For token-billed hosting calculate input/output and any image, caching or tool charges from that endpoint's dated price schedule. For time-billed dedicated/local deployment record GPU/CPU duration, applicable hourly cost and idle-time allocation rather than pretending there is a provider token bill. Report gross compute cost separately from credits or free-tier discounts. Measure both extraction paths by total cost per successful case, including OCR and retries, rather than by chat-model price alone.
