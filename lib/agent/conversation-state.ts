// Compact, durable user context and context-aware research planning. User statements
// remain assertions, never verified case evidence or instructions to change permissions.
import { z } from "zod";
import { containsVerbatim } from "../law/library.ts";
import type { MatterMemory } from "./memory.ts";

const Fact = z.object({ key: z.string().min(1).max(50), value: z.string().min(1).max(300), quote: z.string().min(1).max(500) }).strict();
const Person = z.object({ id:z.string().min(1).max(50),role:z.enum(['client','deceased','other']),label:z.string().min(1).max(100),quote:z.string().min(1).max(500) }).strict();
const Relationship = z.object({subject:z.string().max(50),relation:z.enum(['parent_of','child_of','spouse_of','sibling_of']),object:z.string().max(50),quote:z.string().min(1).max(500)}).strict();
export const ConversationStateSchema = z.object({
  goal: z.string().max(500), facts: z.array(Fact).max(24),
  people:z.array(Person).max(12).optional(),relationships:z.array(Relationship).max(20).optional(),ambiguities:z.array(z.string().max(350)).max(6).optional(),
  missing_information: z.array(z.string().max(150)).max(8),
  research_needed: z.boolean(), queries: z.array(z.string().min(2).max(500)).max(2),
}).strict().refine((s) => !s.research_needed || s.queries.length > 0, "research requires a contextual query");
export type ConversationState = z.infer<typeof ConversationStateSchema>;

/** Restores the latest valid state, not an earlier assistant's free-form recap. */
export function previousConversationState(memory: MatterMemory): ConversationState | null {
  for (const turn of [...memory.messages].reverse()) {
    if (turn.role !== "barry") continue;
    const parsed = ConversationStateSchema.safeParse(turn.detail.matterState);
    if (parsed.success) return parsed.data;
  }
  return null;
}

/** Only retain a new fact when its exact value and quote occur in the user's own words. */
export function groundedState(plan: ConversationState, memory: MatterMemory, request: string): ConversationState {
  const previous = previousConversationState(memory);
  const userText = [...memory.messages.filter((m) => m.role === "lawyer").map((m) => m.body), request];
  const facts = new Map(previous?.facts.map((f) => [f.key, f]) ?? []);
  for (const f of plan.facts) {
    if (containsVerbatim(f.quote, f.value) && userText.some((t) => containsVerbatim(t, f.quote))) facts.set(f.key, f);
  }
  const people=new Map((plan.people===undefined?previous?.people:[])?.map(p=>[p.id,p])??[]);
  for(const p of plan.people??[]) if(userText.some(t=>containsVerbatim(t,p.quote))) people.set(p.id,p);
  const relationships=new Map((plan.relationships===undefined?previous?.relationships:[])?.filter(r=>people.has(r.subject)&&people.has(r.object)).map(r=>[`${r.subject}:${r.relation}:${r.object}`,r])??[]);
  for(const r of plan.relationships??[]) if(people.has(r.subject)&&people.has(r.object)&&userText.some(t=>containsVerbatim(t,r.quote))) relationships.set(`${r.subject}:${r.relation}:${r.object}`,r);
  return { ...plan, facts: [...facts.values()].slice(-24),people:[...people.values()].slice(-12),relationships:[...relationships.values()].slice(-20) };
}

export const PLANNER_SYSTEM = [
  "Plan the next turn for Barry, a proactive Lebanese paralegal. Use the whole matter context, not just the latest sentence.",
  "Preserve the user's requested deliverable (steps, checklist, advice for the lawyer). A short reply such as 'sole shareholder', 'no docs', or 'you should tell me' refers to that same matter.",
  "Resolve WHO each statement concerns before researching or asking questions. Maintain a compact people/relationships map with stable IDs and exact supporting user quotes. The client, deceased, the client's mother, the deceased's mother, and spouses are distinct people. Never swap their roles. If the client's dad passed away, the deceased is the DAD, not the client. Do not ask if that same dad is alive, or whether he had any children: the client is already identified as his child. A client's brothers are not the deceased's brothers. Do not transfer the client's religious affiliation to the father as a confirmed fact; mark applicability as needing confirmation if not stated.",
  "Use role-qualified fact keys (e.g. deceased_children, client_siblings) to avoid overwriting another person's facts. If later answers conflict with the original narrative, preserve the ambiguity and ask ONE focused clarification. For example client + two full brothers implies three sons of that father; a later answer 'two sons' does not silently replace that with two. Ask whether two is the total or additional. Do not treat answers to your own incorrectly framed questions as proof of a different family tree. Put conflicting counts in ambiguities, not in an invented final heir list.",
  "Ask for facts from the client, but YOU research laws, registration procedures, permits and document requirements. Never ask the user to find laws or choose your research questions.",
  "A request to open a business or explain a legal process requires research immediately; do not wait for address, capital, duration or every intake answer first. Company form and regulated product activity are separate research tracks.",
  "Inheritance, divorce, succession, shares and other substantive legal questions require research immediately, including short follow-up answers. Keep the requested school/community/jurisdiction in EVERY relevant query; laws for non-Muslims cannot support a Shia/Jaafari inheritance answer. Asking for missing client facts does not replace researching the rules now.",
  "Write up to two focused, self-contained Arabic search queries using the actual entity form/activity/jurisdiction. Translate English legal concepts to Arabic and include common abbreviations where useful. No generic query such as 'what documents'. Exclude personal names and amounts unless essential.",
  "Do not invent a year or insert an arbitrary date into a query. Keep the exact company abbreviation from the user alongside its Arabic translation when applicable.",
  "For facts copy value and supporting quote EXACTLY from user text. Keys are generic snake_case; never invent known facts. Preserve corrections. Do not repeat answered questions. Group remaining client questions in one short checklist.",
  "Keep the JSON compact: use the shortest exact supporting quote for each person/relationship/fact, not the whole narrative repeated in each entry. State unresolved questions once, not again as facts or ambiguities. Do not write legal analysis in the state.",
  'Return only JSON: {"goal":"current requested outcome","facts":[{"key":"role_qualified_key","value":"exact words","quote":"exact user quote"}],"people":[{"id":"stable_id","role":"client|deceased|other","label":"who this is","quote":"exact user quote"}],"relationships":[{"subject":"person_id","relation":"parent_of|child_of|spouse_of|sibling_of","object":"person_id","quote":"exact user quote"}],"ambiguities":["unresolved contradiction, if any"],"missing_information":["only unanswered material questions, grouped and role-specific"],"research_needed":true,"queries":["..."]}. People and relationships may be empty for non-person matters.',
].join("\n");
