/**
 * Drives the REAL approval lock through the same calls the /approvals screens make
 * (lib/queries/approvals.ts), signed in as the seeded FAKE paralegal.
 *
 *   UI_FLOW_TEST=1 node --conditions=react-server --env-file-if-exists=.env.local --test tests/ui/approvals-flow.test.mts
 *
 * Opt-in because approvals can never be deleted: each run leaves a few FAKE rows.
 * Needs NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
 * and supabase/seed.sql applied. UI_TEST_PARALEGAL_PASSWORD overrides the seed's FAKE password.
 */
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "../../lib/supabase/server.ts";
import {
  NO_ROW_UPDATED,
  approveApproval,
  countPendingApprovals,
  executeApproval,
  getApproval,
  rejectApproval,
} from "../../lib/queries/approvals.ts";
import { SEEDED_PARALEGAL_EMAIL, SEEDED_PARALEGAL_ID, insertFakeApproval, seededParalegalExists } from "./fake-approval.mts";

const ENABLED = process.env.UI_FLOW_TEST === "1";
const CASE_REF = "FAKE-0001";
// The FAKE password written by supabase/seed.sql (not a secret: demo data only).
const PASSWORD = process.env.UI_TEST_PARALEGAL_PASSWORD ?? "FAKE-demo-password-change-me";

describe("approvals flow against the real lock", { skip: ENABLED ? false : "set UI_FLOW_TEST=1 to run (adds permanent FAKE rows)" }, () => {
  let agent: SupabaseClient;
  let paralegal: SupabaseClient | null = null;
  let skipReason: string | false = false;

  before(async () => {
    agent = createServiceClient();
    const exists = await seededParalegalExists(agent);
    if (!exists.ok) throw new Error(exists.error);
    if (!exists.exists) {
      skipReason = `seeded FAKE paralegal ${SEEDED_PARALEGAL_EMAIL} is not in public.paralegals: run supabase/seed.sql as the owner`;
      return;
    }
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anon) throw new Error("NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
    paralegal = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
    const signIn = await paralegal.auth.signInWithPassword({ email: SEEDED_PARALEGAL_EMAIL, password: PASSWORD });
    if (signIn.error) throw new Error(`paralegal sign-in failed: ${signIn.error.message}`);
  });

  async function seed(action: "send_message" | "complete") {
    const res = await insertFakeApproval(agent, CASE_REF, action);
    if (!res.ok) throw new Error(res.error);
    return res.value;
  }

  test("an unapproved row is refused by execute_approved_action (agent identity)", async () => {
    const a = await seed("send_message");
    const res = await executeApproval(agent, a.id);
    assert.equal(res.ok, false);
    if (!res.ok) assert.match(res.error, /^LOCK: approval .* is pending, not approved$/);
  });

  test("demo control: the paralegal's run without approval gets the database's own refusal", async (t) => {
    if (skipReason || !paralegal) return t.skip(skipReason || "no paralegal session");
    const a = await seed("send_message");
    const res = await executeApproval(paralegal, a.id);
    assert.equal(res.ok, false);
    if (!res.ok) assert.match(res.error, /^LOCK: approval .* is pending, not approved$/);
    const row = await getApproval(paralegal, a.id);
    assert.ok(row.ok && row.value);
    assert.equal(row.value.status, "pending");
    assert.equal(row.value.consumed_at, null);
  });

  test("reject: one update, stamped by the trigger, and final", async (t) => {
    if (skipReason || !paralegal) return t.skip(skipReason || "no paralegal session");
    const a = await seed("send_message");
    const before = await countPendingApprovals(paralegal, a.caseId);
    assert.ok(before.ok);
    const res = await rejectApproval(paralegal, a.id, "FAKE: wrong recipient");
    assert.ok(res.ok, res.ok ? "" : res.error);
    assert.equal(res.value.status, "rejected");
    assert.equal(res.value.decided_by, SEEDED_PARALEGAL_ID);
    const after = await countPendingApprovals(paralegal, a.caseId);
    assert.ok(after.ok);
    assert.equal(after.value, before.value - 1);
    const again = await approveApproval(paralegal, a.id);
    assert.equal(again.ok, false);
    if (!again.ok) assert.equal(again.error, NO_ROW_UPDATED);
    const run = await executeApproval(paralegal, a.id);
    assert.equal(run.ok, false);
    if (!run.ok) assert.match(run.error, /is rejected, not approved/);
  });

  test("approve then run: returns the approved payload once, then refuses reuse", async (t) => {
    if (skipReason || !paralegal) return t.skip(skipReason || "no paralegal session");
    const a = await seed("send_message");
    const approved = await approveApproval(paralegal, a.id);
    assert.ok(approved.ok, approved.ok ? "" : approved.error);
    assert.equal(approved.value.status, "approved");
    assert.equal(approved.value.consumed_at, null);

    const run = await executeApproval(paralegal, a.id);
    assert.ok(run.ok, run.ok ? "" : run.error);
    const result = run.value as { action: string; case_id: string; message: unknown };
    assert.equal(result.action, "send_message");
    assert.equal(result.case_id, a.caseId);
    assert.deepEqual(result.message, a.payload);

    const row = await getApproval(paralegal, a.id);
    assert.ok(row.ok && row.value);
    assert.notEqual(row.value.consumed_at, null);

    const reuse = await executeApproval(paralegal, a.id);
    assert.equal(reuse.ok, false);
    if (!reuse.ok) assert.match(reuse.error, /was already used/);
  });

  test("a run the database refuses shows its real error and leaves the approval unused", async (t) => {
    if (skipReason || !paralegal) return t.skip(skipReason || "no paralegal session");
    const a = await seed("complete");
    const approved = await approveApproval(paralegal, a.id);
    assert.ok(approved.ok, approved.ok ? "" : approved.error);
    const run = await executeApproval(paralegal, a.id);
    assert.equal(run.ok, false);
    if (!run.ok) assert.match(run.error, /^LOCK: cannot complete case FAKE-0001: no verified payment$/);
    const row = await getApproval(paralegal, a.id);
    assert.ok(row.ok && row.value);
    assert.equal(row.value.consumed_at, null, "the failed run rolled back, so the approval is still unused");
  });
});
