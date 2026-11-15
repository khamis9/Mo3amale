/**
 * Proves the agent can close a run with what the pipeline's finishRun writes
 * (status, usage status, playbook version, result) and nothing else.
 *
 *   npm test   (needs SUPABASE_DB_URL; migrations applied)
 *
 * Every test runs in a transaction that is ROLLED BACK. All data FAKE.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import type { RunStatus, UsageStatus } from "../lib/agent/run-status.ts";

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

async function asAgent(): Promise<void> {
  await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ role: "service_role" })]);
  await db.query("set local role service_role");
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

/** A FAKE case with one open run, inside a rolled-back transaction. */
async function withRun(fn: (runId: string) => Promise<void>): Promise<void> {
  await db.query("begin");
  try {
    const caseId = (
      await db.query(
        `insert into public.cases (reference, client_name, summary) values ($1, 'FAKE Test Client', 'FAKE') returning id`,
        [`TEST-RUN-${randomUUID().slice(0, 8)}`],
      )
    ).rows[0].id;
    const runId = (await db.query("insert into public.runs (case_id, model) values ($1, 'fake:m') returning id", [caseId])).rows[0].id;
    await asAgent();
    await fn(runId);
  } finally {
    await db.query("rollback");
  }
}

const CLOSE = `update public.runs set tokens_in = 30, tokens_out = 15, cost_usd = 0.0002, minutes = 0.1, ended_at = now(),
  run_status = $2, usage_status = $3, config_version = $4, result = $5 where id = $1`;

before(async () => {
  await db.connect();
});
after(async () => {
  await db.end();
});

test("the agent closes a run with every status and usage value the pipeline writes", async () => {
  const statuses: RunStatus[] = ["review_required", "needs_clarification", "failed"];
  const usages: UsageStatus[] = ["known", "partial", "unknown"];
  await withRun(async (runId) => {
    for (const s of statuses) {
      for (const u of usages) {
        await db.query(CLOSE, [runId, s, u, "inheritance_deed@2", JSON.stringify({ outcome: "READY" })]);
      }
    }
    const row = (await db.query("select run_status, usage_status, config_version, result->>'outcome' as outcome from public.runs where id = $1", [runId])).rows[0];
    assert.deepEqual(row, { run_status: "failed", usage_status: "unknown", config_version: "inheritance_deed@2", outcome: "READY" });
  });
});

test("a run status outside the allowed values is rejected", async () => {
  await withRun(async (runId) => {
    await mustFail(CLOSE, [runId, "verified", "known", null, "{}"], /check constraint/);
  });
});

test("the agent cannot rewrite which case or model a run belongs to", async () => {
  await withRun(async (runId) => {
    await mustFail("update public.runs set model = 'other' where id = $1", [runId], /permission denied/);
    await mustFail("update public.runs set case_id = gen_random_uuid() where id = $1", [runId], /permission denied/);
  });
});
