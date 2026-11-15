// Generic, pure checks run against a playbook: are the required documents there,
// was every required field found, do documents agree, are dates real dates.
// Passing means "consistent", never "verified": only a paralegal verifies (rule 5).

export const CHECK_TYPES = ["required_document", "required_field", "consistent", "date_format"] as const;
export type CheckType = (typeof CHECK_TYPES)[number];
export type CheckStatus = "pass" | "warn" | "fail";

export interface CheckResult {
  key: string; // `${type}:${subject}`, unique within a run
  type: CheckType;
  subject: string; // a document kind or a field key
  status: CheckStatus;
  detail: string;
}

/** A field's value once every document has been compared. null = none, or documents disagree. */
export interface ConsolidatedField {
  key: string;
  value: string | null;
  documentIds: string[]; // documents that showed a value
}

interface FieldRule {
  key: string;
  required: boolean;
  format: "text" | "date" | "id_number" | "amount";
}

interface Observation {
  key: string;
  value: string | null;
  documentId: string;
}

function result(type: CheckType, subject: string, status: CheckStatus, detail: string): CheckResult {
  return { key: `${type}:${subject}`, type, subject, status, detail };
}

/** One check per required kind: passes when the file holds at least one document of it. */
export function checkRequiredDocuments(required: { kind: string }[], documents: { kind: string }[]): CheckResult[] {
  return required.map(({ kind }) =>
    documents.some((d) => d.kind === kind)
      ? result("required_document", kind, "pass", "present in the file")
      : result("required_document", kind, "fail", "no document of this kind in the file"),
  );
}

/** True only for a real calendar date written YYYY-MM-DD. */
export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Consolidates each field across documents and checks it. A conflict or bad
 *  date leaves the value null: the code never picks a winner. */
export function checkFields(rules: FieldRule[], observations: Observation[]): { fields: ConsolidatedField[]; checks: CheckResult[] } {
  const fields: ConsolidatedField[] = [];
  const checks: CheckResult[] = [];
  for (const rule of rules) {
    const shown = observations.filter((o) => o.key === rule.key && o.value !== null);
    const values = [...new Set(shown.map((o) => o.value as string))];
    const documentIds = [...new Set(shown.map((o) => o.documentId))];
    let value: string | null = values.length === 1 ? values[0] : null;

    if (values.length > 1) {
      // Not also "missing": the lawyer needs to see the disagreement, not a second flag.
      checks.push(result("consistent", rule.key, "fail", `${values.length} different values across ${documentIds.join(", ")}`));
    } else if (values.length === 0) {
      if (rule.required) checks.push(result("required_field", rule.key, "fail", "not found on any document"));
    } else {
      if (rule.required) checks.push(result("required_field", rule.key, "pass", `found on ${documentIds.join(", ")}`));
      if (documentIds.length > 1) checks.push(result("consistent", rule.key, "pass", `same value on ${documentIds.join(", ")}`));
      if (rule.format === "date") {
        const real = isCalendarDate(values[0]);
        checks.push(result("date_format", rule.key, real ? "pass" : "fail", real ? "YYYY-MM-DD" : "not a real YYYY-MM-DD date"));
        if (!real) value = null;
      }
    }
    fields.push({ key: rule.key, value, documentIds: value === null ? [] : documentIds });
  }
  return { fields, checks };
}
