// Loads a FAKE case bundle from cases/<reference>/ into the pipeline's document
// records, for the eval. Refuses anything not labelled FAKE (rule 3), any page
// whose bytes do not match the manifest, and any file name that could leave the folder.

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { DocumentRecord } from "../agent/stages/types.ts";
import { fail, ok, type Result } from "../result.ts";
import { ExpectedCaseSchema, type ExpectedCase } from "./grade.ts";

const REFERENCE = /^FAKE-\d{4}$/;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const ManifestSchema = z.object({
  reference: z.string().regex(REFERENCE),
  category: z.string().min(1),
  is_fake: z.literal(true),
  variant: z.string().optional(),
  documents: z
    .array(
      z.object({
        id: z.string().regex(/^FAKE-[a-zA-Z0-9-]+$/),
        kind: z.string().min(1),
        is_fake: z.literal(true),
        // One file per pipeline document today; multi-page bundles need a DocumentRecord change.
        pages: z
          .array(
            z.object({
              number: z.literal(1),
              file: z.string().regex(/^[a-z0-9-]+\.png$/, "must be a plain .png file name"),
              sha256: z.string().regex(/^[0-9a-f]{64}$/),
            }),
          )
          .length(1),
      }),
    )
    .min(1),
});

export interface FakeBundle {
  reference: string;
  category: string;
  documents: DocumentRecord[];
  files: Record<string, Uint8Array>; // storagePath -> bytes
  sha256: Record<string, string>; // storagePath -> verified sha256 of those bytes
}

/** Reads and validates cases/<reference>/manifest.json and its page files. */
export async function loadFakeBundle(casesDir: string, reference: string): Promise<Result<FakeBundle>> {
  if (!REFERENCE.test(reference)) return fail(`not a FAKE case reference: ${reference}`);
  const dir = path.join(casesDir, reference);
  const manifest = await readJson(path.join(dir, "manifest.json"), ManifestSchema);
  if (!manifest.ok) return fail(`${reference}/manifest.json: ${manifest.error}`);
  if (manifest.value.reference !== reference) return fail(`${reference}/manifest.json: reference mismatch`);

  const documents: DocumentRecord[] = [];
  const files: Record<string, Uint8Array> = {};
  const hashes: Record<string, string> = {};
  for (const doc of manifest.value.documents) {
    const { file, sha256 } = doc.pages[0];
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await readFile(path.join(dir, file)));
    } catch {
      return fail(`${reference}/${file}: file not found`);
    }
    if (!PNG_SIGNATURE.every((b, i) => bytes[i] === b)) return fail(`${reference}/${file}: not a PNG`);
    if (createHash("sha256").update(bytes).digest("hex") !== sha256) return fail(`${reference}/${file}: sha256 mismatch`);
    const storagePath = `${reference}/${file}`;
    files[storagePath] = bytes;
    hashes[storagePath] = sha256;
    documents.push({ id: doc.id, kind: doc.kind, fileName: file, storagePath, mimeType: "image/png" });
  }
  return ok({ reference, category: manifest.value.category, documents, files, sha256: hashes });
}

/** Reads cases/<reference>/expected.json. Kept apart so the stages never see the labels. */
export async function loadExpected(casesDir: string, reference: string): Promise<Result<ExpectedCase>> {
  if (!REFERENCE.test(reference)) return fail(`not a FAKE case reference: ${reference}`);
  const r = await readJson(path.join(casesDir, reference, "expected.json"), ExpectedCaseSchema);
  return r.ok ? r : fail(`${reference}/expected.json: ${r.error}`);
}

async function readJson<T>(file: string, schema: z.ZodType<T>): Promise<Result<T>> {
  let json: unknown;
  try {
    json = JSON.parse(await readFile(file, "utf8"));
  } catch {
    return fail("missing or invalid JSON");
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) return fail(parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; "));
  return ok(parsed.data);
}
