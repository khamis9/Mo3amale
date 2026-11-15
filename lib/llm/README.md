Provider-agnostic LLM layer. Only adapters talk to a provider; everything else uses LlmClient.

- types.ts: the contract (LlmProvider gets a ModelCall: model, max output tokens, temperature, thinking).
- client.ts: routes each task to the provider/model in config/pipeline.json and prices it (null price = cost unknown, never zero).
- openai-compatible.ts: shared core for OpenAI-style servers (body, thinking switch per dialect, token-budget pacing, bounded 429 retry, parsing).
- groq.ts: Groq (free tier only). gemini.ts: Google Gemini (GEMINI_API_KEY). self-hosted.ts: our Lebanese-law Qwen model (SELF_HOSTED_LLM_*).
- providers.ts: the live provider list used by run-case, the eval and the playground.
- fake.ts: deterministic provider for tests. generate-json.ts: parse and zod-validate an answer.

Tasks: agent (Barry's case work), qa (read-only staff questions), guard (Prompt Guard screening of
document text; answers with a probability), read, transcribe, extract, classify.

Switching a task: set its "provider" ("groq", "gemini" or "self_hosted") and "model", and add a
"pricing" entry for that model (a published price, or null if there is none). For Gemini, confirm the
model ID on Google's models list with your key first.
