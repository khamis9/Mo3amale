import type { Metadata } from "next"
import { AppShell } from "@/components/mo3amala/app-shell"
import { AskBarry } from "@/components/mo3amala/ask-barry"
import { PageHeader } from "@/components/mo3amala/page-header"

export const metadata: Metadata = { title: "Ask Barry" }

export default function AskPage() {
  return (
    <AppShell breadcrumbs={[{ label: "Cases", href: "/cases" }, { label: "Ask Barry" }]} width="wide">
      <PageHeader
        title="Ask Barry"
        description="Your paralegal. Ask what's missing, to analyse a case, or to draft the paper: he picks his own tools, cites what he relies on, and leaves every draft for you to verify."
      />
      <AskBarry />
    </AppShell>
  )
}
