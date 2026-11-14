/**
 * Inserts ONE FAKE pending approval so the /approvals screens can be tried by hand.
 *
 *   node --conditions=react-server --env-file-if-exists=.env.local tests/ui/seed-approval.mts \
 *        [--case FAKE-0001] [--action send_message|complete]
 *
 * Runs as the agent (service-role client from lib/supabase/server.ts), the only role
 * allowed to INSERT approvals. It refuses to run until the seeded FAKE paralegal exists,
 * because approvals can never be deleted and nobody else could decide the row.
 */
import { parseArgs } from "node:util";
import { createServiceClient } from "../../lib/supabase/server.ts";
import { SEEDABLE_ACTIONS, SEEDED_PARALEGAL_EMAIL, insertFakeApproval, seededParalegalExists, type SeedableAction } from "./fake-approval.mts";

const { values } = parseArgs({
  options: { case: { type: "string", default: "FAKE-0001" }, action: { type: "string", default: "send_message" } },
});

// Exit through process.exitCode: process.exit() while the Supabase client still has open
// handles trips a libuv assertion on Windows.
async function main(): Promise<number> {
  const action = values.action as SeedableAction;
  if (!(SEEDABLE_ACTIONS as readonly string[]).includes(action)) {
    console.error(`--action must be one of: ${SEEDABLE_ACTIONS.join(", ")}`);
    return 2;
  }

  const agent = createServiceClient();

  const paralegal = await seededParalegalExists(agent);
  if (!paralegal.ok) {
    console.error(`Could not check public.paralegals: ${paralegal.error}`);
    return 1;
  }
  if (!paralegal.exists) {
    console.error(
      `The seeded FAKE paralegal (${SEEDED_PARALEGAL_EMAIL}) is not in public.paralegals.\n` +
        "Only the database owner can add paralegals: run supabase/seed.sql in the Supabase SQL editor, then run this again."
    );
    return 1;
  }

  const res = await insertFakeApproval(agent, values.case, action);
  if (!res.ok) {
    console.error(`Insert refused: ${res.error}`);
    return 1;
  }
  console.log(`Inserted FAKE pending ${action} approval ${res.value.id} on ${res.value.caseRef}.`);
  console.log(`Open /approvals/${res.value.id} signed in as ${SEEDED_PARALEGAL_EMAIL}.`);
  return 0;
}

process.exitCode = await main();
