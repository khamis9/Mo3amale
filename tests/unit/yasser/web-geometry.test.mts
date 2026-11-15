import { test } from "node:test";
import assert from "node:assert/strict";
import { TOOL_GROUPS } from "../../../lib/agent/tools/groups.ts";
import { TOOLS } from "../../../lib/agent/tools/catalog.ts";
import { C, layoutNodes, ringPath, SIZE, toolLabel } from "../../../components/yasser/web-geometry.ts";

const KNOT_RADIUS = 17; // a used knot in case-web.tsx

test("every one of Barry's tools has a knot on the web", () => {
  const placed = layoutNodes(TOOL_GROUPS).map((n) => n.tool).sort();
  assert.deepEqual(placed, TOOLS.map((t) => t.name).sort());
});

test("no two knots overlap, and every knot sits inside the web", () => {
  const nodes = layoutNodes(TOOL_GROUPS);
  for (const n of nodes) {
    assert.ok(n.x > 0 && n.x < SIZE && n.y > 0 && n.y < SIZE, `${n.tool} is outside the web`);
    assert.ok(Math.hypot(n.x - C, n.y - C) > 62 + KNOT_RADIUS, `${n.tool} sits on the matter at the centre`);
  }
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
      assert.ok(d >= 2 * KNOT_RADIUS + 4, `${nodes[i].tool} and ${nodes[j].tool} overlap (${d.toFixed(1)})`);
    }
  }
});

test("rings close on themselves and tool names read as words", () => {
  assert.match(ringPath(100, 5), /^M[\d.]+ [\d.]+( Q[\d.]+ [\d.]+ [\d.]+ [\d.]+){5} Z$/);
  assert.equal(toolLabel("read_document"), "Read document");
});
