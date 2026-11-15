// Shared fixtures for agent tests. Not a test file.
import assert from "node:assert/strict";
import type { LoadedConfig, Mo3amleConfig } from "../../../lib/config/schema.ts";
import { createLlmClient } from "../../../lib/llm/client.ts";
import { createFakeProvider } from "../../../lib/llm/fake.ts";
import type { LlmRequest } from "../../../lib/llm/types.ts";
import { fail, ok, type Result } from "../../../lib/result.ts";
import type { CaseRecord, CaseState, DocumentRecord, RunContext } from "../../../lib/agent/stages/types.ts";
import { fakePipeline } from "../llm/helpers.mts";

function category(key: string, en: string, ar: string, description: string): Mo3amleConfig {
  return {
    key,
    version: 1,
    status: "stub",
    display_name: { en, ar },
    description,
    authority: null,
    required_documents: [],
    fee_rules: { currency: null, source: null, items: [] },
    output_form: { form_name: null, fields: [] },
    legal_basis: {},
    drafts: {},
  };
}

/** Config with two categories, alpha and beta, threshold 0.7. */
export function fakeConfig(): LoadedConfig {
  return {
    pipeline: fakePipeline(),
    categories: {
      alpha: category("alpha", "Alpha deed", "عقد ألفا", "The alpha kind of paperwork."),
      beta: category("beta", "Beta contract", "عقد بيتا", "The beta kind of paperwork."),
    },
    library: { schema_version: 2, sources: [] },
    templates: {},
    papers: {},
  };
}

export function fakeCase(overrides: Partial<CaseRecord> = {}): CaseRecord {
  return { id: "case-1", reference: "FAKE-T1", clientName: "FAKE Client", summary: null, status: "QUEUED", mo3amleType: null, ...overrides };
}

export function doc(id: string, overrides: Partial<DocumentRecord> = {}): DocumentRecord {
  return { id, kind: "unknown", fileName: `${id}.pdf`, storagePath: `FAKE/${id}.pdf`, mimeType: "application/pdf", ...overrides };
}

export function state(documents: DocumentRecord[], caseOverrides: Partial<CaseRecord> = {}): CaseState {
  return { case: fakeCase(caseOverrides), documents, results: {} };
}

/** A RunContext on the fake provider. `respond` scripts the model; calls are recorded. */
export function fakeCtx(
  respond: (req: LlmRequest) => string | Error,
  opts: { missingFiles?: string[] } = {},
): { ctx: RunContext; calls: LlmRequest[] } {
  const calls: LlmRequest[] = [];
  const config = fakeConfig();
  const client = createLlmClient(config.pipeline, [createFakeProvider((_m, req) => (calls.push(req), respond(req)))], () => {});
  assert.ok(client.ok);
  const ctx: RunContext = {
    config,
    llm: client.value,
    async loadDocumentBytes(d): Promise<Result<Uint8Array>> {
      return opts.missingFiles?.includes(d.id) ? fail("not found") : ok(new Uint8Array([1, 2, 3]));
    },
  };
  return { ctx, calls };
}
