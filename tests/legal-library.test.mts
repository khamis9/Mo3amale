import { test } from "node:test";
import assert from "node:assert/strict";
import { retrieveLegalPassages, prepareBriefEvidence, validateLegalReferences, type LegalSource } from "../lib/agent/legal-library.mts";

const source: LegalSource = {
  id: "FAKE-source", title: "FAKE legal retrieval test, not law", officialUrl: "https://example.invalid/FAKE",
  jurisdiction: "FAKE-jurisdiction", procedure: "FAKE-procedure", checkedOn: "2026-11-14",
  effectiveFrom: "2026-01-01", effectiveUntil: null, reviewedBy: "FAKE-reviewer", reviewed: true,
  sha256: "a".repeat(64), passages: [{ id: "FAKE-passage", article: "FAKE-1", text: "FAKE inheritance test passage" }],
};
const scope = { jurisdiction: "FAKE-jurisdiction", procedure: "FAKE-procedure", onDate: "2026-11-14" };

test("legal retrieval excludes unreviewed, future, expired and wrong-scope evidence", () => {
  for (const changed of [
    { reviewed: false }, { effectiveFrom: null }, { effectiveFrom: "2027-01-01" },
    { effectiveUntil: "2026-01-02" }, { procedure: "other" }, { jurisdiction: "other" },
  ]) assert.deepEqual(retrieveLegalPassages("inheritance", [{ ...source, ...changed }], scope), []);
  assert.equal(retrieveLegalPassages("inheritance", [source], scope).length, 1);
});

test("no brief can be prepared without reviewed evidence", () => {
  assert.throws(() => prepareBriefEvidence({}, []), /NO_REVIEWED_LEGAL_EVIDENCE/);
});

test("invented citations fail; existing references never prove legal correctness", () => {
  const evidence = retrieveLegalPassages("inheritance", [source], scope);
  assert.throws(() => validateLegalReferences([{ text: "FAKE claim", sourceId: "invented", passageId: "invented" }], evidence), /UNSUPPORTED_LEGAL_REFERENCE/);
  assert.equal(validateLegalReferences([{ text: "FAKE claim", sourceId: "FAKE-source", passageId: "FAKE-passage" }], evidence).legalCorrectnessVerified, false);
});
