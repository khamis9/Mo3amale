import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTimeline, recall, type MemoryItem } from "../../../lib/agent/memory.ts";

const item = (o: Partial<MemoryItem>): MemoryItem => ({
  kind: "fact", text: "FAKE fact", eventDate: null, documentId: null, quote: null, quoteVerified: false, createdAt: "2026-11-15T00:00:00Z", ...o,
});

test("the timeline merges document dates, read dates and remembered events, oldest first, without duplicates", () => {
  const events = buildTimeline({
    documents: [{ id: "d1", name: "death-record.png" }, { id: "d2", name: "family-record.png" }],
    read: [
      { documentId: "d1", readable: true, reason: null, kindGuess: "death record", language: "en", issueDate: "2026-03-01", summary: "" },
      { documentId: "d2", readable: true, reason: null, kindGuess: null, language: "en", issueDate: "not a date", summary: "" },
    ],
    extracted: [
      { key: "death_date", label: "Date of death", value: "2026-02-14", documentId: "d1" },
      { key: "death_date", label: "Date of death", value: "2026-02-14", documentId: "d1" },
      { key: "deceased_name", label: "Deceased", value: "FAKE Layla", documentId: "d1" },
    ],
    memory: [item({ text: "Client visited the office", eventDate: "2026-11-10" }), item({ text: "No date" })],
  });
  assert.deepEqual(events.map((e) => [e.date, e.source]), [
    ["2026-02-14", "extracted"],
    ["2026-03-01", "document"],
    ["2026-11-10", "memory"],
  ]);
  assert.equal(events[0].what, "Date of death (death-record.png)");
});

test("recall shows the latest turns and every remembered item, marking unchecked quotes", () => {
  const text = recall({
    messages: Array.from({ length: 12 }, (_, i) => ({ role: i % 2 ? "barry" : "lawyer", body: `turn ${i}`, createdAt: "", detail: {} }) as const),
    items: [item({ kind: "decision", text: "File in Beirut", eventDate: "2026-11-12" }), item({ text: "Quoted", documentId: "d1", quote: "x", quoteVerified: false })],
  });
  assert.doesNotMatch(text, /turn 5\b/); // only the last 6 turns
  assert.match(text, /Lawyer: turn 6/);
  assert.match(text, /- decision \(2026-11-12\): File in Beirut/);
  assert.match(text, /quote not found/);
  assert.match(text, /context only, not evidence/);
});

test("earlier turns are clipped short: the lawyer's words get more room than Barry's", () => {
  const text = recall({
    messages: [
      { role: "lawyer", body: "L".repeat(2000), createdAt: "", detail: {} },
      { role: "barry", body: "B".repeat(2000), createdAt: "", detail: {} },
    ],
    items: [],
  });
  assert.match(text, /Lawyer: L{600}… \(cut\)/);
  assert.match(text, /Barry: B{400}… \(cut\)/);
});

test("an empty memory says so plainly", () => {
  const text = recall({ messages: [], items: [] });
  assert.match(text, /no earlier conversation/);
  assert.match(text, /nothing yet/);
});
