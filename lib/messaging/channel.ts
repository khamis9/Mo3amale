// How an approved message leaves the office. One adapter per channel; the sender
// depends only on MessageChannel. Pure: no adapter here contacts anyone.

import { z } from "zod";
import { ok, type Result } from "../result.ts";

/** The approved send_message payload, as filed by the pipeline (lib/agent/stage-effects.ts). */
export const SendMessagePayloadSchema = z.object({
  kind: z.string().min(1),
  template_id: z.string().min(1),
  language: z.enum(["ar", "en", "fr"]),
  recipient: z.string().min(1),
  subject: z.string().min(1),
  body: z.string().min(1),
});
export type SendMessagePayload = z.infer<typeof SendMessagePayloadSchema>;

/** Exactly what a channel delivers: the approved text, nothing added. */
export interface OutgoingMessage {
  recipient: string;
  subject: string;
  body: string;
  language: SendMessagePayload["language"];
}

export interface MessageChannel {
  name: string; // stored on the outbox row, e.g. "outbox", later "email"
  send(message: OutgoingMessage): Promise<Result<{ providerMessageId: string | null }>>;
}

/** Channel "outbox": releases the message to the office's outbox and contacts no one.
 *  TODO(_send): an email or WhatsApp adapter once the office picks a provider. */
export function createOutboxChannel(): MessageChannel {
  return { name: "outbox", send: async () => ok({ providerMessageId: null }) };
}
