import { test } from "node:test";
import assert from "node:assert/strict";
import { advancePlan, closePlan, makePlan, showPlan } from "../../../lib/agent/plan.ts";
import { toProgress } from "../../../lib/queries/progress.ts";

const plan = () => makePlan({ goal: "FAKE: prepare the filing", steps: ["Read", "Check", "Draft"] });

test("each tool call moves the plan along; earlier work in progress becomes done", () => {
  let p = advancePlan(plan(), 1);
  assert.deepEqual(p.steps.map((s) => s.status), ["doing", "todo", "todo"]);
  p = advancePlan(p, 3); // Barry skipped step 2
  assert.deepEqual(p.steps.map((s) => s.status), ["done", "todo", "doing"]);
  assert.deepEqual(advancePlan(p, 9).steps, p.steps); // an unknown step changes nothing
  assert.deepEqual(advancePlan(p, null).steps, p.steps);
});

test("closing the plan shows what was not done", () => {
  const p = closePlan(advancePlan(advancePlan(plan(), 1), 3));
  assert.deepEqual(p.steps.map((s) => s.status), ["done", "not_done", "done"]);
});

test("Barry sees his plan in the prompt, or a nudge to make one", () => {
  assert.match(showPlan(advancePlan(plan(), 2)), /2\. \[doing\] Check/);
  assert.match(showPlan(null), /start with make_plan/);
});

test("live progress reads only the latest run's steps and its latest plan", () => {
  const p = toProgress([
    { event_type: "barry_step", detail: { runId: "old", n: 1, title: "Old", ok: true } },
    { event_type: "barry_plan", detail: { runId: "new", plan: plan() } },
    { event_type: "barry_step", detail: { runId: "new", n: 1, title: "Read a document in full", why: "FAKE", ok: true, planStep: 1 } },
    { event_type: "barry_step", detail: { runId: "new", n: 2, title: "Searched", ok: false, planStep: null } },
  ]);
  assert.equal(p.runId, "new");
  assert.deepEqual(p.steps.map((s) => [s.n, s.title, s.ok, s.planStep]), [[1, "Read a document in full", true, 1], [2, "Searched", false, null]]);
  assert.equal(p.plan?.goal, "FAKE: prepare the filing");
  assert.deepEqual(toProgress([]), { runId: null, steps: [], plan: null });
});
