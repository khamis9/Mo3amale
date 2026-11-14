/**
 * Proves the human-approval lock is enforced by Postgres itself.
 *
 *   npm test        (needs SUPABASE_DB_URL in .env.local: a Postgres connection
 *                    string for a database where the migration is applied)
 *
 * Every test runs inside a transaction that is ROLLED BACK, so it leaves no rows
 * behind. Identities are simulated the same way PostgREST does it:
 *   agent      -> SET ROLE service_role  + JWT claims {role: service_role}
 *   paralegal  -> SET ROLE authenticated + JWT claims {sub: <paralegal uuid>}
 *   outsider   -> SET ROLE authenticated + JWT claims {sub: <non-paralegal uuid>}
 *   owner      -> the connecting database owner (bypasses grants, NOT triggers)
 * All fixtures are FAKE.
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import pg from "pg";

const dbUrl = process.env.SUPABASE_DB_URL;
if (!dbUrl) {
  console.error("SUPABASE_DB_URL is not set. Add it to .env.local (see .env.example).");
  process.exit(1);
}

function connectionConfig(raw: string): pg.ClientConfig {
  const url = new URL(raw);
  const local = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  url.searchParams.delete("sslmode");
  // Supabase serves its own CA chain; encrypt but do not pin it for this test client.
  return { connectionString: url.toString(), ssl: local ? false : { rejectUnauthorized: false } };
}

const db = new pg.Client(connectionConfig(dbUrl));

type Who = "agent" | "paralegal" | "outsider" | "owner";

interface Fixture {
  paralegalId: string;
  outsiderId: string;
  caseId: string;
  paymentId: string;
}

async function act(who: Who, f: Fixture): Promise<void> {
  await db.query("reset role");
  await db.query("select set_config('request.jwt.claims', '', true)");
  if (who === "owner") return;
  const claims =
    who === "agent"
      ? { role: "service_role" }
      : { role: "authenticated", sub: who === "paralegal" ? f.paralegalId : f.outsiderId };
  await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
  await db.query(who === "agent" ? "set local role service_role" : "set local role authenticated");
}

/** Runs a statement that MUST fail; keeps the outer transaction usable. */
async function mustFail(sql: string, params: unknown[], expected: RegExp): Promise<void> {
  await db.query("savepoint expect_fail");
  try {
    await db.query(sql, params);
  } catch (err) {
    await db.query("rollback to savepoint expect_fail");
    assert.match((err as Error).message, expected);
    return;
  }
  await db.query("rollback to savepoint expect_fail");
  assert.fail(`expected failure matching ${expected}, but it succeeded: ${sql}`);
}

async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  const res = await db.query(sql, params);
  return res.rows[0] as T;
}

/** Opens a transaction and creates FAKE fixtures as the owner. Always rolled back. */
async function withFixture(fn: (f: Fixture) => Promise<void>): Promise<void> {
  await db.query("begin");
  try {
    const f: Fixture = { paralegalId: randomUUID(), outsiderId: randomUUID(), caseId: "", paymentId: "" };
    await db.query(
      `insert into auth.users (id, aud, role, email) values
         ($1, 'authenticated', 'authenticated', 'test.paralegal@example.com'),
         ($2, 'authenticated', 'authenticated', 'test.outsider@example.com')`,
      [f.paralegalId, f.outsiderId],
    );
    await db.query("insert into public.paralegals (user_id, display_name) values ($1, 'FAKE Test Paralegal')", [
      f.paralegalId,
    ]);
    f.caseId = (
      await one<{ id: string }>(
        `insert into public.cases (reference, client_name, summary)
         values ($1, 'FAKE Test Client', 'FAKE test case') returning id`,
        [`TEST-${f.paralegalId.slice(0, 8)}`],
      )
    ).id;
    f.paymentId = (
      await one<{ id: string }>(
        `insert into public.payments (case_id, required_amount, currency)
         values ($1, 100, 'FAKE') returning id`,
        [f.caseId],
      )
    ).id;
    await fn(f);
  } finally {
    await db.query("rollback");
  }
}

