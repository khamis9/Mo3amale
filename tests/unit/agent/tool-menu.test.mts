import { test } from "node:test";
import assert from "node:assert/strict";
import { buildToolMenu, openGroups } from "../../../lib/agent/prompts.ts";
import { TOOL_GROUPS, TOOLS } from "../../../lib/agent/tools/catalog.ts";

const groups = [
  { name: "a", purpose: "first", tools: ["a1", "a2"] },
  { name: "b", purpose: "second", tools: ["b1"] },
  { name: "c", purpose: "third", tools: ["c1"] },
];
const tools = ["a1", "a2", "b1", "c1", "loose"].map((name) => ({ name, description: `${name} does it.`, inputExample: { x: 1 } }));

test("every tool is in exactly one phase, and every phase names real tools", () => {
  const listed = TOOL_GROUPS.flatMap((g) => g.tools);
  assert.equal(new Set(listed).size, listed.length, "a tool is in two phases");
  assert.deepEqual([...listed].sort(), TOOLS.map((t) => t.name).sort());
});

test("only the first phase is open before any tool is used; then the furthest phase used and the next", () => {
  assert.deepEqual([...openGroups(groups, new Set())], [0]);
  assert.deepEqual([...openGroups(groups, new Set(["a2"]))], [0, 1]);
  assert.deepEqual([...openGroups(groups, new Set(["a1", "b1"]))], [1, 2]); // phase a is behind him: names only
  assert.deepEqual([...openGroups(groups, new Set(["c1"]))], [2]); // the last phase has no next
});

test("the menu describes open phases in full and names closed ones only; ungrouped tools always show", () => {
  const menu = buildToolMenu(tools, groups, new Set()).join("\n");
  assert.match(menu, /- a1\(x\): a1 does it\./);
  assert.match(menu, /b \(call any by name\): second: b1/);
  assert.doesNotMatch(menu, /- b1\(/);
  assert.match(menu, /- loose\(x\)/);
});

test("the phased menu is much shorter than listing every tool in full", () => {
  const full = buildToolMenu(TOOLS, [], new Set()).join("\n");
  const phased = buildToolMenu(TOOLS, TOOL_GROUPS, new Set()).join("\n");
  assert.ok(phased.length < full.length / 2, `phased ${phased.length} vs full ${full.length}`);
});

test("no tool's menu line is cut short: every summary fits the menu as written", () => {
  for (const t of TOOLS) {
    const line = buildToolMenu([t], [], new Set()).join("");
    assert.doesNotMatch(line, /…$/, `${t.name}'s menu line is cut: shorten its summary`);
  }
});
