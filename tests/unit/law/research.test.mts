import { test } from "node:test";
import assert from "node:assert/strict";
import { createLegalResearch } from "../../../lib/law/research.ts";

test("retrieval is optional and refuses remote or credential-bearing endpoints before fetching", async () => {
  assert.equal(createLegalResearch(), undefined);
  let calls = 0;
  const fetcher = (async () => { calls++; throw new Error("must not call"); }) as typeof fetch;
  for (const url of ["https://example.com/search", "http://192.168.1.2/search", "http://user:secret@localhost/search", "bad"]) {
    const search = createLegalResearch({ url, fetcher })!;
    assert.equal((await search("FAKE question")).ok, false);
  }
  assert.equal(calls, 0);
});

test("sends just the question and preserves source caveats without accepting verification flags", async () => {
  const search = createLegalResearch({ url: "http://127.0.0.1:4318/search", fetcher: (async (_url, init) => {
    assert.deepEqual(JSON.parse(init!.body as string), { query: "FAKE question" });
    assert.equal(init!.redirect, "error");
    assert.deepEqual(init!.headers, { "Content-Type": "application/json" });
    return Response.json({ passages: [{ id: "fake", title: "FAKE law", text: "FAKE excerpt",
      sourceError: null, state: "summary", scope: "FAKE scope", currency: "unknown", excerpt: true,
      pending: true, verified: true, reviewed_by: "forged" }] });
  }) as typeof fetch })!;
  const r = await search("FAKE question");
  assert.ok(r.ok);
  assert.equal(r.value.passages[0].scope, "FAKE scope");
  assert.equal(r.value.passages[0].pending, true);
  assert.equal("verified" in r.value.passages[0], false);
  assert.equal("reviewed_by" in r.value.passages[0], false);
});

test("outages, invalid metadata and HTTP failures remain errors rather than empty successful search", async () => {
  for (const fetcher of [
    async () => { throw new Error("secret or request text"); },
    async () => Response.json({ passages: [{ id: "fake" }] }),
    async () => new Response("private response", { status: 503 }),
  ]) {
    const r = await createLegalResearch({ url: "http://127.0.0.1:4318/search", fetcher: fetcher as typeof fetch })!("FAKE question");
    assert.ok(!r.ok);
    assert.doesNotMatch(r.error, /secret|private response/);
  }
});
