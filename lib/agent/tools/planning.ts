// Planning tool: Barry lays out his plan for a big task, visible to the lawyer.

import { makePlan, PlanInputSchema } from "../plan.ts";
import { reply } from "./shared.ts";
import { defineTool } from "./types.ts";

export const makePlanTool = defineTool({
  name: "make_plan",
  title: "Made a plan",
  summary: "Only for a big task needing 5 or more tool calls: write the goal and steps first. Never for a simple question.",
  description:
    "For a big task (more than three tool calls), write your plan first: the goal and 2 to 10 steps, in the order you will do them. Then give plan_step on each tool call to say which step it serves. Making a new plan replaces the old one.",
  inputExample: { goal: "Prepare everything to file the inheritance deed", steps: ["Read the documents", "Work out what is required", "Check the file", "Draft the petition"] },
  input: PlanInputSchema,
  async run(input, ctx) {
    const plan = makePlan(input);
    ctx.workspace.plan = plan;
    return reply({ plan: plan.steps.map((s, i) => `${i + 1}. ${s.title}`), note: "Give plan_step on each tool call from now on." }, { kind: "plan", plan });
  },
});
