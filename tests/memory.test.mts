/**
 * Proves Barry's memory tables (barry_messages, case_memory) are append-only for the
 * agent, readable only by paralegals, and that a row's run and document must belong
 * to its own case.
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

type Who = "agent" | "paralegal" | "outsider";
interface Fixture {
  paralegalId: string;
  outsiderId: string;
  caseId: string;
  runId: string;
  documentId: string;
  otherCaseId: string;
  otherRunId: string;
  otherDocumentId: string;
}

async function act(who: Who, f: Fixture): Promise<void> {
  await db.query("reset role");
  const claims = who === "agent" ? { role: "service_role" } : { role: "authenticated", sub: who === "paralegal" ? f.paralegalId : f.outsiderId };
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

async function newCase(tag: string): Promise<{ caseId: string; documentId: string; runId: string }> {
  const caseId = (
    await db.query(`insert into public.cases (reference, client_name, summary) values ($1, 'FAKE Test Client', 'FAKE') returning id`, [
      `TEST-MEM-${tag}-${randomUUID().slice(0, 8)}`,
    ])
  ).rows[0].id;
  const documentId = (await db.query(`insert into public.documents (case_id, kind) values ($1, 'death-record') returning id`, [caseId])).rows[0].id;
  const runId = (await db.query("insert into public.runs (case_id, model) values ($1, 'fake:m') returning id", [caseId])).rows[0].id;
  return { caseId, documentId, runId };
}

async function withFixture(fn: (f: Fixture) => Promise<void>): Promise<void> {
  await db.query("begin");
  try {
    const paralegalId = randomUUID();
    const outsiderId = randomUUID();
    await db.query(
      `insert into auth.users (id, aud, role, email) values
         ($1, 'authenticated', 'authenticated', 'test.paralegal@example.com'),
         ($2, 'authenticated', 'authenticated', 'test.outsider@example.com')`,
      [paralegalId, outsiderId],
    );
    await db.query("insert into public.paralegals (user_id, display_name) values ($1, 'FAKE Test Paralegal')", [paralegalId]);
    const mine = await newCase("A");
    const other = await newCase("B");
    await fn({
      paralegalId, outsiderId,
      caseId: mine.caseId, runId: mine.runId, documentId: mine.documentId,
      otherCaseId: other.caseId, otherRunId: other.runId, otherDocumentId: other.documentId,
    });
  } finally {
    await db.query("rollback");
  }
}

const insertMessage = "insert into public.barry_messages (case_id, run_id, role, body) values ($1, $2, $3, $4) returning id";
const insertMemory = "insert into public.case_memory (case_id, run_id, kind, text, document_id, quote) values ($1, $2, $3, $4, $5, $6) returning id";

before(async () => {
  await db.connect();
});
after(async () => {
  await db.end();
});

test("the agent appends messages and memory, and can read them back", async () => {
  await withFixture(async (f) => {
    await act("agent", f);
    await db.query(insertMessage, [f.caseId, f.runId, "lawyer", "FAKE what is missing?"]);
    await db.query(insertMemory, [f.caseId, f.runId, "fact", "FAKE no second marriage", f.documentId, "FAKE quote"]);
    const n = await db.query("select (select count(*) from public.barry_messages where case_id = $1)::int as m, (select count(*) from public.case_memory where case_id = $1)::int as k", [f.caseId]);
    assert.deepEqual(n.rows[0], { m: 1, k: 1 });
  });
});

test("memory is append-only for the agent: no update, no delete", async () => {
  await withFixture(async (f) => {
    await act("agent", f);
    const id = (await db.query(insertMemory, [f.caseId, f.runId, "fact", "FAKE", null, null])).rows[0].id;
    await mustFail("update public.case_memory set text = 'changed' where id = $1", [id], /permission denied/);
    await mustFail("delete from public.barry_messages where case_id = $1", [f.caseId], /permission denied/);
  });
});

test("a run or document from another case is refused", async () => {
  await withFixture(async (f) => {
    await act("agent", f);
    await mustFail(insertMessage, [f.caseId, f.otherRunId, "barry", "FAKE"], /MEMORY: run .* does not belong/);
    await mustFail(insertMemory, [f.caseId, f.runId, "fact", "FAKE", f.otherDocumentId, null], /MEMORY: document .* does not belong/);
    await mustFail(insertMemory, [f.caseId, f.runId, "fact", "FAKE", null, "a quote with no document"], /case_memory_quote_has_document/);
  });
});

test("paralegals read memory; other users see nothing and can't write", async () => {
  await withFixture(async (f) => {
    await act("agent", f);
    await db.query(insertMessage, [f.caseId, f.runId, "barry", "FAKE answer"]);
    await act("paralegal", f);
    assert.equal((await db.query("select count(*)::int as n from public.barry_messages where case_id = $1", [f.caseId])).rows[0].n, 1);
    await act("outsider", f);
    assert.equal((await db.query("select count(*)::int as n from public.barry_messages where case_id = $1", [f.caseId])).rows[0].n, 0);
    await mustFail(insertMessage, [f.caseId, null, "lawyer", "FAKE"], /permission denied/);
  });
});
