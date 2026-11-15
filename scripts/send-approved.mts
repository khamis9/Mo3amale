/**
 * Releases messages a paralegal has approved, through the outbox.
 *
 *   npm run send -- <approval-id>   one approval
 *   npm run send -- --all           every approved send_message not used yet
 *
 * The database refuses anything not approved, or already used. The only channel
 * today is "outbox": the message is recorded for the office and contacts no one.
 * Prints one JSON line per approval. Never prints env values.
 */
import { createOutboxChannel } from "../lib/messaging/channel.ts";
import { sendApproved } from "../lib/messaging/send-approved.ts";
import { createSupabaseOutbox } from "../lib/supabase/outbox-store.ts";

const arg = process.argv[2];
if (!arg) {
  console.error("usage: npm run send -- <approval-id> | --all");
  process.exit(1);
}

try {
  const outbox = createSupabaseOutbox();
  const channel = createOutboxChannel();
  let ids: string[];
  if (arg === "--all") {
    const listed = await outbox.listReleasable();
    if (!listed.ok) throw new Error(listed.error);
    ids = listed.value.map((a) => a.id);
    if (ids.length === 0) console.log(JSON.stringify({ event: "nothing_to_send" }));
  } else {
    ids = [arg];
  }
  let failures = 0;
  for (const id of ids) {
    const r = await sendApproved(id, { outbox, channel });
    if (!r.ok) failures++;
    console.log(JSON.stringify(r.ok ? { approval: id, ...r.value, channel: channel.name } : { approval: id, error: r.error }));
  }
  if (failures > 0) process.exitCode = 1;
} catch (err) {
  console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
