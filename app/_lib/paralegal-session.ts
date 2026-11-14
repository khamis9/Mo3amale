import "server-only"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { fail, ok, type Result } from "@/lib/result"

/**
 * Server-side check that a server action was called by a signed-in paralegal.
 * The browser keeps its Supabase session in localStorage (not cookies), so actions
 * receive the access token as an argument. The token is checked by Supabase Auth and
 * the paralegal row is read through RLS with the user's own session (anon key only).
 */
export interface ParalegalSession {
  userId: string
  /** Anon-key client acting as this user: RLS applies to everything it reads. */
  client: SupabaseClient
}

export async function requireParalegal(accessToken: unknown): Promise<Result<ParalegalSession>> {
  if (typeof accessToken !== "string" || accessToken.length < 20) return fail("Sign in again: no session was sent.", "NO_SESSION")
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anonKey) return fail("Supabase is not configured for this environment.")

  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  })
  const { data: user, error: userError } = await client.auth.getUser(accessToken)
  if (userError || !user.user) return fail("Your session has expired. Sign in again.", "NO_SESSION")

  const { data: row, error } = await client.from("paralegals").select("user_id").eq("user_id", user.user.id).maybeSingle()
  if (error) return fail(error.message, error.code)
  if (!row) return fail("This account is not a paralegal.", "NOT_PARALEGAL")
  return ok({ userId: user.user.id, client })
}
