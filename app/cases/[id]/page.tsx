import { redirect } from "next/navigation"

// next.config.ts redirects /cases/<id> to /workspace?case=<id>; this is the fallback.
export default function CaseRoute() {
  redirect("/workspace")
}
