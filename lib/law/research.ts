// Read-only bridge to rag-lab's local retrieval service. No generation, credentials,
// case files or automatic source verification cross this boundary.
import { z } from "zod";
import { fail, ok, type Result } from "../result.ts";
import { routeResearch } from './research-routing.ts';

export const ResearchQuerySchema = z.object({ query: z.string().trim().min(2).max(800) }).strict();
const PassageSchema = z.object({
  id: z.string().min(1).max(200), title: z.string().max(1000), text: z.string().max(2000),
  url: z.string().url().optional(),
  originalUrl: z.string().url().optional(),
  lawNumber: z.union([z.string(), z.number()]).nullable().optional(),
  article: z.union([z.string(), z.number()]).nullable().optional(),
  provenance: z.string().optional(), state: z.string().optional(),
  pending: z.boolean().optional(), sourceError: z.union([z.boolean(), z.string()]).nullable().optional(), scanned: z.boolean().optional(),
  scope: z.string().optional(), currency: z.string().optional(), checkedAt: z.string().optional(),
  issuedOn: z.string().nullable().optional(), validFrom: z.string().nullable().optional(),
  version: z.string().optional(), kind: z.string().optional(),
  excerpt: z.boolean().optional(), possibleAmendmentLeads: z.number().int().nonnegative().optional(),
});
export const ResearchResponseSchema = z.object({ passages: z.array(PassageSchema).max(8),warnings:z.array(z.string().max(500)).max(12).optional(),retrievalStatus:z.enum(['available','unavailable']).optional() });
export type ResearchResponse = z.infer<typeof ResearchResponseSchema>;
export type ResearchPassage = ResearchResponse["passages"][number];
const ResearchLeadSchema = PassageSchema.omit({ id: true, text: true });
/** Discovery exposes source identity and caveats, not unreviewed legal text or citable IDs. */
export function researchLead(passage: ResearchPassage): z.infer<typeof ResearchLeadSchema> {
  return ResearchLeadSchema.parse(passage);
}
export type LegalResearch = (query: string) => Promise<Result<ResearchResponse>>;

/** Optional local retrieval. Catalog-only recovery always reports that the local index is unavailable. */
export function createLegalResearch(opts: { url?: string; fetcher?: typeof fetch } = {}): LegalResearch | undefined {
  if (!opts.url) return undefined;
  const raw = opts.url;
  return async (query) => {
    let url: URL;
    try { url = new URL(raw); } catch { return fail("RAG_RETRIEVAL_URL is invalid"); }
    if (url.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || url.username || url.password || url.search || url.hash) {
      return fail("RAG_RETRIEVAL_URL must be a loopback HTTP URL without credentials, query or fragment");
    }
    const input = ResearchQuerySchema.safeParse({ query });
    if (!input.success) return fail("legal research query must contain 2 to 800 characters");
    const { catalogResearch } = await import("./research-catalog.ts");
    const catalog = await catalogResearch(query);
    const recover=(error:string):Result<ResearchResponse>=>{
      const routed=routeResearch(query,catalog);
      return routed.passages.length?ok({...routed,warnings:[error,...routed.warnings],retrievalStatus:'unavailable'}):fail(error);
    };
    try {
      const res = await (opts.fetcher ?? fetch)(url, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input.data), redirect: "error", signal: AbortSignal.timeout(5_000),
      });
      if (!res.ok) return recover(`Local legal index unavailable (HTTP ${res.status}). Catalog leads only; search coverage is incomplete.`);
      const parsed = ResearchResponseSchema.safeParse(await res.json());
      if (!parsed.success) return recover("Local legal index returned invalid metadata. Catalog leads only; search coverage is incomplete.");
      const combined = new Map([...catalog, ...parsed.data.passages].map((p) => [p.id, p]));
      return ok({...routeResearch(query,[...combined.values()].slice(0,8)),retrievalStatus:'available'});
    } catch { return recover("Local legal index unavailable; start npm run rag:serve. Catalog leads only; search coverage is incomplete."); }
  };
}
