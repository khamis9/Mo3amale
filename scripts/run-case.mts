/**
 * Runs Barry's pipeline on one case from the terminal.
 *
 *   npm run agent -- FAKE-0001
 *
 * Prints the pipeline summary as JSON (exit 0) or "error: <message>" (exit 1).
 * Needs .env.local (Supabase + ANTHROPIC_API_KEY). Never prints env values.
 */
import { runCase } from "../lib/agent/run-case.ts";
import { findCaseIdByReference } from "../lib/supabase/case-store.ts";

const reference = process.argv[2];
if (!reference) {
  console.error("usage: npm run agent -- <case reference>   (e.g. FAKE-0001)");
  process.exit(1);
}

const id = await findCaseIdByReference(reference);
if (!id.ok) {
  console.error(`error: ${id.error}`);
  process.exit(1);
}

const result = await runCase(id.value);
if (!result.ok) {
  console.error(`error: ${result.error}`);
  process.exit(1);
}
console.log(JSON.stringify(result.value, null, 2));
