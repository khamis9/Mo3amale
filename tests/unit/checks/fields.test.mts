import { test } from "node:test";
import assert from "node:assert/strict";
import { checkFields, checkRequiredDocuments, isCalendarDate } from "../../../lib/checks/fields.ts";

type Format = "text" | "date" | "id_number" | "amount";
const field = (key: string, o: { required?: boolean; format?: Format } = {}) => ({
  key,
  required: o.required ?? true,
  format: o.format ?? ("text" as Format),
});
const seen = (key: string, value: string | null, documentId: string) => ({ key, value, documentId });
const failing = (checks: { key: string; status: string }[]) => checks.filter((c) => c.status === "fail").map((c) => c.key);

test("required documents: a kind present passes, a kind absent fails", () => {
  const checks = checkRequiredDocuments([{ kind: "death-record" }, { kind: "family-record" }], [{ kind: "death-record" }]);
  assert.deepEqual(
    checks.map((c) => `${c.key}=${c.status}`),
    ["required_document:death-record=pass", "required_document:family-record=fail"],
  );
});

test("one value seen on two documents: consolidated, required and consistent pass", () => {
  const r = checkFields([field("name")], [seen("name", "FAKE Marie", "d1"), seen("name", "FAKE Marie", "d2")]);
  assert.deepEqual(r.fields, [{ key: "name", value: "FAKE Marie", documentIds: ["d1", "d2"] }]);
  assert.deepEqual(failing(r.checks), []);
  assert.deepEqual(r.checks.map((c) => c.key), ["required_field:name", "consistent:name"]);
});

test("two different values: consistency fails, no value is chosen, not also reported missing", () => {
  const r = checkFields([field("reg")], [seen("reg", "FAKE-REG-1", "d1"), seen("reg", "FAKE-REG-9", "d2")]);
  assert.equal(r.fields[0].value, null);
  assert.deepEqual(failing(r.checks), ["consistent:reg"]);
  assert.match(r.checks.find((c) => c.key === "consistent:reg")?.detail ?? "", /d1.*d2/);
});

test("a required field nobody found fails; an optional one raises nothing", () => {
  const r = checkFields(
    [field("a"), field("b", { required: false })],
    [seen("a", null, "d1"), seen("b", null, "d1")],
  );
  assert.deepEqual(failing(r.checks), ["required_field:a"]);
  assert.deepEqual(r.fields.map((f) => f.value), [null, null]);
  assert.equal(r.checks.some((c) => c.subject === "b"), false);
});

test("an abstention next to a value is not a conflict", () => {
  const r = checkFields([field("name")], [seen("name", null, "d1"), seen("name", "FAKE Marie", "d2")]);
  assert.equal(r.fields[0].value, "FAKE Marie");
  assert.deepEqual(r.fields[0].documentIds, ["d2"]);
  assert.deepEqual(failing(r.checks), []);
});

test("a date that is not a real YYYY-MM-DD fails and is not kept", () => {
  const r = checkFields([field("d", { format: "date" })], [seen("d", "2026-02-30", "d1")]);
  assert.equal(r.fields[0].value, null);
  assert.deepEqual(failing(r.checks), ["date_format:d"]);
});

test("a valid date passes the format check", () => {
  const r = checkFields([field("d", { format: "date" })], [seen("d", "2026-01-12", "d1")]);
  assert.equal(r.fields[0].value, "2026-01-12");
  assert.deepEqual(failing(r.checks), []);
  assert.ok(r.checks.some((c) => c.key === "date_format:d" && c.status === "pass"));
});

test("isCalendarDate rejects impossible and badly shaped dates", () => {
  for (const ok of ["2026-01-12", "2024-02-29"]) assert.equal(isCalendarDate(ok), true, ok);
  for (const bad of ["2026-02-30", "2025-02-29", "12/01/2026", "2026-1-12", "2026-01-12T00:00"]) {
    assert.equal(isCalendarDate(bad), false, bad);
  }
});
