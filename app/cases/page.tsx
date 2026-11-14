import type { Metadata } from "next"
import { AppShell } from "@/components/mo3amala/app-shell"
import { BarryAvatar } from "@/components/mo3amala/barry-avatar"
import { EmptyState } from "@/components/mo3amala/empty-state"
import { PageHeader } from "@/components/mo3amala/page-header"

export const metadata: Metadata = { title: "Cases" }

export default function CasesPage() {
  return (
    <AppShell breadcrumbs={[{ label: "Cases" }]}>
      <PageHeader title="Cases" description="Client files in your queue. Barry reads them before you open them." />
      <EmptyState
        className="mt-8"
        tone="barry"
        icon={<BarryAvatar size="xl" />}
        title="No cases yet"
        description="When a client file is added to the morning queue, it appears here with Barry's findings."
      />
    </AppShell>
  )
}
