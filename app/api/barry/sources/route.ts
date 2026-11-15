// A route handler keeps local source search independent of a long chat Server Action.
import { searchConversationSources } from "../../../workspace/actions";
import { z } from "zod";

export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return Response.json({ ok: false, error: "Sign in to search sources." }, { status: 401 });
  const body = z.object({ query: z.string().trim().min(2).max(800) }).strict().safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ ok: false, error: "Enter a query of 2 to 800 characters." }, { status: 400 });
  const result = await searchConversationSources(token, body.data.query);
  return Response.json(result, { status: result.ok ? 200 : 400, headers: { "Cache-Control": "no-store" } });
}
