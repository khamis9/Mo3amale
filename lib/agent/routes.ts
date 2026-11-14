// Who acts on a failed check. Shared by the brief (issue routes) and the draft
// stage (what goes into a client request), so the two can never disagree.

import type { CheckType } from "../checks/fields.ts";

export type Route = "auto" | "client" | "lawyer";

/** The client supplies documents; the lawyer settles disagreements and bad values. */
export const CHECK_ROUTE: Record<CheckType, Route> = {
  required_document: "client",
  required_field: "client",
  consistent: "lawyer",
  date_format: "lawyer",
};
