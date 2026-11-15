import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { loadExpected, loadFakeBundle } from "../../../lib/eval/bundle.ts";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

type Doc = { id: string; kind: string; is_fake: boolean; pages: { number: number; file: string; sha256: string }[] };
const page = (file: string, bytes = PNG) => ({ number: 1, file, sha256: sha(bytes) });

/** A cases/ dir holding FAKE-9001 with one page file. */
async function fixture(o: { manifest?: Record<string, unknown>; docs?: Doc[]; bytes?: Uint8Array } = {}) {
  const casesDir = await mkdtemp(path.join(tmpdir(), "mo3amle-cases-"));
  const dir = path.join(casesDir, "FAKE-9001");
  await mkdir(dir);
  await writeFile(path.join(dir, "death-record.png"), o.bytes ?? PNG);
  const docs = o.docs ?? [{ id: "FAKE-9001-death-record", kind: "death-record", is_fake: true, pages: [page("death-record.png")] }];
  const manifest = { reference: "FAKE-9001", category: "alpha", is_fake: true, documents: docs, ...o.manifest };
  await writeFile(path.join(dir, "manifest.json"), JSON.stringify(manifest));
  return casesDir;
}

test("loads the real FAKE-0001 bundle as pipeline documents with their bytes", async () => {
  const r = await loadFakeBundle(path.join(process.cwd(), "cases"), "FAKE-0001");
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.value.category, "inheritance_deed");
  assert.deepEqual(r.value.documents.map((d) => d.kind), ["death-record", "family-record"]);
  assert.ok(r.value.documents.every((d) => d.mimeType === "image/png" && r.value.files[d.storagePath as string]?.length > 0));
});

test("loads the real FAKE-0001 labels", async () => {
  const r = await loadExpected(path.join(process.cwd(), "cases"), "FAKE-0001");
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.value.status, "review_required");
});

test("a valid fixture loads", async () => {
  const r = await loadFakeBundle(await fixture(), "FAKE-9001");
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.value.documents[0].id, "FAKE-9001-death-record");
});

test("a reference that is not FAKE-NNNN is refused before touching the disk", async () => {
  for (const bad of ["../FAKE-9001", "REAL-0001", "FAKE-1"]) {
    const r = await loadFakeBundle(await fixture(), bad);
    assert.equal(r.ok, false, bad);
  }
});

test("a bundle or document not labelled FAKE is refused", async () => {
  assert.equal((await loadFakeBundle(await fixture({ manifest: { is_fake: false } }), "FAKE-9001")).ok, false);
  const docs = [{ id: "FAKE-9001-d", kind: "death-record", is_fake: false, pages: [page("death-record.png")] }];
  assert.equal((await loadFakeBundle(await fixture({ docs }), "FAKE-9001")).ok, false);
});

test("a page whose bytes do not match its sha256 is refused", async () => {
  const docs = [{ id: "FAKE-9001-d", kind: "death-record", is_fake: true, pages: [{ number: 1, file: "death-record.png", sha256: "0".repeat(64) }] }];
  const r = await loadFakeBundle(await fixture({ docs }), "FAKE-9001");
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /sha256/);
});

test("a page that is not a PNG is refused", async () => {
  const notPng = new Uint8Array([1, 2, 3]);
  const docs = [{ id: "FAKE-9001-d", kind: "death-record", is_fake: true, pages: [page("death-record.png", notPng)] }];
  assert.equal((await loadFakeBundle(await fixture({ docs, bytes: notPng }), "FAKE-9001")).ok, false);
});

test("a page path leaving the case folder is refused", async () => {
  const docs = [{ id: "FAKE-9001-d", kind: "death-record", is_fake: true, pages: [page("../FAKE-9001/death-record.png")] }];
  const r = await loadFakeBundle(await fixture({ docs }), "FAKE-9001");
  assert.equal(r.ok, false);
});
