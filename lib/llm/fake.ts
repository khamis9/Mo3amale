// Deterministic provider for tests: answers come from a callback, usage is fixed.

import { fail, ok } from "../result.ts";
import type { LlmProvider, LlmRequest } from "./types.ts";

/** A provider named "fake"; every successful call reports 10 tokens in, 5 out.
 *  An Error with a `code` property becomes a failure with that code. */
export function createFakeProvider(
  respond: (model: string, req: LlmRequest) => string | Error,
  supportedMimeTypes: readonly string[] = ["image/jpeg", "image/png", "application/pdf"],
): LlmProvider {
  return {
    name: "fake",
    supportedMimeTypes,
    async generate(model, _maxOutputTokens, req) {
      const answer = respond(model, req);
      if (answer instanceof Error) return fail(answer.message, (answer as Error & { code?: string }).code);
      return ok({ text: answer, tokensIn: 10, tokensOut: 5 });
    },
  };
}
