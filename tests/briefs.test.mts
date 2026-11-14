/**
 * Proves briefs and citations are saved together through save_brief(), versioned,
 * append-only for the agent, readable only by paralegals, and that a citation can
 * only point at a document of the same case. The legal tables are readable too.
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

type Who = "agent" | "paralegal" | "outsider" | "owner";
interface Fixture {
  paralegalId: string;
  outsiderId: string;
  caseId: string;
  otherCaseId: string;
  runId: string;
  documentId: string;
  otherDocumentId: string;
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

async function newCase(tag: string): Promise<{ caseId: string; documentId: string }> {
  const caseId = (
    await db.query(
      `insert into public.cases (reference, client_name, summary) values ($1, 'FAKE Test Client', 'FAKE') returning id`,
      [`TEST-BR-${tag}-${randomUUID().slice(0, 8)}`],
    )
  ).rows[0].id;
  const documentId = (
    await db.query(`insert into public.documents (case_id, kind) values ($1, 'death-record') returning id`, [caseId])
  ).rows[0].id;
  return { caseId, documentId };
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
    const runId = (await db.query("insert into public.runs (case_id, model) values ($1, 'fake:m') returning id", [mine.caseId]))
      .rows[0].id;
    await fn({
      paralegalId, outsiderId, runId,
      caseId: mine.caseId, documentId: mine.documentId,
      otherCaseId: other.caseId, otherDocumentId: other.documentId,
    });
  } finally {
    await db.query("rollback");
  }
}

const BODY = { facts: [], issues: [], next_steps: [], decision: "READY" };

/** Saves a brief as the agent with one document citation; returns its id and citation id. */
async function save(f: Fixture, documentId = f.documentId): Promise<{ briefId: string; citationId: string }> {
  await act("agent", f);
  const citationId = randomUUID();
  const citations = [{ id: citationId, kind: "document", document_id: documentId, article_id: null, page: 1, cited_text: "FAKE quote", verified: true }];
  const res = await db.query("select public.save_brief($1, $2, $3, $4, $5) as id", [
    f.caseId, f.runId, JSON.stringify(BODY), "fake:m", JSON.stringify(citations),
  ]);
  return { briefId: res.rows[0].id, citationId };
}

before(async () => {
  await db.connect();
});
after(async () => {
  await db.end();
});

test("save_brief stores the brief and its citations together, owned by the brief", async () => {
  await withFixture(async (f) => {
    const { briefId, citationId } = await save(f);
    const brief = await db.query("select version, model, body->>'decision' as decision from public.briefs where id = $1", [briefId]);
    assert.deepEqual(brief.rows[0], { version: 1, model: "fake:m", decision: "READY" });
    const cite = await db.query("select owner_type, owner_id, kind, verified from public.citations where id = $1", [citationId]);
    assert.deepEqual(cite.rows[0], { owner_type: "brief", owner_id: briefId, kind: "document", verified: true });
  });
});

test("each save is a new version; nothing is overwritten", async () => {
  await withFixture(async (f) => {
    await save(f);
    const { briefId } = await save(f);
    const res = await db.query("select version from public.briefs where id = $1", [briefId]);
    assert.equal(res.rows[0].version, 2);
  });
});

test("a citation pointing at another case's document is refused, and no brief is left behind", async () => {
  await withFixture(async (f) => {
    await act("agent", f);
    const citations = [{ id: randomUUID(), kind: "document", document_id: f.otherDocumentId, article_id: null, page: 1, cited_text: "x", verified: false }];
    await mustFail(
      "select public.save_brief($1, $2, $3, $4, $5)",
      [f.caseId, f.runId, JSON.stringify(BODY), "fake:m", JSON.stringify(citations)],
      /another case/,
    );
    assert.equal((await db.query("select id from public.briefs where case_id = $1", [f.caseId])).rowCount, 0);
  });
});

test("the agent cannot update or delete a brief or a citation", async () => {
  await withFixture(async (f) => {
    const { briefId, citationId } = await save(f);
    await mustFail("update public.briefs set body = '{}' where id = $1", [briefId], /permission denied/);
    await mustFail("delete from public.briefs where id = $1", [briefId], /permission denied/);
    await mustFail("update public.citations set verified = false where id = $1", [citationId], /permission denied/);
    await mustFail("delete from public.citations where id = $1", [citationId], /permission denied/);
  });
});

test("a citation kind outside document|article is rejected", async () => {
  await withFixture(async (f) => {
    await act("agent", f);
    const citations = [{ id: randomUUID(), kind: "opinion", document_id: null, article_id: null, page: null, cited_text: "x", verified: false }];
    await mustFail(
      "select public.save_brief($1, $2, $3, $4, $5)",
      [f.caseId, f.runId, JSON.stringify(BODY), "fake:m", JSON.stringify(citations)],
      /check constraint/,
    );
  });
});

test("a paralegal reads briefs and citations; an outsider sees zero rows", async () => {
  await withFixture(async (f) => {
    const { briefId, citationId } = await save(f);
    await act("paralegal", f);
    assert.equal((await db.query("select id from public.briefs where id = $1", [briefId])).rowCount, 1);
    assert.equal((await db.query("select id from public.citations where id = $1", [citationId])).rowCount, 1);
    await act("outsider", f);
    assert.equal((await db.query("select id from public.briefs where id = $1", [briefId])).rowCount, 0);
    assert.equal((await db.query("select id from public.citations where id = $1", [citationId])).rowCount, 0);
  });
});

test("legal tables: a paralegal reads them; the agent cannot mark a source verified", async () => {
  await withFixture(async (f) => {
    await act("agent", f);
    await db.query(
      `insert into public.legal_sources (code, title, source_url, retrieved_at) values ('FAKE-src', 'FAKE text, not law', 'https://example.invalid/FAKE', '2026-11-01')`,
    );
    await db.query(
      `insert into public.legal_articles (id, source_code, article_no, text_ar) values ('FAKE-src:1', 'FAKE-src', '1', 'FAKE')`,
    );
    await mustFail("update public.legal_sources set verified_at = now() where code = 'FAKE-src'", [], /permission denied/);
    await act("paralegal", f);
    const res = await db.query("select a.id, s.title from public.legal_articles a join public.legal_sources s on s.code = a.source_code where a.id = 'FAKE-src:1'");
    assert.equal(res.rows[0]?.title, "FAKE text, not law");
    await act("outsider", f);
    assert.equal((await db.query("select id from public.legal_articles where id = 'FAKE-src:1'")).rowCount, 0);
  });
});
