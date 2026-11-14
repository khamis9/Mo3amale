// Stages not programmed yet. Each returns status "stub" with empty data so the
// pipeline runs end to end; decideOutcome() never treats a stub as verified.

import { ok } from "../../result.ts";
import type { Stage, StageDataMap, StageName } from "./types.ts";

function stub<N extends StageName>(name: N, data: StageDataMap[N]): Stage<N> {
  return { name, run: async () => ok({ status: "stub", data }) };
}

// TODO(_extract): extract the fields each category config lists, with document and confidence.
export const extractStage = stub("extract", { fields: [] });
// TODO(_checks): run the generic check library against the category config.
export const checkStage = stub("check", { checks: [] });
// TODO(_investigate): try to resolve failed checks, route the rest to client or lawyer.
export const investigateStage = stub("investigate", { exceptions: [] });
// TODO(_brief): write the cited brief (needs lib/law and the citation guard).
export const briefStage = stub("brief", { sections: [] });
// TODO(_draft): draft client messages from templates; sending goes through approvals only.
export const draftStage = stub("draft", { drafts: [] });