async function requestApproval(f: Fixture, action: string, payload: object): Promise<string> {
  await act("agent", f);
  const row = await one<{ id: string }>(
    `insert into public.approvals (case_id, action, summary, payload)
     values ($1, $2, $3, $4) returning id`,
    [f.caseId, action, `FAKE ${action} request`, JSON.stringify(payload)],
  );
  return row.id;
}

async function approve(f: Fixture, approvalId: string): Promise<void> {
  await act("paralegal", f);
  const res = await db.query("update public.approvals set status = 'approved' where id = $1", [approvalId]);
  assert.equal(res.rowCount, 1, "paralegal should be able to approve");
}

async function caseStatus(f: Fixture): Promise<string> {
  await act("owner", f);
  return (await one<{ status: string }>("select status from public.cases where id = $1", [f.caseId])).status;
}

before(async () => {
  await db.connect();
});

after(async () => {
  await db.end();
});

describe("(a) COMPLETED requires approved approval + verified payment + archive read-back", () => {
  test("every shortcut to COMPLETED fails; only the full approved path succeeds", async () => {
    await withFixture(async (f) => {
      // Direct writes are refused at the privilege layer.
      await act("agent", f);
      await mustFail("update public.cases set status = 'COMPLETED' where id = $1", [f.caseId], /permission denied/);
      await mustFail("select public.advance_case($1, 'COMPLETED')", [f.caseId], /LOCK: COMPLETED requires/);

      // Even the table owner (no grants needed) is stopped by the trigger.
      await act("owner", f);
      await mustFail(
        "update public.cases set status = 'COMPLETED' where id = $1",
        [f.caseId],
        /LOCK: cannot complete case .*: no verified payment/,
      );

      // A pending (unapproved) "complete" approval cannot be executed.
      const complete = await requestApproval(f, "complete", {});
      await act("agent", f);
      await mustFail("select public.execute_approved_action($1)", [complete], /LOCK: approval .* is pending/);

      // Approved, but no verified payment yet.
      await approve(f, complete);
      await act("agent", f);
      await mustFail(
        "select public.execute_approved_action($1)",
        [complete],
        /LOCK: cannot complete case .*: no verified payment/,
      );

      // Record payment (approved), but still unverified by a human -> still blocked.
      const pay = await requestApproval(f, "record_payment", {
        payment_id: f.paymentId,
        paid_amount: 100,
        receipt_reference: "FAKE-RECEIPT-001",
      });
      await approve(f, pay);
      await act("agent", f);
      await db.query("select public.execute_approved_action($1)", [pay]);
      await mustFail("select public.verify_payment($1, true)", [f.paymentId], /permission denied/);
      await mustFail(
        "select public.execute_approved_action($1)",
        [complete],
        /LOCK: cannot complete case .*: no verified payment/,
      );

      // Paralegal verifies the payment. Archive read-back still missing.
      await act("paralegal", f);
      await db.query("select public.verify_payment($1, true)", [f.paymentId]);
      await act("agent", f);
      await mustFail(
        "select public.execute_approved_action($1)",
        [complete],
        /LOCK: cannot complete case .*: no archive read-back/,
      );

      // Archive: read-back cannot be recorded before the archive approval is executed,
      // and a mismatching read-back is refused.
      const sha = createHash("sha256").update("FAKE archive bundle").digest("hex");
      const archive = await requestApproval(f, "archive", { archive_path: `FAKE/${f.caseId}.zip`, sha256: sha });
      await act("agent", f);
      await mustFail("select public.record_archive_readback($1, $2)", [archive, sha], /LOCK: archive was not authorized/);
      await approve(f, archive);
      await act("agent", f);
      await db.query("select public.execute_approved_action($1)", [archive]);
      await mustFail(
        "select public.record_archive_readback($1, $2)",
        [archive, "0".repeat(64)],
        /LOCK: archive read-back does not match/,
      );
      await db.query("select public.record_archive_readback($1, $2)", [archive, sha]);

      // Positive control: with all three conditions met, completion succeeds once.
      await db.query("select public.execute_approved_action($1)", [complete]);
      assert.equal(await caseStatus(f), "COMPLETED");
      await act("agent", f);
      await mustFail("select public.execute_approved_action($1)", [complete], /LOCK: approval .* was already used/);
      await mustFail("select public.advance_case($1, 'REVIEWING')", [f.caseId], /LOCK: case .* is COMPLETED and final/);
    });
  });
});

