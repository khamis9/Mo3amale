/**
 * DB-free tests for the approvals view logic (lib/queries/approval-view.ts).
 *   node --test tests/ui/approval-view.test.mts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { approvalStateOf, describeApproval, isOpenApproval, rawPayload } from "../../lib/queries/approval-view.ts";

test("state comes from status + consumed_at only", () => {
  assert.equal(approvalStateOf({ status: "pending", consumed_at: null }), "pending");
  assert.equal(approvalStateOf({ status: "approved", consumed_at: null }), "approved");
  assert.equal(approvalStateOf({ status: "approved", consumed_at: "2026-11-14T10:00:00Z" }), "executed");
  assert.equal(approvalStateOf({ status: "rejected", consumed_at: null }), "rejected");
});

test("pending tab holds undecided and approved-but-not-run rows", () => {
  assert.equal(isOpenApproval({ status: "pending", consumed_at: null }), true);
  assert.equal(isOpenApproval({ status: "approved", consumed_at: null }), true);
  assert.equal(isOpenApproval({ status: "approved", consumed_at: "2026-11-14T10:00:00Z" }), false);
  assert.equal(isOpenApproval({ status: "rejected", consumed_at: null }), false);
});

test("send_message shows the payload text word for word", () => {
  const view = describeApproval("send_message", { to: "FAKE Client", channel: "whatsapp", body: "نص تجريبي FAKE" }, { caseRef: "FAKE-0001" });
  assert.equal(view.kind, "known");
  if (view.kind !== "known") return;
  assert.deepEqual(view.fields.find((f) => f.label === "Message")?.value, "نص تجريبي FAKE");
  assert.match(view.headline, /FAKE-0001/);
});

test("a payload without the fields the database needs falls back to raw JSON", () => {
  assert.equal(describeApproval("send_message", { to: "x" }).kind, "raw");
  assert.equal(describeApproval("record_payment", { payment_id: "p" }).kind, "raw");
  assert.equal(describeApproval("archive", { archive_path: "a" }).kind, "raw");
});

test("unknown action types fall back to raw JSON", () => {
  const view = describeApproval("wire_transfer", { amount: 1 });
  assert.equal(view.kind, "raw");
  assert.equal(rawPayload({ amount: 1 }), '{\n  "amount": 1\n}');
});

test("record_payment shows amount, receipt and the payment's currency when known", () => {
  const view = describeApproval(
    "record_payment",
    { payment_id: "00000000-0000-4000-8000-000000000001", paid_amount: 100, receipt_reference: "FAKE-R-1" },
    { payment: { required_amount: 100, currency: "USD" } }
  );
  assert.equal(view.kind, "known");
  if (view.kind !== "known") return;
  assert.equal(view.fields.find((f) => f.label === "Amount paid")?.value, "100 USD");
});
