import { Suspense } from "react"
import type { Metadata } from "next"
import { BarryChat } from "@/components/mo3amala/chat/barry-chat"

export const metadata: Metadata = { title: "Barry · Your paralegal" }

// ?case=<id> is read on the client (useSearchParams), so the page needs a Suspense boundary.
export default function WorkspaceRoute() {
  return (
    <Suspense fallback={<div className="flex h-dvh items-center justify-center bg-paper text-sm text-ink-muted">Getting your desk ready…</div>}>
      <BarryChat />
    </Suspense>
  )
}
