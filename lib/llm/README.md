Provider-agnostic LLM layer. Only adapters talk to a provider; everything else uses LlmClient.

- types.ts: the contract (LlmProvider gets a ModelCall: model, max output tokens, temperature).
- client.ts: routes each task to the provider/model/temperature in config/pipeline.json and prices it.
- openai-compatible.ts: shared core for OpenAI-style servers (body, bounded 429 retry, parsing).
- groq.ts: Groq (free tier only). self-hosted.ts: our Lebanese-law Qwen model (SELF_HOSTED_LLM_*).
- providers.ts: the live provider list used by run-case, the eval and the playground.
- fake.ts: deterministic provider for tests. generate-json.ts: parse and zod-validate an answer.

Switching a task to our model: set its "provider" to "self_hosted" and "model" to the served name.
