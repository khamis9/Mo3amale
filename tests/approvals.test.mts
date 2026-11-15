/**
 * Proves request_approval() only files pending approvals, reuses an identical open
 * request instead of duplicating it, and is callable by the agent alone. The lock
 * on deciding and executing approvals is covered by tests/lock.test.mts.
 *
 *   npm test   (needs SUPABASE_DB_URL; migrations applied)
 *
 * Every test runs in a transaction that is ROLLED BACK. All data FAKE.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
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
  return { connectionString: url.toString(), ssl: local ? false : { rejectUnauthorized: false } };
}

const db = new pg.Client(connectionConfig(dbUrl));

interface Fixture {
  paralegalId: string;
  caseId: string;
}

async function act(who: "agent" | "paralegal", f: Fixture): Promise<void> {
  await db.query("reset role");
  const claims = who === "agent" ? { role: "service_role" } : { role: "authenticated", sub: f.paralegalId };
  await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
  await db.query(who === "agent" ? "set local role service_role" : "set local role authenticated");
}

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

async function withFixture(fn: (f: Fixture) => Promise<void>): Promise<void> {
  await db.query("begin");
  try {
    const paralegalId = randomUUID();
    await db.query(`insert into auth.users (id, aud, role, email) values ($1, 'authenticated', 'authenticated', 'test.paralegal@example.com')`, [paralegalId]);
    await db.query("insert into public.paralegals (user_id, display_name) values ($1, 'FAKE Test Paralegal')", [paralegalId]);
    const caseId = (
      await db.query(
        `insert into public.cases (reference, client_name, summary) values ($1, 'FAKE Test Client', 'FAKE') returning id`,
        [`TEST-AP-${randomUUID().slice(0, 8)}`],
      )
    ).rows[0].id;
    await fn({ paralegalId, caseId });
  } finally {
    await db.query("rollback");
  }
}

const message = (body = "Dear FAKE, we need the family record.") => JSON.stringify({ kind: "client_request", body });

async function request(f: Fixture, payload = message()): Promise<string> {
  await act("agent", f);
  const res = await db.query("select public.request_approval($1, 'send_message', 'Send FAKE request', $2) as id", [f.caseId, payload]);
  return res.rows[0].id;
}

async function count(f: Fixture): Promise<number> {
  return (await db.query("select count(*)::int as n from public.approvals where case_id = $1", [f.caseId])).rows[0].n;
}

before(async () => {
  await db.connect();
});
after(async () => {
  await db.end();
});

test("files a pending approval stamped as requested by the agent", async () => {
  await withFixture(async (f) => {
    const id = await request(f);
    const row = (await db.query("select status, requested_by, action from public.approvals where id = $1", [id])).rows[0];
    assert.deepEqual(row, { status: "pending", requested_by: "agent", action: "send_message" });
  });
});

test("the same open request twice is filed once", async () => {
  await withFixture(async (f) => {
    const first = await request(f);
    const second = await request(f);
    assert.equal(second, first);
    assert.equal(await count(f), 1);
  });
});

test("a different message is a new request", async () => {
  await withFixture(async (f) => {
    await request(f);
    await request(f, message("Dear FAKE, we need the death record."));
    assert.equal(await count(f), 2);
  });
});

test("an approved but unused request is reused; a rejected one is not", async () => {
  await withFixture(async (f) => {
    const approved = await request(f);
    await act("paralegal", f);
    await db.query("update public.approvals set status = 'approved' where id = $1", [approved]);
    assert.equal(await request(f), approved);

    const other = message("Dear FAKE, second request.");
    const rejected = await request(f, other);
    await act("paralegal", f);
    await db.query("update public.approvals set status = 'rejected' where id = $1", [rejected]);
    const again = await request(f, other);
    assert.notEqual(again, rejected);
  });
});

test("only the agent can call request_approval", async () => {
  await withFixture(async (f) => {
    await act("paralegal", f);
    await mustFail("select public.request_approval($1, 'send_message', 'x', '{}')", [f.caseId], /permission denied/);
  });
});
