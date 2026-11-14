import { Suspense } from "react"
import type { Metadata } from "next"
import { AppShell } from "@/components/mo3amala/app-shell"
import { ApprovalsList } from "@/components/mo3amala/approvals-list"
import { PageHeader } from "@/components/mo3amala/page-header"
import { Skeleton } from "@/components/ui/skeleton"

export const metadata: Metadata = { title: "Approvals" }

// The list reads ?case= on the client, so it renders inside <Suspense> (Next 16 cache components).
export default function ApprovalsPage() {
  return (
    <AppShell breadcrumbs={[{ label: "Approvals" }]}>
      <PageHeader title="Approvals" description="Nothing irreversible happens until you approve it and run it here." />
      <Suspense fallback={<Skeleton role="status" aria-label="Loading approvals" className="mt-6 h-40 w-full" />}>
        <ApprovalsList />
      </Suspense>
    </AppShell>
  )
}
