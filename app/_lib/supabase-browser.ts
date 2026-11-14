import { createClient, type SupabaseClient } from "@supabase/supabase-js"

/**
 * TEMPORARY browser (anon-key) Supabase client for sign-in.
 * /lib/supabase only has the server-only service-role client and this lane may
 * not edit it. Move this into /lib/supabase (owner: Yasser) and delete it here.
 * The anon key is public by design; RLS + the Postgres lock protect the data.
 * Call only from client code (event handlers / effects): it uses localStorage.
 */
let client: SupabaseClient | null | undefined

export function getBrowserSupabase(): SupabaseClient | null {
  if (client !== undefined) return client
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  client = url && anonKey ? createClient(url, anonKey) : null
  return client
}
