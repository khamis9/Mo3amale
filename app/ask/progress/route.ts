import { z } from "zod"
import { getProgress } from "@/lib/queries/progress.ts"
import { createServiceClient } from "@/lib/supabase/server"

// GET /ask/progress?case=<uuid>&since=<ISO time>: Barry's steps and plan while he works.
// A route handler, not a server action: Next runs a page's server actions one at a time,
// so a poll would wait behind askBarryAction. Same access as /ask's own actions.

const Query = z.object({ case: z.uuid(), since: z.iso.datetime({ offset: true }) })

export async function GET(request: Request) {
  const url = new URL(request.url)
  const q = Query.safeParse({ case: url.searchParams.get("case"), since: url.searchParams.get("since") })
  if (!q.success) return Response.json({ error: "Invalid query." }, { status: 400 })
  let sb
  try {
    sb = createServiceClient()
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 })
  }
  const r = await getProgress(sb, q.data.case, q.data.since)
  return r.ok ? Response.json(r.value, { headers: { "Cache-Control": "no-store" } }) : Response.json({ error: r.error }, { status: 500 })
}
