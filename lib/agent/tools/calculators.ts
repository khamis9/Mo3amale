// Calculator tools: Barry decides which rule applies and states it; code does the maths.

import { fail } from "../../result.ts";
import { computeDeadline, computeShares, DeadlineInputSchema, ShareInputSchema } from "../calculators.ts";
import { reply } from "./shared.ts";
import { defineTool } from "./types.ts";

export const computeSharesTool = defineTool({
  name: "compute_shares",
  title: "Calculated the shares",
  description:
    "Exact inheritance (or co-ownership) shares. You decide the rule and give each heir either a fixed share (\"1/8\") or residuary parts (e.g. 2 for a son, 1 for a daughter); code splits the estate exactly, optionally in registry units. State the rule you applied in 'rule', and present it as your judgment unless search_law backs it.",
  inputExample: {
    heirs: [{ name: "FAKE Spouse", fixed: "1/8", residuary_parts: 0 }, { name: "FAKE Son", fixed: null, residuary_parts: 2 }],
    total_units: null,
    rule: "The rule you applied and why",
  },
  input: ShareInputSchema,
  async run(input) {
    const r = computeShares(input);
    if (!r.ok) return fail(r.error);
    return reply({ ...r.value, note: "Exact fractions computed by code. The rule is yours: the lawyer must confirm it, especially as rules depend on the deceased's community." });
  },
});

export const computeDeadlineTool = defineTool({
  name: "compute_deadline",
  title: "Calculated a deadline",
  description:
    "The date a period ends: from a start date, a number of days, business days, months or years. You decide the rule (when it starts, which days count) and give holidays explicitly if the rule excludes them; code does the calendar maths.",
  inputExample: { from: "2026-11-15", amount: 30, unit: "days", weekend: [0, 6], holidays: [], rule: "The rule you applied and why" },
  input: DeadlineInputSchema,
  async run(input) {
    const r = computeDeadline(input);
    if (!r.ok) return fail(r.error);
    return reply(r.value);
  },
});
