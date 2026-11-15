/**
 * Runs Barry's intake on one case from the terminal (the same run as "Run Barry").
 *
 *   npm run agent -- FAKE-0001
 *
 * Prints the run summary as JSON (exit 0) or "error: <message>" (exit 1).
 * Needs .env.local (Supabase + GROQ_API_KEY, GROQ_FREE_TIER_CONFIRMED=true). Never prints env values.
 */
import { runCase } from "../lib/agent/run-case.ts";
import { findCaseIdByReference } from "../lib/supabase/case-store.ts";

const reference = process.argv[2];
if (!reference) {
  console.error("usage: npm run agent -- <case reference>   (e.g. FAKE-0001)");
  process.exit(1);
}

try {
  const id = await findCaseIdByReference(reference);
  if (!id.ok) throw new Error(id.error);
  const result = await runCase(id.value);
  if (!result.ok) throw new Error(result.error);
  console.log(JSON.stringify(result.value, null, 2));
} catch (err) {
  console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
