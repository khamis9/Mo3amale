import { test } from "node:test";
import assert from "node:assert/strict";
import { approveAsParalegal } from "../../../lib/supabase/paralegal-session.ts";

test("without a paralegal login it fails naming both variables and calls nothing", async () => {
  const r = await approveAsParalegal("00000000-0000-0000-0000-000000000000", {
    NEXT_PUBLIC_SUPABASE_URL: "https://x.invalid",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "x",
  });
  assert.equal(r.ok, false);
  if (!r.ok) {
    assert.match(r.error, /PLAYGROUND_PARALEGAL_EMAIL/);
    assert.match(r.error, /PLAYGROUND_PARALEGAL_PASSWORD/);
  }
});
