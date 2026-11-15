// Calculators: Barry chooses the rule, code does the arithmetic. Pure.
// Shares use exact fractions (no rounding); deadlines use calendar dates in UTC so a
// time zone can never move a day. Neither decides any law: the rule comes in as input.

import { z } from "zod";

// ---------------------------------------------------------------- shares

/** An exact fraction n/d with d > 0, always reduced. */
export interface Fraction {
  n: bigint;
  d: bigint;
}

function gcd(a: bigint, b: bigint): bigint {
  a = a < BigInt(0) ? -a : a;
  b = b < BigInt(0) ? -b : b;
  while (b) [a, b] = [b, a % b];
  return a || BigInt(1);
}

function frac(n: bigint, d: bigint): Fraction {
  if (d === BigInt(0)) throw new Error("zero denominator");
  const g = gcd(n, d);
  const s = d < BigInt(0) ? -BigInt(1) : BigInt(1);
  return { n: (s * n) / g, d: (s * d) / g };
}

const add = (a: Fraction, b: Fraction) => frac(a.n * b.d + b.n * a.d, a.d * b.d);
const sub = (a: Fraction, b: Fraction) => frac(a.n * b.d - b.n * a.d, a.d * b.d);
const mul = (a: Fraction, b: Fraction) => frac(a.n * b.n, a.d * b.d);
const cmp = (a: Fraction, b: Fraction) => (a.n * b.d === b.n * a.d ? 0 : a.n * b.d < b.n * a.d ? -1 : 1);

/** "1/8", "3/24", "1" or "0.5" as an exact fraction; null when it isn't one. */
export function parseFraction(text: string): Fraction | null {
  const t = text.trim();
  const m = /^(\d+)\s*\/\s*(\d+)$/.exec(t);
  if (m) return BigInt(m[2]) === BigInt(0) ? null : frac(BigInt(m[1]), BigInt(m[2]));
  const dec = /^(\d+)(?:\.(\d{1,6}))?$/.exec(t);
  if (!dec) return null;
  const scale = BigInt(10) ** BigInt(dec[2]?.length ?? 0);
  return frac(BigInt(dec[1] + (dec[2] ?? "")), scale);
}

export const ShareInputSchema = z
  .object({
    heirs: z
      .array(
        z
          .object({
            name: z.string().min(1).max(120),
            // A fixed share of the estate ("1/8"), or residuary parts (e.g. 2 for a son, 1 for a daughter).
            fixed: z.string().max(20).nullable().default(null),
            residuary_parts: z.number().int().min(0).max(1000).default(0),
          })
          .strict()
          .refine((h) => (h.fixed === null) !== (h.residuary_parts === 0), "give each heir either a fixed share or residuary parts"),
      )
      .min(1)
      .max(60),
    /** Units the result is also expressed in (e.g. the shares a property is registered in). */
    total_units: z.number().int().min(1).max(1_000_000).nullable().default(null),
    rule: z.string().min(3).max(500), // the rule Barry applied, shown with the result
  })
  .strict();
export type ShareInput = z.infer<typeof ShareInputSchema>;

export interface ShareResult {
  shares: { name: string; fraction: string; percent: string; units: string | null }[];
  unassigned: string; // what no heir takes, as a fraction ("0" when fully assigned)
  rule: string;
}

function show(f: Fraction): string {
  return f.d === BigInt(1) ? `${f.n}` : `${f.n}/${f.d}`;
}

function percent(f: Fraction): string {
  const scaled = (f.n * BigInt(1000000)) / f.d; // 4 decimals of a percent
  const s = scaled.toString().padStart(5, "0");
  return `${s.slice(0, -4)}.${s.slice(-4)}%`;
}

