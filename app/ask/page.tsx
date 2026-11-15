import { Suspense } from "react"
import type { Metadata } from "next"
import { AskBarryPage } from "@/components/mo3amala/ask-barry"
import { Skeleton } from "@/components/ui/skeleton"

export const metadata: Metadata = { title: "Ask Barry" }

export default function AskPage() {
  return (
    <Suspense fallback={<Skeleton role="status" aria-label="Loading" className="m-6 h-40" />}>
      <AskBarryPage />
    </Suspense>
  )
}
