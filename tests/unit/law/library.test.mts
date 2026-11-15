import { test } from "node:test";
import assert from "node:assert/strict";
import { citableArticle, containsVerbatim, LegalLibrarySchema, type LegalLibrary } from "../../../lib/law/library.ts";

type Source = LegalLibrary["sources"][number];
const source = (o: Partial<Source> = {}): Source => ({
  id: "FAKE-src",
  title: "FAKE test text, not law",
  official_url: "https://example.invalid/FAKE",
  retrieved_on: "2026-11-01",
  sha256: "a".repeat(64),
  reviewed_by: "FAKE reviewer",
  reviewed_on: "2026-11-02",
  effective_from: "2026-01-01",
  effective_until: null,
  articles: [{ id: "FAKE-src:1", number: "1", text: "FAKE article: an heir must present the death record." }],
  ...o,
});
const library = (...sources: Source[]): LegalLibrary => LegalLibrarySchema.parse({ schema_version: 2, sources });
const ON = "2026-11-14";

test("a reviewed article in force is citable, with its source", () => {
  const r = citableArticle(library(source()), "FAKE-src:1", ON);
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.value.article.number, "1");
  assert.equal(r.value.source.id, "FAKE-src");
});

test("unknown, unreviewed, not yet in force, expired or reviewed later: not citable", () => {
  const cases: [string, Source][] = [
    ["unknown", source({ articles: [] })],
    ["no reviewer", source({ reviewed_by: null })],
    ["no review date", source({ reviewed_on: null })],
    ["reviewed after the date", source({ reviewed_on: "2026-12-01" })],
    ["no effective date", source({ effective_from: null })],
    ["not yet in force", source({ effective_from: "2027-01-01" })],
    ["expired", source({ effective_until: "2026-06-30" })],
  ];
  for (const [why, s] of cases) assert.equal(citableArticle(library(s), "FAKE-src:1", ON).ok, false, why);
});

test("the library rejects article ids that repeat across sources", () => {
  const twice = { schema_version: 2, sources: [source(), source({ id: "FAKE-src-2" })] };
  assert.equal(LegalLibrarySchema.safeParse(twice).success, false);
});

test("the library requires an https source URL and a sha256", () => {
  assert.equal(LegalLibrarySchema.safeParse({ schema_version: 2, sources: [source({ official_url: "http://x" })] }).success, false);
  assert.equal(LegalLibrarySchema.safeParse({ schema_version: 2, sources: [source({ sha256: "abc" })] }).success, false);
});

test("containsVerbatim: the span must really be in the text (NFC, whitespace-insensitive)", () => {
  const text = "FAKE article: an heir must  present\nthe death record.";
  assert.equal(containsVerbatim(text, "an heir must present the death record"), true);
  assert.equal(containsVerbatim(text, "an heir may present the death record"), false);
  assert.equal(containsVerbatim(text, "   "), false);
  assert.equal(containsVerbatim("café", "café"), true);
});
