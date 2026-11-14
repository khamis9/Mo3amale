/**
 * Proves stage_results is append-only for the agent, readable only by paralegals,
 * and that adding it did not weaken the approval lock.
 *
 *   npm test   (needs SUPABASE_DB_URL; both migrations applied)
 *
 * Same approach as tests/lock.test.mts: every test runs in a transaction that is
 * ROLLED BACK, identities are simulated like PostgREST does it. All data FAKE.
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

type Who = "agent" | "paralegal" | "outsider" | "owner";
interface Fixture {
  paralegalId: string;
  outsiderId: string;
  caseId: string;
  runId: string;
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
    const f: Fixture = { paralegalId: randomUUID(), outsiderId: randomUUID(), caseId: "", runId: "" };
    await db.query(
      `insert into auth.users (id, aud, role, email) values
         ($1, 'authenticated', 'authenticated', 'test.paralegal@example.com'),
         ($2, 'authenticated', 'authenticated', 'test.outsider@example.com')`,
      [f.paralegalId, f.outsiderId],
    );
    await db.query("insert into public.paralegals (user_id, display_name) values ($1, 'FAKE Test Paralegal')", [f.paralegalId]);
    f.caseId = (
      await db.query(
        `insert into public.cases (reference, client_name, summary) values ($1, 'FAKE Test Client', 'FAKE') returning id`,
        [`TEST-SR-${f.paralegalId.slice(0, 8)}`],
      )
    ).rows[0].id;
    f.runId = (await db.query("insert into public.runs (case_id, model) values ($1, 'fake:m') returning id", [f.caseId]))
      .rows[0].id;
    await fn(f);
  } finally {
    await db.query("rollback");
  }
}

async function insertResult(f: Fixture, status = "stub"): Promise<string> {
  await act("agent", f);
  const res = await db.query(
    `insert into public.stage_results (case_id, run_id, stage, status, data) values ($1, $2, 'extract', $3, '{"fields":[]}') returning id`,
    [f.caseId, f.runId, status],
  );
  return res.rows[0].id;
}

before(async () => {
  await db.connect();
});
after(async () => {
  await db.end();
});

test("agent can insert and read stage results", async () => {
  await withFixture(async (f) => {
    const id = await insertResult(f);
    const res = await db.query("select status from public.stage_results where id = $1", [id]);
    assert.equal(res.rows[0].status, "stub");
  });
});

test("agent cannot update or delete a stage result", async () => {
  await withFixture(async (f) => {
    const id = await insertResult(f);
    await mustFail("update public.stage_results set status = 'done' where id = $1", [id], /permission denied/);
    await mustFail("delete from public.stage_results where id = $1", [id], /permission denied/);
  });
});

test("status outside done|stub|failed is rejected", async () => {
  await withFixture(async (f) => {
    await act("agent", f);
    await mustFail(
      `insert into public.stage_results (case_id, run_id, stage, status) values ($1, $2, 'read', 'verified')`,
      [f.caseId, f.runId],
      /violates check constraint/,
    );
  });
});

test("a paralegal can read, an outsider sees zero rows", async () => {
  await withFixture(async (f) => {
    const id = await insertResult(f);
    await act("paralegal", f);
    assert.equal((await db.query("select id from public.stage_results where id = $1", [id])).rowCount, 1);
    await act("outsider", f);
    assert.equal((await db.query("select id from public.stage_results where id = $1", [id])).rowCount, 0);
  });
});

test("the lock still holds: agent cannot set COMPLETED", async () => {
  await withFixture(async (f) => {
    await act("agent", f);
    await mustFail("update public.cases set status = 'COMPLETED' where id = $1", [f.caseId], /permission denied/);
  });
});
