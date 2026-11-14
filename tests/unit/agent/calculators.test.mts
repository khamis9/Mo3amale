import { test } from "node:test";
import assert from "node:assert/strict";
import { computeDeadline, computeShares, parseFraction, ShareInputSchema, DeadlineInputSchema } from "../../../lib/agent/calculators.ts";

const shares = (o: unknown) => computeShares(ShareInputSchema.parse(o));
const deadline = (o: unknown) => computeDeadline(DeadlineInputSchema.parse(o));

test("parseFraction is exact and rejects anything that isn't a fraction", () => {
  assert.deepEqual(parseFraction("3/24"), { n: BigInt(1), d: BigInt(8) });
  assert.deepEqual(parseFraction("0.5"), { n: BigInt(1), d: BigInt(2) });
  assert.equal(parseFraction("1/0"), null);
  assert.equal(parseFraction("a third"), null);
});

test("fixed shares first, then the remainder by residuary parts, exactly, also in registry units", () => {
  const r = shares({
    heirs: [
      { name: "FAKE Spouse", fixed: "1/8" },
      { name: "FAKE Son", residuary_parts: 2 },
      { name: "FAKE Daughter", residuary_parts: 1 },
    ],
    total_units: 2400,
    rule: "FAKE rule stated by Barry",
  });
  assert.ok(r.ok);
  assert.deepEqual(r.value.shares.map((s) => [s.fraction, s.units]), [["1/8", "300"], ["7/12", "1400"], ["7/24", "700"]]);
  assert.equal(r.value.shares[1].percent, "58.3333%");
  assert.equal(r.value.unassigned, "0");
});

test("a share that doesn't divide the units evenly is kept as an exact fraction, never rounded", () => {
  const r = shares({ heirs: [{ name: "A", residuary_parts: 1 }, { name: "B", residuary_parts: 1 }, { name: "C", residuary_parts: 1 }], total_units: 100, rule: "FAKE" });
  assert.ok(r.ok);
  assert.deepEqual(r.value.shares.map((s) => s.units), ["100/3", "100/3", "100/3"]);
});

test("fixed shares above the whole estate fail and leave the legal question to the lawyer", () => {
  const r = shares({ heirs: [{ name: "A", fixed: "2/3" }, { name: "B", fixed: "1/2" }], rule: "FAKE" });
  assert.ok(!r.ok && /7\/6.*legal question/.test(r.error));
  assert.throws(() => ShareInputSchema.parse({ heirs: [{ name: "A", fixed: "1/2", residuary_parts: 1 }], rule: "FAKE" }));
});

test("with no residuary heir, what is left stays unassigned and is reported", () => {
  const r = shares({ heirs: [{ name: "A", fixed: "1/2" }], rule: "FAKE" });
  assert.ok(r.ok);
  assert.equal(r.value.unassigned, "1/2");
});

test("deadlines: days, business days around a weekend, and months clamped to the month's end", () => {
  const d = deadline({ from: "2026-11-13", amount: 30, unit: "days", rule: "FAKE" });
  assert.ok(d.ok);
  assert.equal(d.value.deadline, "2026-12-13");
  assert.match(d.value.note ?? "", /non-working day/); // 13 Dec 2026 is a Sunday

  const b = deadline({ from: "2026-11-13", amount: 3, unit: "business_days", holidays: ["2026-11-17"], rule: "FAKE" }); // Friday
  assert.ok(b.ok);
  assert.equal(b.value.deadline, "2026-11-19"); // Mon 16, (Tue 17 off), Wed 18, Thu 19

  const m = deadline({ from: "2026-01-31", amount: 1, unit: "months", rule: "FAKE" });
  assert.ok(m.ok);
  assert.equal(m.value.deadline, "2026-02-28");
});

test("an impossible date is refused", () => {
  const r = deadline({ from: "2026-02-30", amount: 1, unit: "days", rule: "FAKE" });
  assert.ok(!r.ok);
});
