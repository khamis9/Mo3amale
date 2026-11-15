import type { Metadata } from "next"
import { AppShell } from "@/components/mo3amala/app-shell"
import { Office } from "@/components/yasser/office"

export const metadata: Metadata = { title: "Barry's office" }

/** /yasser: Barry's office, a workplace for the agent rather than a chat window. Same access as /ask. */
export default function YasserPage() {
  return (
    <AppShell breadcrumbs={[{ label: "Cases", href: "/cases" }, { label: "Barry's office" }]} width="wide">
      <Office />
    </AppShell>
  )
}
