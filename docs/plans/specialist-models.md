> **Planning notes, partly historical.** The HTTP adapters described here (`createChatClient`, `createEmbeddingClient`, `createGuardClient`, `parseExtraction` in `lib/tools/inference.mts`) were retired with the Groq prototype; recover them from git history (commit e43ce41) if a specialist stage is built. Extraction now runs through `lib/llm/groq.ts` and the pipeline's extract stage. The deployment gaps and model notes below still apply.

# Hosted model implementation

The extraction-only runner and first free-plan profile are now implemented. Follow RUN_CASE.md for current commands and configuration. This document describes alternative hosted adapters and specialist deployment gaps. No paid call runs during discovery or tests. Model outputs are unverified proposals.

## Deployment snapshot

Public Hugging Face inferenceProviderMapping checked on 2026-11-14 using `npm run models:discover`:

| Model | Metadata result | Remaining deployment check |
| --- | --- | --- |
| Qwen/Qwen3-VL-8B-Instruct | featherless-ai live; novita error | Confirm image input and structured output support with the host; a conversational listing alone is insufficient |
| Qwen/Qwen3-32B | deepinfra and featherless-ai live; novita and groq error | Confirm strict JSON schema support and current rates |
| BAAI/bge-m3 | hf-inference live, **sentence-similarity** task | This does not establish feature-extraction support; verify an embedding endpoint or deploy a dedicated one |
| meta-llama/Llama-Prompt-Guard-2-86M | hf-inference live, text-classification | User must obtain gated model access; confirm labels and exact tokenizer revision |
| PaddlePaddle/PaddleOCR-VL-1.6 | no provider mapping returned | Requires a dedicated managed OCR service/endpoint or another explicitly selected OCR backend |

Metadata is not a live inference test, account access guarantee, price quote, or service-level agreement. Rerun discovery before choosing an endpoint. Provider status can change. No models are downloaded by this command.

## Start with one extraction path

1. Create a Hugging Face token with Inference Providers permission and put it in gitignored .env.local as HF_TOKEN. Obtain separate model access where required. Never send the token in chat.
2. Select a host whose endpoint supports the task. For Qwen use a full HTTPS chat-completions URL (HF router: https://router.huggingface.co/v1/chat/completions) and a provider-pinned model ID, such as Qwen/Qwen3-32B:deepinfra after confirming access and pricing. For a direct dedicated host, use its documented URL, credential and deployed model name; an HF token is not interchangeable with another provider's token.
3. createConfiguredChatClient reads INFERENCE_CHAT_ENDPOINT and INFERENCE_CHAT_MODEL on the server. It uses HF_TOKEN only for the HF router; other hosts require INFERENCE_API_KEY. createChatClient supports text and inline PNG/JPEG images, output limits, optional strict JSON schemas, timeout, no redirects and no automatic retries. It returns the model's actual usage separately from content. Read usage before attempting extraction parsing. Reject truncation/refusal for extraction, but retain their cost. Missing usage is unknown, never zero. Only send images loaded and validated by trusted server code. The adapter's data-URL check does not replace file signature/size validation.
4. parseExtraction validates configured field keys, explicit null abstentions, document/page provenance and rejects extra properties such as verified=true. It checks reference structure, not whether a quote is visually correct. Model-host schema enforcement is not sufficient.
5. The operator CLI now connects runCase to FAKE document validation and persisted runs/per-call accounting with an explicitly confirmed free-plan profile. UI authorization is still required before exposing the runner through an HTTP route. Paid profiles remain unsupported. No SDK package or model weights are required by these HTTP adapters.

## Add specialist stages

**PaddleOCR:** use the official full PaddleOCRVL pipeline (pipeline_version="v1.6") in a dedicated Python container/managed GPU service. It performs page-level layout processing in addition to recognition. Return a normalized list of document ID, page, text, optional bounding boxes and processing cost. The model card explicitly distinguishes the full pipeline from element-level recognition. This Python deployment is not included in the current TypeScript adapters. Keep its URL and credentials server-only. Uploaded documents must be bytes/files, not caller-supplied fetch URLs.

**BGE-M3:** createEmbeddingClient accepts a verified HF feature-extraction-compatible endpoint returning one pooled vector per input text. It rejects token-level tensors or inconsistent dimensions. Do not point it at a sentence-similarity-only endpoint. Use the same deployed revision and embedding dimension for indexing and querying; retain source metadata and reviewed status. Start with keyword/metadata retrieval while the legal library is small. Reranking is a later optional deployment.

**Prompt Guard 2:** createGuardClient calls an HF text-classification-compatible endpoint. Supply a chunkText implementation using the deployed model's exact tokenizer, with overlapping windows that fit the 512-token limit including special tokens. It must cover the complete text and return complete=false if any content was omitted. Character splitting or truncation is not an acceptable production substitute. Verify the deployed model's benign/malicious label names explicitly; no guessing LABEL_0 mappings. The client scores every chunk and treats incomplete coverage, unknown labels and endpoint failures as errors, not a clean result. Thresholds and Arabic/French performance need evaluation. Tokenizer loading/chunking is not yet implemented. The screen cannot approve actions or establish legal accuracy.

**Drafting:** reuse createChatClient with Qwen3-32B once extraction and reviewed source retrieval pass. Feed evidence and retrieved passages, not expected.json. Do not treat model training knowledge as the legal library.

## Verification and next checkpoint

Run `npm run test:inference` for mocked HTTP and validation tests; it uses no credentials or external calls. Run `npm run typecheck` and `npm run lint` for the project checks. Existing `npm test` remains the Postgres approval-lock suite and needs SUPABASE_DB_URL.

Before a real run: confirm endpoint capabilities, dated prices and a spend cap; add the FAKE scan bundle/category; implement persistence-backed runCase and unknown-cost telemetry; then run the same bundle through direct-vision and OCR-plus-text paths. Report critical-field accuracy, missing/conflict detection, latency, and total gross cost per successful case. Credits are reported separately from compute cost.

Sources:

- https://huggingface.co/docs/inference-providers/tasks/chat-completion
- https://huggingface.co/docs/inference-providers/tasks/feature-extraction
- https://huggingface.co/docs/inference-providers/tasks/text-classification
- https://huggingface.co/PaddlePaddle/PaddleOCR-VL-1.6
- https://dev.meta.ai/llama/docs/model-cards-and-prompt-formats/prompt-guard
