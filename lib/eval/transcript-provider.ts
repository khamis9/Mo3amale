// A scripted LLM provider for FAKE bundles: answers read, classify and extract from
// the hand-written transcripts in cases/<reference>/, at zero tokens. It tests the
// plumbing (config, stages, database), never model quality. Test use only.

import { readFile } from "node:fs/promises";
import path from "node:path";
import type { LlmProvider, LlmRequest } from "../llm/types.ts";
import { fail, ok, type Result } from "../result.ts";

/** Transcript labels of the FAKE inheritance bundles, mapped to playbook field keys. */
const LABEL_TO_KEY: Record<string, string> = {
  "Deceased name": "deceased_name",
  "Registry identifier": "registry_id",
  "Date of death": "death_date",
  "Applicant name": "applicant_name",
};

const SUMMARY_LIMIT = 600; // the read stage's schema allows at most 600 characters

/** "Label: value" lines of a transcript; values in [brackets] mean "not readable". */
function parseTranscript(text: string): { kind: string | null; fields: Record<string, string>; text: string } {
  let kind: string | null = null;
  const fields: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^([A-Za-z ]+): (.+)$/.exec(line.trim());
    if (!m) continue;
    if (m[1] === "Document kind") kind = m[2].trim();
    const key = LABEL_TO_KEY[m[1]];
    if (key && !m[2].startsWith("[")) fields[key] = m[2].trim();
  }
  return { kind, fields, text };
}

async function transcriptFor(casesDir: string, reference: string, req: LlmRequest): Promise<Result<ReturnType<typeof parseTranscript>>> {
  const name = req.attachments?.[0]?.name ?? "";
  if (!/^[a-z0-9-]+\.png$/.test(name)) return fail(`scripted: no transcript for attachment "${name}"`);
  try {
    const text = await readFile(path.join(casesDir, reference, name.replace(/\.png$/, ".transcript.txt")), "utf8");
    return ok(parseTranscript(text));
  } catch {
    return fail(`scripted: transcript for ${name} not found in ${reference}`);
  }
}

/** Requested keys of an extract prompt (the JSON after the instruction, see buildExtractPrompt). */
function requestedKeys(prompt: string): string[] {
  const parsed = JSON.parse(prompt.slice(prompt.indexOf("{"))) as { fields: { key: string }[] };
  return parsed.fields.map((f) => f.key);
}

/** Provider "scripted" for one FAKE bundle. Every call reports zero tokens. */
export function createTranscriptProvider(casesDir: string, bundle: { reference: string; category: string }): LlmProvider {
  const answer = (value: unknown) => ok({ text: JSON.stringify(value), tokensIn: 0, tokensOut: 0, stop: "end" as const });
  return {
    name: "scripted",
    supportedMimeTypes: ["image/png"],
    async generate(_call, req) {
      if (req.task === "classify") {
        return answer({ category: bundle.category, confidence: 1, reason: "scripted: category from the FAKE manifest" });
      }
      const t = await transcriptFor(casesDir, bundle.reference, req);
      if (!t.ok) return t;
      if (req.task === "transcribe") return answer({ text: t.value.text });
      if (req.task === "read") {
        const summary = Object.entries(t.value.fields).map(([k, v]) => `${k}: ${v}`).join("; ").slice(0, SUMMARY_LIMIT);
        return answer({ kind_guess: t.value.kind, language: "en", issue_date: null, summary });
      }
      const fields = Object.fromEntries(
        requestedKeys(req.prompt).map((k) => {
          const v = t.value.fields[k];
          return [k, v ? { value: v, page: 1, quote: v } : { value: null, page: null, quote: null }];
        }),
      );
      return answer({ fields });
    },
  };
}
