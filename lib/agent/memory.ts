// Barry's memory of a matter: the conversation so far and what he chose to remember.
// Pure: the shapes the store reads and writes, the timeline, and how memory is put in
// front of the model. Memory is context, never evidence: quotes in it were checked when
// they were saved, and a remembered fact is still not "verified" (CLAUDE.md rule 5).

import type { ReadDocument } from "./stages/types.ts";
import { previousConversationState } from "./conversation-state.ts";

export const MEMORY_KINDS = ["fact", "decision", "question", "note"] as const;
export type MemoryKind = (typeof MEMORY_KINDS)[number];

export interface MessageRow {
  role: "lawyer" | "barry";
  body: string;
  createdAt: string; // ISO timestamp
  /** For Barry's answers: what the workspace shows with it (steps, citations, drafts). */
  detail: Record<string, unknown>;
}

export interface MemoryItem {
  kind: MemoryKind;
  text: string;
  eventDate: string | null; // YYYY-MM-DD
  documentId: string | null;
  quote: string | null;
  quoteVerified: boolean;
  createdAt: string;
}

export interface MatterMemory {
  messages: MessageRow[]; // oldest first
  items: MemoryItem[]; // oldest first
}

export const EMPTY_MEMORY: MatterMemory = { messages: [], items: [] };

/** How many earlier turns Barry sees, and how long each may be in the prompt. Every step resends them,
 *  so they stay short: earlier answers are context only, and what matters is kept as remembered items
 *  (shown in full). The lawyer's words get more room than Barry's own. */
export const RECALL_MESSAGES = 6;
const RECALL_CHARS = { lawyer: 600, barry: 400 } as const;

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}… (cut)` : text;
}

/** The memory part of Barry's prompt: earlier turns and remembered items, oldest first. */
export function recall(memory: MatterMemory): string {
  const turns = memory.messages.slice(-RECALL_MESSAGES).map((m) => `${m.role === "lawyer" ? "Lawyer" : "Barry"}: ${clip(m.body, RECALL_CHARS[m.role === "lawyer" ? "lawyer" : "barry"])}`);
  const items = memory.items.map((i) => {
    const when = i.eventDate ? ` (${i.eventDate})` : "";
    const src = i.quote ? ` [quoted${i.quoteVerified ? "" : ", quote not found"}]` : "";
    return `- ${i.kind}${when}: ${i.text}${src}`;
  });
  return [
    "Earlier in this matter (context only, not evidence: re-read documents before quoting them):",
    `Saved client assertions (unverified; reuse for draft fields with their exact quotes): ${JSON.stringify(previousConversationState(memory)?.facts ?? [])}`,
    ...(turns.length ? turns : ["(no earlier conversation)"]),
    "",
    "What you have remembered about this matter:",
    ...(items.length ? items : ["(nothing yet)"]),
  ].join("\n");
}

export interface TimelineEvent {
  date: string; // YYYY-MM-DD
  what: string;
  source: "document" | "extracted" | "memory";
  documentId: string | null;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Every dated event in the matter, oldest first: document issue dates, date fields read from documents, and remembered events. */
export function buildTimeline(input: {
  documents: { id: string; name: string }[];
  read: ReadDocument[];
  extracted: { key: string; label: string; value: string | null; documentId: string }[];
  memory: MemoryItem[];
}): TimelineEvent[] {
  const name = (id: string) => input.documents.find((d) => d.id === id)?.name ?? id;
  const events: TimelineEvent[] = [
    ...input.read
      .filter((r) => r.issueDate && ISO_DATE.test(r.issueDate))
      .map((r): TimelineEvent => ({ date: r.issueDate as string, what: `${name(r.documentId)} issued`, source: "document", documentId: r.documentId })),
    ...input.extracted
      .filter((f) => f.value && ISO_DATE.test(f.value))
      .map((f): TimelineEvent => ({ date: f.value as string, what: `${f.label} (${name(f.documentId)})`, source: "extracted", documentId: f.documentId })),
    ...input.memory
      .filter((m) => m.eventDate)
      .map((m): TimelineEvent => ({ date: m.eventDate as string, what: m.text, source: "memory", documentId: m.documentId })),
  ];
  // Same date and description from two documents is one event.
  const seen = new Set<string>();
  return events
    .sort((a, b) => a.date.localeCompare(b.date))
    .filter((e) => {
      const key = `${e.date}|${e.what}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
