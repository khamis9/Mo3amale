// Guards what one of Barry's steps costs. Every step resends the whole prompt, so a few hundred
// characters added anywhere are paid on every call of every run. The scenario is a realistic
// mid-intake step: 5 documents, 10 earlier messages, 8 tools already used with large results.
import { test } from "node:test";
import assert from "node:assert/strict";
import { recall } from "../../../lib/agent/memory.ts";
import { AGENT_SYSTEM, buildAgentPrompt, caseHeader, type AgentStep } from "../../../lib/agent/prompts.ts";
import { TOOL_GROUPS, TOOLS } from "../../../lib/agent/tools/catalog.ts";

/** The pacer's own estimate (lib/llm/openai-compatible.ts estimateTokens). */
const tokens = (s: string) => Math.ceil(s.length / 3);
const filler = (n: number) => "FAKE ".repeat(Math.ceil(n / 5)).slice(0, n);

function stepEight(): { system: number; prompt: number; parts: Record<string, number> } {
  const docs = Array.from({ length: 5 }, (_, i) => ({ id: `doc-${i}-0000-0000-0000-000000000000`, kind: "unknown", fileName: `scan-${i}.jpg` }));
  const header = caseHeader({ reference: "FAKE-0011", clientName: "FAKE Elie Khoury", summary: filler(300) }, docs);
  const memory = recall({
    messages: Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? ("barry" as const) : ("lawyer" as const), body: filler(i % 2 ? 1500 : 200), createdAt: "", detail: {} })),
    items: [],
  });
  const used = ["identify_transaction", "read_documents", "read_document", "extract_facts", "compare_documents", "search_law", "build_checklist", "check_against"];
  const steps: AgentStep[] = used.map((tool) => ({ tool, why: "FAKE reason", planStep: null, input: { document_id: docs[0].id }, result: { ok: true, output: { text: filler(5000) } } }));
  const prompt = buildAgentPrompt("Take this case in from the morning queue.", header, memory, "(no plan)", [...TOOLS], steps, 8, TOOL_GROUPS);
  const at = (from: string, to: string) => tokens(prompt.slice(prompt.indexOf(from), to ? prompt.indexOf(to) : undefined));
  return {
    system: tokens(AGENT_SYSTEM),
    prompt: tokens(prompt),
    parts: {
      memory: tokens(memory),
      toolMenu: at("Tools by phase", "Your plan:"),
      transcript: at("What you have done so far", ""),
    },
  };
}

test("a mid-intake step stays well under the old 10,400-token prompt", () => {
  const { system, prompt, parts } = stepEight();
  const total = system + prompt;
  console.log(`step 8 input ≈ ${total} tokens`, parts);
  assert.ok(total <= 5500, `one step sends ${total} tokens`);
  assert.ok(parts.transcript <= 2700, `transcript ${parts.transcript}`);
  assert.ok(parts.memory <= 900, `memory ${parts.memory}`);
  assert.ok(parts.toolMenu <= 700, `tool menu ${parts.toolMenu}`);
});
