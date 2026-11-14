import "server-only";
import { missingDocuments } from "../eval/missing-documents.ts";
import type { FakeBundle } from "../eval/bundle.ts";
import { fail, ok, type Result } from "../result.ts";
import { createServiceClient } from "./server.ts";

// Attaches a FAKE bundle to its case in the linked project, for the local playground.
// Reuses the case with the bundle's reference (cases can never be deleted, so a second
// one must not be created) and uploads only the documents it does not have yet.

const BUCKET = "case-files";

/** The case for a FAKE bundle, with every bundle document attached exactly once. */
export async function ensureFakeCase(bundle: FakeBundle): Promise<Result<{ caseId: string; documentsAdded: number }>> {
  const db = createServiceClient();
  const found = await db.from("cases").select("id").eq("reference", bundle.reference).maybeSingle();
  if (found.error) return fail(found.error.message);
  let caseId = found.data?.id as string | undefined;
  if (!caseId) {
    const created = await db
      .from("cases")
      .insert({ reference: bundle.reference, client_name: `FAKE Client ${bundle.reference}`, summary: "FAKE playground case" })
      .select("id")
      .single();
    if (created.error) return fail(created.error.message);
    caseId = created.data.id as string;
  }

  const existing = await db.from("documents").select("kind, file_name").eq("case_id", caseId);
  if (existing.error) return fail(existing.error.message);
  const missing = missingDocuments(existing.data ?? [], bundle);
  for (const doc of missing) {
    const path = doc.storagePath as string;
    const uploaded = await db.storage.from(BUCKET).upload(path, bundle.files[path], { contentType: "image/png", upsert: false });
    // A file left behind by an earlier, interrupted attach is the same FAKE bytes: reuse it.
    if (uploaded.error && !/exists|duplicate/i.test(uploaded.error.message)) return fail(`upload ${path}: ${uploaded.error.message}`);
    const inserted = await db.from("documents").insert({
      case_id: caseId,
      kind: doc.kind,
      file_name: doc.fileName,
      storage_path: path,
      mime_type: "image/png",
      sha256: bundle.sha256[path] ?? null,
    });
    if (inserted.error) return fail(inserted.error.message);
  }
  return ok({ caseId, documentsAdded: missing.length });
}
