import { test } from "node:test";
import assert from "node:assert/strict";
import { createOutboxChannel, type MessageChannel } from "../../../lib/messaging/channel.ts";
import { sendApproved, type OutboxStore } from "../../../lib/messaging/send-approved.ts";
import { fail, ok } from "../../../lib/result.ts";

const PAYLOAD = { kind: "client_request", template_id: "t.en", language: "en", recipient: "FAKE Client", subject: "FAKE subject", body: "FAKE body" };

/** An outbox double: begin succeeds once per approval, then records how each message settled. */
function memoryOutbox(o: { payload?: unknown; beginError?: string; finishError?: string } = {}) {
  const settled: { messageId: string; status: string; providerMessageId: string | null; error: string | null }[] = [];
  const used = new Set<string>();
  const outbox: OutboxStore = {
    async beginSend(approvalId, channel) {
      if (o.beginError) return fail(o.beginError);
      if (used.has(approvalId)) return fail(`approval ${approvalId} was already used`);
      used.add(approvalId);
      return ok({ messageId: `msg-${approvalId}`, channel, payload: o.payload ?? PAYLOAD });
    },
    async finishSend(messageId, outcome) {
      if (o.finishError) return fail(o.finishError);
      settled.push({ messageId, ...outcome });
      return ok(undefined);
    },
  };
  return { outbox, settled };
}

const channel = (send: MessageChannel["send"]): MessageChannel => ({ name: "fake", send });

test("an approved message goes to the channel and is recorded as sent", async () => {
  const { outbox, settled } = memoryOutbox();
  const seen: unknown[] = [];
  const r = await sendApproved("a1", { outbox, channel: channel(async (m) => (seen.push(m), ok({ providerMessageId: "P-1" }))) });
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual(r.value, { messageId: "msg-a1", status: "sent" });
  assert.deepEqual(seen, [{ recipient: "FAKE Client", subject: "FAKE subject", body: "FAKE body", language: "en" }]);
  assert.deepEqual(settled, [{ messageId: "msg-a1", status: "sent", providerMessageId: "P-1", error: null }]);
});

test("if the lock refuses (not approved, already used), nothing reaches the channel", async () => {
  const { outbox } = memoryOutbox({ beginError: "LOCK: approval a1 is pending, not approved" });
  let called = false;
  const r = await sendApproved("a1", { outbox, channel: channel(async () => ((called = true), ok({ providerMessageId: null }))) });
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /pending/);
  assert.equal(called, false);
});

test("the same approval cannot be sent twice", async () => {
  const { outbox } = memoryOutbox();
  const ch = channel(async () => ok({ providerMessageId: null }));
  assert.ok((await sendApproved("a1", { outbox, channel: ch })).ok);
  assert.equal((await sendApproved("a1", { outbox, channel: ch })).ok, false);
});

test("a channel failure is recorded as failed, with the reason", async () => {
  const { outbox, settled } = memoryOutbox();
  const r = await sendApproved("a1", { outbox, channel: channel(async () => fail("smtp down")) });
  assert.equal(r.ok, false);
  assert.deepEqual(settled, [{ messageId: "msg-a1", status: "failed", providerMessageId: null, error: "smtp down" }]);
});

test("a channel that throws is recorded as failed too", async () => {
  const { outbox, settled } = memoryOutbox();
  const r = await sendApproved("a1", { outbox, channel: channel(async () => { throw new Error("boom"); }) });
  assert.equal(r.ok, false);
  assert.equal(settled[0]?.status, "failed");
});

test("an approved payload that is not a valid message is never sent, and is recorded as failed", async () => {
  const { outbox, settled } = memoryOutbox({ payload: { body: "no recipient or subject" } });
  let called = false;
  const r = await sendApproved("a1", { outbox, channel: channel(async () => ((called = true), ok({ providerMessageId: null }))) });
  assert.equal(r.ok, false);
  assert.equal(called, false);
  assert.equal(settled[0]?.status, "failed");
});

test("sent but not recorded is reported loudly, not as success", async () => {
  const { outbox } = memoryOutbox({ finishError: "db down" });
  const r = await sendApproved("a1", { outbox, channel: channel(async () => ok({ providerMessageId: "P-1" })) });
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /sent.*not recorded.*msg-a1/);
});

test("the outbox channel contacts no one and reports no provider id", async () => {
  const r = await createOutboxChannel().send({ recipient: "FAKE", subject: "s", body: "b", language: "en" });
  assert.deepEqual(r, { ok: true, value: { providerMessageId: null } });
  assert.equal(createOutboxChannel().name, "outbox");
});
