import { redirect } from "next/navigation"

// next.config.ts redirects /cases (keeping ?case); this is the fallback.
export default function CasesPage() {
  redirect("/workspace")
}