/** Splits an estate: fixed shares first, the remainder by residuary parts. Exact; fails if fixed shares exceed the whole. */
export function computeShares(input: ShareInput): { ok: true; value: ShareResult } | { ok: false; error: string } {
  const one: Fraction = { n: BigInt(1), d: BigInt(1) };
  const fixed = input.heirs.map((h) => (h.fixed === null ? null : parseFraction(h.fixed)));
  const bad = input.heirs.find((h, i) => h.fixed !== null && fixed[i] === null);
  if (bad) return { ok: false, error: `"${bad.fixed}" for ${bad.name} is not a fraction like 1/8` };

  let used: Fraction = { n: BigInt(0), d: BigInt(1) };
  for (const f of fixed) if (f) used = add(used, f);
  if (cmp(used, one) > 0) {
    return { ok: false, error: `the fixed shares add up to ${show(used)}, more than the whole estate. Which reduction applies is a legal question for the lawyer.` };
  }
  const residue = sub(one, used);
  const parts = BigInt(input.heirs.reduce((s, h) => s + h.residuary_parts, 0));
  const result = input.heirs.map((h, i) => fixed[i] ?? (parts > BigInt(0) ? mul(residue, frac(BigInt(h.residuary_parts), parts)) : { n: BigInt(0), d: BigInt(1) }));
  const unassigned = parts > BigInt(0) ? { n: BigInt(0), d: BigInt(1) } : residue;
  const total = input.total_units === null ? null : BigInt(input.total_units);

  return {
    ok: true,
    value: {
      shares: input.heirs.map((h, i) => ({
        name: h.name,
        fraction: show(result[i]),
        percent: percent(result[i]),
        units: total === null ? null : show(mul(result[i], { n: total, d: BigInt(1) })),
      })),
      unassigned: show(unassigned),
      rule: input.rule,
    },
  };
}

// ---------------------------------------------------------------- deadlines

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export const DeadlineInputSchema = z
  .object({
    from: z.string().regex(ISO, "must be YYYY-MM-DD"),
    amount: z.number().int().min(0).max(3650),
    unit: z.enum(["days", "business_days", "months", "years"]),
    /** Days of the week that don't count as business days (0 = Sunday ... 6 = Saturday). */
    weekend: z.array(z.number().int().min(0).max(6)).max(6).default([0, 6]),
    /** Holidays that don't count, if the rule says so. None are assumed. */
    holidays: z.array(z.string().regex(ISO)).max(100).default([]),
    rule: z.string().min(3).max(500),
  })
  .strict();
export type DeadlineInput = z.infer<typeof DeadlineInputSchema>;

function toDate(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

function iso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** The date a period ends on. Months and years clamp to the month's last day (31 Jan + 1 month = 28/29 Feb). */
export function computeDeadline(input: DeadlineInput): { ok: true; value: { deadline: string; weekday: string; rule: string; note: string | null } } | { ok: false; error: string } {
  const start = toDate(input.from);
  if (Number.isNaN(start.getTime()) || iso(start) !== input.from) return { ok: false, error: `${input.from} is not a real date` };
  let end = new Date(start);
  if (input.unit === "days") end.setUTCDate(end.getUTCDate() + input.amount);
  else if (input.unit === "business_days") {
    const off = new Set(input.holidays);
    for (let left = input.amount; left > 0; ) {
      end.setUTCDate(end.getUTCDate() + 1);
      if (!input.weekend.includes(end.getUTCDay()) && !off.has(iso(end))) left--;
    }
  } else {
    const months = input.unit === "months" ? input.amount : input.amount * 12;
    const y = start.getUTCFullYear();
    const m = start.getUTCMonth() + months;
    const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    end = new Date(Date.UTC(y, m, Math.min(start.getUTCDate(), lastDay)));
  }
  const weekday = end.toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
  const falls = input.unit !== "business_days" && (input.weekend.includes(end.getUTCDay()) || input.holidays.includes(iso(end)));
  return {
    ok: true,
    value: {
      deadline: iso(end),
      weekday,
      rule: input.rule,
      note: falls ? "This falls on a non-working day. Whether it moves to the next working day is a legal question for the lawyer." : null,
    },
  };
}
