import { test } from "node:test";
import assert from "node:assert/strict";
import { investigateStage } from "../../../lib/agent/stages/investigate.ts";
import { checkFields, checkRequiredDocuments } from "../../../lib/checks/fields.ts";
import type { CaseState, Exception, ExtractedField, RunContext, StageStatus } from "../../../lib/agent/stages/types.ts";
import { doc, fakeCtx, state } from "./helpers.mts";

type Field = RunContext["config"]["categories"][string]["output_form"]["fields"][number];
const NAME: Field = { key: "name", label: "Deceased name", sources: ["family-record", "death-record"], required: true, format: "text", variant_anchors: ["registry_id"] };
const REGISTRY: Field = { key: "registry_id", label: "Registry id", sources: ["death-record", "family-record"], required: true, format: "text" };
const REQUIRED = [{ kind: "death-record", label: "Death record", original_required: null, copies: null, conditions: null }];

function ctxWith(fields: Field[] = [NAME, REGISTRY]): RunContext {
  const { ctx } = fakeCtx(() => new Error("the investigate stage must not call a model"));
  ctx.config.categories.alpha.output_form.fields = fields;
  ctx.config.categories.alpha.required_documents = REQUIRED;
  return ctx;
}

const obs = (key: string, value: string | null, documentId: string): ExtractedField => ({
  key, value, documentId, page: value ? 1 : null, quote: value,
});

function afterChecks(observed: ExtractedField[], o: { fields?: Field[]; status?: StageStatus; kinds?: string[] } = {}): CaseState {
  const kinds = o.kinds ?? ["death-record", "family-record"];
  const s = state(kinds.map((kind, i) => doc(`d${i + 1}`, { kind })));
  s.results.classify = { status: "done", data: { category: "alpha", rawCategory: "alpha", confidence: 0.9, reason: "" } };
  s.results.extract = { status: "done", data: { fields: observed, skipped: [] } };
  const checked = checkFields(o.fields ?? [NAME, REGISTRY], observed);
  s.results.check = {
    status: o.status ?? "done",
    data: { fields: checked.fields, checks: [...checkRequiredDocuments(REQUIRED, s.documents), ...checked.checks] },
  };
  return s;
}

async function investigate(s: CaseState, ctx = ctxWith()) {
  const r = await investigateStage.run(s, ctx);
  assert.ok(r.ok, r.ok ? "" : r.error);
  return r.value;
}

const exception = (data: { exceptions: Exception[] }, key: string) => data.exceptions.find((e) => e.checkKey === key);

test("a spelling variant with agreeing anchors is resolved automatically, value from the first source kind", async () => {
  const s = afterChecks([
    obs("name", "KHOURY Georges", "d1"), // death-record
    obs("name", "Georges Khoury", "d2"), // family-record: first in NAME.sources
    obs("registry_id", "FAKE-REG-7", "d1"),
    obs("registry_id", "FAKE-REG-7", "d2"),
  ]);
  const r = await investigate(s);
  assert.equal(r.status, "done");
  const e = exception(r.data, "consistent:name");
  assert.equal(e?.route, "auto");
  assert.equal(e?.value, "Georges Khoury");
  assert.match(e?.resolution ?? "", /Registry id/);
});

test("a different name is never resolved, even with agreeing anchors", async () => {
  const s = afterChecks([
    obs("name", "Marie Haddad", "d1"), obs("name", "Maria Haddad", "d2"),
    obs("registry_id", "FAKE-REG-7", "d1"), obs("registry_id", "FAKE-REG-7", "d2"),
  ]);
  const e = exception((await investigate(s)).data, "consistent:name");
  assert.deepEqual([e?.route, e?.resolution, e?.value], ["lawyer", null, null]);
});

test("a variant is not resolved when an anchor disagrees or is missing", async () => {
  const disagree = afterChecks([
    obs("name", "KHOURY Georges", "d1"), obs("name", "Georges Khoury", "d2"),
    obs("registry_id", "FAKE-REG-7", "d1"), obs("registry_id", "FAKE-REG-8", "d2"),
  ]);
  assert.equal(exception((await investigate(disagree)).data, "consistent:name")?.route, "lawyer");
  const missing = afterChecks([obs("name", "KHOURY Georges", "d1"), obs("name", "Georges Khoury", "d2")]);
  assert.equal(exception((await investigate(missing)).data, "consistent:name")?.route, "lawyer");
});

test("a field without anchors is never resolved", async () => {
  const fields = [{ ...NAME, variant_anchors: undefined }, REGISTRY];
  const s = afterChecks(
    [obs("name", "KHOURY Georges", "d1"), obs("name", "Georges Khoury", "d2"), obs("registry_id", "R", "d1"), obs("registry_id", "R", "d2")],
    { fields },
  );
  assert.equal(exception((await investigate(s, ctxWith(fields))).data, "consistent:name")?.route, "lawyer");
});

test("every other failed check is routed as the brief routes it", async () => {
  const s = afterChecks([obs("registry_id", "R", "d2")], { kinds: ["family-record"] });
  const r = await investigate(s);
  assert.deepEqual(
    r.data.exceptions.map((e) => `${e.checkKey}=${e.route}`),
    ["required_document:death-record=client", "required_field:name=client"],
  );
});

test("unconfirmed checks make the investigation a stub too", async () => {
  const s = afterChecks([obs("name", "A", "d1"), obs("registry_id", "R", "d1")], { status: "stub" });
  assert.equal((await investigate(s)).status, "stub");
});
