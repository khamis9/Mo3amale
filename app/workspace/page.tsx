import { Suspense } from "react"
import type { Metadata } from "next"
import { WorkspacePage, WorkspaceFallback } from "@/components/mo3amala/workspace/workspace-page"

export const metadata: Metadata = { title: "Workspace" }

// ?case=<id> is read on the client (useSearchParams), so the page needs a Suspense boundary.
export default function WorkspaceRoute() {
  return (
    <Suspense fallback={<WorkspaceFallback />}>
      <WorkspacePage />
    </Suspense>
  )
}