describe("(b) the agent cannot approve its own approval", () => {
  test("agent can only create pending approvals and cannot decide them", async () => {
    await withFixture(async (f) => {
      await act("agent", f);
      await mustFail(
        `insert into public.approvals (case_id, action, summary, status)
         values ($1, 'send_message', 'FAKE self-approved', 'approved')`,
        [f.caseId],
        /LOCK: approvals must be created as pending/,
      );

      const id = await requestApproval(f, "send_message", { to: "FAKE client", body: "FAKE message" });
      await act("agent", f);
      await mustFail("update public.approvals set status = 'approved' where id = $1", [id], /permission denied/);
      await mustFail("select public.execute_approved_action($1)", [id], /LOCK: approval .* is pending/);

      // Trigger layer: even with owner privileges, an agent identity cannot decide.
      await act("owner", f);
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ role: "service_role" })]);
      await mustFail(
        "update public.approvals set status = 'approved' where id = $1",
        [id],
        /LOCK: only a signed-in paralegal can approve or reject/,
      );

      // A signed-in user who is not a paralegal: RLS hides the row, nothing changes.
      await act("outsider", f);
      const res = await db.query("update public.approvals set status = 'approved' where id = $1", [id]);
      assert.equal(res.rowCount, 0);

      await act("owner", f);
      const before = await one<{ status: string }>("select status from public.approvals where id = $1", [id]);
      assert.equal(before.status, "pending");

      // The paralegal can approve; decided_by is stamped from auth.uid().
      await approve(f, id);
      await act("owner", f);
      const decided = await one<{ status: string; decided_by: string }>(
        "select status, decided_by from public.approvals where id = $1",
        [id],
      );
      assert.equal(decided.status, "approved");
      assert.equal(decided.decided_by, f.paralegalId);
    });
  });
});

describe("(c) audit_events cannot be edited", () => {
  test("update, delete and truncate fail for agent, paralegal and owner", async () => {
    await withFixture(async (f) => {
      await act("agent", f);
      const row = await one<{ id: string; actor: string }>(
        `insert into public.audit_events (case_id, actor, event_type, detail)
         values ($1, 'spoofed-actor', 'fake_test_event', '{"fake":true}') returning id, actor`,
        [f.caseId],
      );
      assert.equal(row.actor, "agent", "actor is stamped by the database, not the caller");

      await mustFail("update public.audit_events set event_type = 'edited' where id = $1", [row.id], /permission denied/);
      await mustFail("delete from public.audit_events where id = $1", [row.id], /permission denied/);

      await act("paralegal", f);
      await mustFail("update public.audit_events set event_type = 'edited' where id = $1", [row.id], /permission denied/);
      await mustFail("delete from public.audit_events where id = $1", [row.id], /permission denied/);

      await act("owner", f);
      await mustFail(
        "update public.audit_events set event_type = 'edited' where id = $1",
        [row.id],
        /LOCK: audit_events is append-only/,
      );
      await mustFail("delete from public.audit_events where id = $1", [row.id], /LOCK: audit_events is append-only/);
      await mustFail("truncate public.audit_events", [], /LOCK: audit_events is append-only/);

      const after = await one<{ event_type: string }>("select event_type from public.audit_events where id = $1", [
        row.id,
      ]);
      assert.equal(after.event_type, "fake_test_event");
    });
  });
});
