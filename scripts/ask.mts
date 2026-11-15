/**
 * Gives Barry one request about a case from the terminal and prints his answer.
 *
 *   npm run ask -- FAKE-0002 "What documents are missing?"
 *
 * Prints each tool step, the answer, its citations (verified or not) and the run's
 * usage; exit 1 with "error: <message>" on failure. Needs .env.local. Never prints env values.
 */
import { askCase } from "../lib/agent/run-case.ts";
import { findCaseIdByReference } from "../lib/supabase/case-store.ts";

const [reference, ...words] = process.argv.slice(2);
const request = words.join(" ");
if (!reference || !request) {
  console.error('usage: npm run ask -- <case reference> "<request>"   (e.g. FAKE-0002 "What documents are missing?")');
  process.exit(1);
}

try {
  const id = await findCaseIdByReference(reference);
  if (!id.ok) throw new Error(id.error);
  const r = await askCase(id.value, request);
  if (!r.ok) throw new Error(r.error);
  const { steps, answer, citations, stopped, usage, runId } = r.value;
  for (const [i, s] of steps.entries()) console.log(`step ${i + 1}: ${s.tool} ${s.ok ? "ok" : `failed: ${s.error}`}`);
  console.log(`\n${answer}\n`);
  for (const c of citations) {
    const where = c.kind === "document" ? `document ${c.document_id}` : `article ${c.article_id}`;
    console.log(`${c.verified ? "verified  " : "UNVERIFIED"} ${where}: "${c.quote}"${c.reason ? ` (${c.reason})` : ""}`);
  }
  console.log(`\nrun ${runId} · ${stopped} · ${usage.tokensIn} in / ${usage.tokensOut} out · ${usage.costUsd === null ? "cost unknown (a model has no published price)" : `$${usage.costUsd.toFixed(5)}`}`);
} catch (err) {
  console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
