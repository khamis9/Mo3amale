// Model output is untrusted: extract one JSON object and validate it with zod.
// Never execute or trust anything the model returns beyond what the schema allows.
// An invalid answer is retried only as many times as the task's provider allows,
// then fails with a clear error; it is never passed through.

import type { z } from "zod";
import { fail, ok, type Result } from "../result.ts";
import { LLM_ERROR_CODES, type LlmClient, type LlmRequest } from "./types.ts";

/** Pure: parses one answer against `schema`. */
function parseAnswer<T>(text: string, schema: z.ZodType<T>): Result<T> {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end < start) return fail("model answer contains no JSON object", LLM_ERROR_CODES.badAnswer);

  let json: unknown;
  try {
    json = JSON.parse(text.slice(start, end + 1));
  } catch (err) {
    return fail(`model answer is not valid JSON (${(err as Error).message})`, LLM_ERROR_CODES.badAnswer);
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    return fail(`model answer does not match the expected shape: ${issues.join("; ")}`, LLM_ERROR_CODES.badAnswer);
  }
  return ok(parsed.data);
}

/** Calls the model and returns its answer parsed against `schema`. */
export async function generateJson<T>(
  client: LlmClient,
  req: LlmRequest,
  schema: z.ZodType<T>,
): Promise<Result<T>> {
  const retries = client.invalidOutputRetries?.(req.task) ?? 0;
  let last: Result<T> = fail("model was not called");
  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await client.generate(req);
    if (!res.ok) return res; // provider/transport failures are not "invalid output": no retry here
    last = parseAnswer(res.value.text, schema);
    if (last.ok) return last;
  }
  if (last.ok) return last;
  return retries > 0 ? fail(`${last.error} (still invalid after ${retries} retry)`) : last;
}
