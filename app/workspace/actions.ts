"use server"

// Chat creates its FAKE matter invisibly on the first message. Every action checks
// the signed-in paralegal and case visibility; approval/execution paths are untouched.
import { z } from "zod";
import { requireParalegal } from "../_lib/paralegal-session";
import { createServiceClient } from "../../lib/supabase/server.ts";
import { converse } from "../../lib/agent/run-case.ts";
import { newFakeReference } from "../../lib/queries/new-case.ts";
import { fail, ok } from "../../lib/result.ts";
import { createLegalResearch } from "../../lib/law/research.ts";

const Message = z.string().trim().min(1).max(4000);
const Pending = new Map<string, boolean>();

/** Searches the connected source index directly, without spending model tokens. */
export async function searchConversationSources(token: string, query: string) {
  const session = await requireParalegal(token);
  if (!session.ok) return session;
  const parsed = z.string().trim().min(2).max(800).safeParse(query);
  if (!parsed.success) return fail("Enter a search of 2 to 800 characters.");
  const search = createLegalResearch({ url: process.env.RAG_RETRIEVAL_URL });
  if (!search) return fail("Source index is not connected.");
  const found = await search(parsed.data);
  return found.ok ? ok(found.value.passages.filter((p) => p.state !== "repealed").map((p) => ({ title: p.title, url: p.url, scope: p.scope, reviewRequired: true as const }))) : found;
}

/** Creates one synthetic conversation, without requiring a category or client form. */
export async function startConversation(token: string, id: string, request: string) {
  const session = await requireParalegal(token);
  if (!session.ok) return session;
  const input = z.object({ id: z.uuid(), request: Message }).safeParse({ id, request });
  if (!input.success) return fail("Write a message of up to 4,000 characters.");
  const existing = await session.value.client.from("cases").select("id").eq("id", id).maybeSingle();
  if (existing.error) return fail(existing.error.message);
  if (existing.data) return ok({ id });
  const result = await createServiceClient().from("cases").insert({ id,
    reference: newFakeReference(new Date()), client_name: `FAKE ${input.data.request.slice(0, 75)}`,
    summary: input.data.request, is_fake: true }).select("id").single();
  return result.error ? fail(result.error.message) : ok({ id: result.data.id as string });
}

/** New chat entry point: one quick response by default; explicit case work uses the agent. */
export async function sendConversation(token: string, caseId: string, request: string, work: boolean) {
  const session = await requireParalegal(token);
  if (!session.ok) return session;
  const input = z.object({ caseId: z.uuid(), request: Message, work: z.boolean() }).safeParse({ caseId, request, work });
  if (!input.success) return fail("Invalid message.");
  const visible = await session.value.client.from("cases").select("id").eq("id", caseId).maybeSingle();
  if (visible.error || !visible.data) return fail("Conversation not found.");
  if (Pending.has(caseId)) return fail("Barry is already working on this conversation. Please wait for his reply.");
  Pending.set(caseId, true);
  try { return await converse(caseId, input.data.request, session.value.userId, work); }
  catch { return fail("Barry could not connect. Your message is kept below; please try again."); }
  finally { Pending.delete(caseId); }
}
