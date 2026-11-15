import { test } from "node:test";
import assert from "node:assert/strict";
import { catalogResearch } from "../../../lib/law/research-catalog.ts";

test("official SARL guide matches both limited-liability Arabic word orders and the abbreviation", async () => {
  for (const query of ["SARL company registration", "تأسيس شركة محدودة المسؤولية", "تأسيس شركة ذات مسؤولية محدودة"]) {
    const sources = await catalogResearch(query);
    assert.equal(sources[0]?.id, "idal-sarl-registration-guide");
    assert.equal(sources[0]?.state, "summary");
    assert.equal("reviewed_by" in sources[0], false);
  }
  assert.deepEqual(await catalogResearch("FAKE unrelated question"), []);
});
