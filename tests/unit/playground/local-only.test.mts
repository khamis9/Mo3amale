import { test } from "node:test";
import assert from "node:assert/strict";
import { isLocalRequest } from "../../../scripts/playground/local-only.ts";

test("loopback hosts on the port are local", () => {
  assert.equal(isLocalRequest("127.0.0.1:4317", 4317), true);
  assert.equal(isLocalRequest("localhost:4317", 4317), true);
});

test("another host, another port or no Host header is refused", () => {
  for (const host of ["evil.example", "evil.example:4317", "127.0.0.1:80", "127.0.0.1", "localhost.evil.example:4317", undefined]) {
    assert.equal(isLocalRequest(host, 4317), false, String(host));
  }
});
