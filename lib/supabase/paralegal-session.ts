// Approving as a real signed-in paralegal, for the local playground only. Uses the
// public anon key and the paralegal's own login, so RLS and the approvals trigger
// decide exactly as in the workspace; the service key is never involved.
// (No `server-only` import: nothing secret beyond the test login, and unit tests load it.)

import { createClient } from "@supabase/supabase-js";
import { fail, ok, type Result } from "../result.ts";

/** Signs in as the playground paralegal and approves one approval. Never logs or returns env values. */
export async function approveAsParalegal(
  approvalId: string,
  env: Record<string, string | undefined> = process.env,
): Promise<Result<void>> {
  const email = env.PLAYGROUND_PARALEGAL_EMAIL;
  const password = env.PLAYGROUND_PARALEGAL_PASSWORD;
  if (!email || !password) {
    return fail("set PLAYGROUND_PARALEGAL_EMAIL and PLAYGROUND_PARALEGAL_PASSWORD in .env.local (the existing paralegal's login)");
  }
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return fail("set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local");

  const db = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const signedIn = await db.auth.signInWithPassword({ email, password });
  if (signedIn.error) return fail(`paralegal sign-in failed: ${signedIn.error.message}`);
  try {
    const res = await db.from("approvals").update({ status: "approved" }).eq("id", approvalId).select("id");
    if (res.error) return fail(res.error.message);
    // RLS hides rows a paralegal may not decide (e.g. already decided): zero rows is a refusal, not success.
    if ((res.data ?? []).length !== 1) return fail(`approval ${approvalId} was not approved (not pending, or not visible)`);
    return ok(undefined);
  } finally {
    await db.auth.signOut();
  }
}
