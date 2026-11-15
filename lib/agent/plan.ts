// Barry's visible plan for a big task. Pure. He writes the plan once (make_plan); each
// tool call then names the plan step it serves, and code moves the steps along, so
// keeping the plan current costs no extra calls. The lawyer sees what was done and
// what was not.

import { z } from "zod";

export const PlanInputSchema = z
  .object({
    goal: z.string().min(3).max(300),
    steps: z.array(z.string().min(3).max(200)).min(2).max(10),
  })
  .strict();

export type PlanStepStatus = "todo" | "doing" | "done" | "not_done";

export interface Plan {
  goal: string;
  steps: { title: string; status: PlanStepStatus }[];
}

/** A fresh plan, every step still to do. */
export function makePlan(input: z.infer<typeof PlanInputSchema>): Plan {
  return { goal: input.goal, steps: input.steps.map((title) => ({ title, status: "todo" })) };
}

/** Barry is working on step `n` (1-based): earlier work in progress is done. Unknown steps are ignored. */
export function advancePlan(plan: Plan, n: number | null): Plan {
  if (n === null || n < 1 || n > plan.steps.length) return plan;
  return {
    ...plan,
    steps: plan.steps.map((s, i) => {
      if (i === n - 1) return { ...s, status: "doing" };
      return s.status === "doing" ? { ...s, status: "done" } : s;
    }),
  };
}

/** The plan once Barry answers: work in progress is done; steps never started are marked not done. */
export function closePlan(plan: Plan): Plan {
  return { ...plan, steps: plan.steps.map((s) => ({ ...s, status: s.status === "doing" || s.status === "done" ? "done" : "not_done" })) };
}

/** The plan as Barry sees it in his prompt. */
export function showPlan(plan: Plan | null): string {
  if (!plan) return "(no plan: for a task needing more than three tool calls, start with make_plan)";
  return [`Goal: ${plan.goal}`, ...plan.steps.map((s, i) => `${i + 1}. [${s.status}] ${s.title}`)].join("\n");
}
