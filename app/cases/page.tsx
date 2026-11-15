import type { Metadata } from "next"
import { AppShell } from "@/components/mo3amala/app-shell"
import { CaseList } from "@/components/mo3amala/case-list"
import { NewCaseSheet } from "@/components/mo3amala/new-case-sheet"
import { PageHeader } from "@/components/mo3amala/page-header"

export const metadata: Metadata = { title: "Cases" }

export default function CasesPage() {
  return (
    <AppShell breadcrumbs={[{ label: "Cases" }]}>
      <PageHeader title="Cases" description="Client files in your queue. Barry reads them before you open them." actions={<NewCaseSheet />} />
      <CaseList />
    </AppShell>
  )
}
