// Which documents of a FAKE bundle a case does not have yet. Pure. Lets the
// playground attach a bundle's scans once, however often "Prepare" is clicked.

import type { DocumentRecord } from "../agent/stages/types.ts";
import type { FakeBundle } from "./bundle.ts";

/** The bundle documents whose (kind, file name) pair is not already on the case. */
export function missingDocuments(existing: { kind: string; file_name: string | null }[], bundle: FakeBundle): DocumentRecord[] {
  const have = new Set(existing.map((d) => `${d.kind}\u0000${d.file_name ?? ""}`));
  return bundle.documents.filter((d) => !have.has(`${d.kind}\u0000${d.fileName ?? ""}`));
}
