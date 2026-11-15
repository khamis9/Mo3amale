import { test } from "node:test";
import assert from "node:assert/strict";
import { approvalFor } from "../../../lib/agent/stage-effects.ts";
import { SendMessagePayloadSchema } from "../../../lib/messaging/channel.ts";

const draft = {
  kind: "client_request" as const,
  templateId: "client_request.en",
  language: "en" as const,
  recipient: "FAKE Client",
  subject: "File FAKE-0002",
  body: "Dear FAKE Client:\n- Family civil status record",
  items: ["Family civil status record"],
};

test("the payload the pipeline files is exactly what the sender accepts", () => {
  const request = approvalFor(draft);
  assert.equal(request.action, "send_message");
  const parsed = SendMessagePayloadSchema.safeParse(request.payload);
  assert.ok(parsed.success, JSON.stringify(parsed.error?.issues));
  assert.equal(parsed.data.body, draft.body);
});

test("the summary says what is sent and to whom", () => {
  assert.equal(approvalFor(draft).summary, "Send a client request to FAKE Client (1 item)");
});
