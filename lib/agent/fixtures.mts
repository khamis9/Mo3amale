import "server-only";
import { readFile, realpath } from "node:fs/promises";
import { resolve, relative, isAbsolute } from "node:path";
import type { CaseBundle } from "./run-case.mts";

export async function loadBundle(reference: string): Promise<CaseBundle> {
  if (!/^FAKE-\d{4}$/.test(reference)) throw new Error("INVALID_FAKE_REFERENCE");
  const base = await realpath(resolve("cases"));
  const root = await realpath(resolve(base, reference));
  const rootRelative = relative(base, root);
  if (rootRelative.startsWith("..") || isAbsolute(rootRelative)) throw new Error("FIXTURE_PATH_OUTSIDE_CASES");
  const raw = JSON.parse(await readFile(resolve(root, "manifest.json"), "utf8"));
  if (raw.reference !== reference || !Array.isArray(raw.documents)) throw new Error("INVALID_MANIFEST");
  const documents = [];
  for (const doc of raw.documents) {
    const pages = [];
    if (!Array.isArray(doc.pages)) throw new Error("INVALID_MANIFEST_PAGES");
    for (const page of doc.pages) {
      const file = await realpath(resolve(root, page.file));
      const rel = relative(root, file);
      if (rel.startsWith("..") || isAbsolute(rel)) throw new Error("FIXTURE_PATH_OUTSIDE_CASE");
      const bytes = await readFile(file);
      pages.push({ number: page.number, sha256: page.sha256, image: `data:image/png;base64,${bytes.toString("base64")}` });
    }
    documents.push({ id: doc.id, kind: doc.kind, is_fake: doc.is_fake, pages });
  }
  // Expected labels and manual transcripts are deliberately not loaded here.
  return { reference: raw.reference, category: raw.category, is_fake: raw.is_fake, documents };
}
