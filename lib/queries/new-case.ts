// Pure rules for the "New case" dialog: which categories can be picked, which files
// are accepted, where an upload goes in the private bucket, and the input shapes the
// server actions validate. Shared by the dialog (browser) and app/cases/actions.ts.

import { z } from "zod";

/** Demo categories (config/pipeline.json). Only those with a verified playbook can be picked. */
export const NEW_CASE_CATEGORIES = [
  { slug: "inheritance_deed", en: "Inheritance deed", ar: "حصر إرث" },
  { slug: "general_judicial_poa", en: "General judicial power of attorney", ar: "وكالة عامة قضائية" },
  { slug: "special_poa", en: "Special power of attorney", ar: "وكالة خاصة" },
  { slug: "company_formation", en: "Company formation", ar: "تأسيس شركة" },
  { slug: "partition_contract", en: "Partition contract", ar: "عقد مقاسمة" },
] as const;
export type NewCaseCategory = (typeof NEW_CASE_CATEGORIES)[number]["slug"];

/** The only category with a playbook we stand behind today. */
export const SELECTABLE_CATEGORIES: readonly NewCaseCategory[] = ["inheritance_deed"];

export const ACCEPTED_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic"] as const;
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_FILES = 20;

/** Why a file is refused, or null when it is accepted. */
export function rejectFileReason(file: { type: string; size: number }): string | null {
  if (!(ACCEPTED_MIME_TYPES as readonly string[]).includes(file.type)) return "Only PDF and images (JPEG, PNG, WebP, HEIC) are accepted.";
  if (file.size === 0) return "The file is empty.";
  if (file.size > MAX_FILE_BYTES) return "The file is larger than 20 MB.";
  return null;
}

const EXTENSIONS: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
};

/**
 * Object path in the private case-files bucket: `<case_id>/<document_id>.<ext>`.
 * No convention existed in lib/; ids only, so client names never appear in paths.
 */
export function documentStoragePath(caseId: string, documentId: string, mimeType: string): string {
  return `${caseId}/${documentId}.${EXTENSIONS[mimeType] ?? "bin"}`;
}

/** A unique, clearly FAKE case reference, e.g. FAKE-UI-261114-K3QZ. */
export function newFakeReference(now: Date, random: () => number = Math.random): string {
  const ymd = now.toISOString().slice(2, 10).replaceAll("-", "");
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const suffix = Array.from({ length: 4 }, () => alphabet[Math.floor(random() * alphabet.length)]).join("");
  return `FAKE-UI-${ymd}-${suffix}`;
}

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

export const NewCaseInput = z.object({
  clientName: z.string().trim().min(2, "Enter the client's name.").max(200),
  category: z.enum(NEW_CASE_CATEGORIES.map((c) => c.slug) as [NewCaseCategory, ...NewCaseCategory[]]),
  note: z.string().trim().max(2000).optional(),
});
export type NewCaseInput = z.infer<typeof NewCaseInput>;

export const NewDocumentsInput = z.object({
  caseId: uuid,
  documents: z
    .array(
      z.object({
        id: uuid,
        fileName: z.string().trim().min(1).max(255),
        mimeType: z.enum(ACCEPTED_MIME_TYPES),
        sha256: z.string().regex(/^[0-9a-f]{64}$/),
      })
    )
    .min(1)
    .max(MAX_FILES),
});
export type NewDocumentsInput = z.infer<typeof NewDocumentsInput>;
