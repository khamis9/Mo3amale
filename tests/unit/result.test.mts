import { test } from "node:test";
import assert from "node:assert/strict";
import { fail, ok } from "../../lib/result.ts";

test("ok wraps a value", () => assert.deepEqual(ok(3), { ok: true, value: 3 }));
test("fail carries the message", () => assert.deepEqual(fail("nope"), { ok: false, error: "nope" }));
