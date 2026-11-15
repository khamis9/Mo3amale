import "server-only";
import { fail, ok, type Result } from "../result.ts";
import { createServiceClient } from "./server.ts";

// Server-side check that a request comes from a signed-in paralegal: the browser sends
// its Supabase access token, we ask Auth who it belongs to, then look the user up in
// public.paralegals (the same list private.is_paralegal() uses in the database).

/** The paralegal's user id, or a failure that is safe to show (never the token). */
export async function verifyParalegal(accessToken: string): Promise<Result<string>> {
  if (!accessToken) return fail("Sign in again: no session.");
  const db = createServiceClient();
  const user = await db.auth.getUser(accessToken);
  if (user.error || !user.data.user) return fail("Sign in again: your session has expired.");
  const row = await db.from("paralegals").select("user_id").eq("user_id", user.data.user.id).maybeSingle();
  if (row.error) return fail(`Could not check your access: ${row.error.message}`);
  if (!row.data) return fail("Only a paralegal of this office can ask Barry.");
  return ok(user.data.user.id);
}
