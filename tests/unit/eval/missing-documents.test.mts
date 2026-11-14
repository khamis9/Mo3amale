import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { loadFakeBundle } from "../../../lib/eval/bundle.ts";
import { missingDocuments } from "../../../lib/eval/missing-documents.ts";

const bundle = async () => {
  const r = await loadFakeBundle(path.join(process.cwd(), "cases"), "FAKE-0001");
  assert.ok(r.ok, r.ok ? "" : r.error);
  return r.value;
};

test("documents already attached are not added again", async () => {
  const missing = missingDocuments([{ kind: "death-record", file_name: "death-record.png" }], await bundle());
  assert.deepEqual(missing.map((d) => d.fileName), ["family-record.png"]);
});

test("nothing missing returns an empty list", async () => {
  const existing = [
    { kind: "death-record", file_name: "death-record.png" },
    { kind: "family-record", file_name: "family-record.png" },
  ];
  assert.deepEqual(missingDocuments(existing, await bundle()), []);
});
