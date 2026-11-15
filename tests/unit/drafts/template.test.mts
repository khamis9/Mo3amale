import { test } from "node:test";
import assert from "node:assert/strict";
import { placeholdersIn, renderTemplate, TEMPLATE_PLACEHOLDERS } from "../../../lib/drafts/template.ts";

const values = { client_name: "FAKE Sami Haddad", reference: "FAKE-0002", items: "- Family record\n- Applicant name" };

test("renders every known placeholder", () => {
  const r = renderTemplate("Dear {{client_name}}, file {{reference}}:\n{{items}}", values);
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.value, "Dear FAKE Sami Haddad, file FAKE-0002:\n- Family record\n- Applicant name");
});

test("a placeholder used twice is filled both times; spaces inside braces are allowed", () => {
  const r = renderTemplate("{{ reference }} / {{reference}}", values);
  assert.ok(r.ok);
  assert.equal(r.value, "FAKE-0002 / FAKE-0002");
});

test("an unknown placeholder fails instead of leaking braces to a client", () => {
  const r = renderTemplate("Pay {{fee_amount}}", values);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /fee_amount/);
});

test("a value that itself contains braces is inserted literally, never expanded again", () => {
  const r = renderTemplate("Dear {{client_name}}", { ...values, client_name: "{{reference}}" });
  assert.ok(r.ok);
  assert.equal(r.value, "Dear {{reference}}");
});

test("placeholdersIn lists the distinct placeholders of a template", () => {
  assert.deepEqual(placeholdersIn("{{a}} {{ b }} {{a}}"), ["a", "b"]);
  assert.deepEqual([...TEMPLATE_PLACEHOLDERS].sort(), ["client_name", "items", "reference"]);
});
