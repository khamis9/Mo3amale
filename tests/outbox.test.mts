/**
 * Proves begin_send() releases a message only through an approved, unused
 * send_message approval, records it in the outbox in the same transaction, and
 * that finish_send() can only settle a row that is still sending.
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
    const caseId = (
      await db.query(
        `insert into public.cases (reference, client_name, summary) values ($1, 'FAKE Test Client', 'FAKE') returning id`,
        [`TEST-OB-${randomUUID().slice(0, 8)}`],
      )
    ).rows[0].id;
    await fn({ paralegalId, outsiderId, caseId });
  } finally {
    await db.query("rollback");
  }
}

const PAYLOAD = { kind: "client_request", template_id: "t.en", language: "en", recipient: "FAKE Test Client", subject: "FAKE subject", body: "FAKE body" };

/** Files a send_message request as the agent; approves it as the paralegal unless told not to. */
async function approval(f: Fixture, o: { approve?: boolean; action?: string } = {}): Promise<string> {
  await act("agent", f);
  const id = (
    await db.query("select public.request_approval($1, $2::public.approval_action, 'Send FAKE', $3) as id", [
      f.caseId, o.action ?? "send_message", JSON.stringify(PAYLOAD),
    ])
  ).rows[0].id;
  if (o.approve !== false) {
    await act("paralegal", f);
    await db.query("update public.approvals set status = 'approved' where id = $1", [id]);
  }
  await act("agent", f);
  return id;
}

async function beginSend(approvalId: string): Promise<{ message_id: string; payload: typeof PAYLOAD }> {
  return (await db.query("select * from public.begin_send($1, 'outbox')", [approvalId])).rows[0];
}

before(async () => {
  await db.connect();
});
after(async () => {
  await db.end();
});

test("an approved request is released once: the outbox row and the used approval land together", async () => {
  await withFixture(async (f) => {
    const id = await approval(f);
    const sent = await beginSend(id);
    assert.deepEqual(sent.payload, PAYLOAD);
    const row = (await db.query("select status, channel, approval_id, body, recipient from public.messages where id = $1", [sent.message_id])).rows[0];
    assert.deepEqual(row, { status: "sending", channel: "outbox", approval_id: id, body: "FAKE body", recipient: "FAKE Test Client" });
    const used = (await db.query("select consumed_at is not null as used from public.approvals where id = $1", [id])).rows[0];
    assert.equal(used.used, true);
    await mustFail("select * from public.begin_send($1, 'outbox')", [id], /already used/);
  });
});

test("a pending (unapproved) request cannot be released, and leaves no outbox row", async () => {
  await withFixture(async (f) => {
    const id = await approval(f, { approve: false });
    await mustFail("select * from public.begin_send($1, 'outbox')", [id], /is pending/);
    assert.equal((await db.query("select id from public.messages where approval_id = $1", [id])).rowCount, 0);
  });
});

test("an approval for another action cannot be released as a message", async () => {
  await withFixture(async (f) => {
    const id = await approval(f, { action: "archive" });
    await mustFail("select * from public.begin_send($1, 'outbox')", [id], /not a send_message/);
  });
});

test("finish_send settles a sending row once; a settled row never changes", async () => {
  await withFixture(async (f) => {
    const { message_id } = await beginSend(await approval(f));
    await db.query("select public.finish_send($1, 'sent', 'FAKE-provider-1', null)", [message_id]);
    const row = (await db.query("select status, provider_message_id, sent_at is not null as stamped from public.messages where id = $1", [message_id])).rows[0];
    assert.deepEqual(row, { status: "sent", provider_message_id: "FAKE-provider-1", stamped: true });
    await mustFail("select public.finish_send($1, 'failed', null, 'x')", [message_id], /already sent/);
  });
});

test("the agent cannot write the outbox directly", async () => {
  await withFixture(async (f) => {
    const { message_id } = await beginSend(await approval(f));
    await mustFail(
      "insert into public.messages (case_id, channel, recipient, subject, body) values ($1, 'outbox', 'x', 'x', 'x')",
      [f.caseId],
      /permission denied/,
    );
    await mustFail("update public.messages set body = 'changed' where id = $1", [message_id], /permission denied/);
    await mustFail("delete from public.messages where id = $1", [message_id], /permission denied/);
  });
});

test("a paralegal reads the outbox; an outsider sees zero rows", async () => {
  await withFixture(async (f) => {
    const { message_id } = await beginSend(await approval(f));
    await act("paralegal", f);
    assert.equal((await db.query("select id from public.messages where id = $1", [message_id])).rowCount, 1);
    await act("outsider", f);
    assert.equal((await db.query("select id from public.messages where id = $1", [message_id])).rowCount, 0);
  });
});
