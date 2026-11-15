import { Suspense } from "react"
import type { Metadata } from "next"
import { ApprovalDetail, ApprovalDetailFallback } from "@/components/mo3amala/approval-detail"

export const metadata: Metadata = { title: "Approval" }

type Params = PageProps<"/approvals/[id]">["params"]

// Same pattern as /cases/[id]: the id is per request, so it is read inside <Suspense>.
export default function ApprovalRoute(props: PageProps<"/approvals/[id]">) {
  return (
    <Suspense fallback={<ApprovalDetailFallback />}>
      <ApprovalById params={props.params} />
    </Suspense>
  )
}

async function ApprovalById({ params }: { params: Params }) {
  const { id } = await params
  return <ApprovalDetail id={id} />
}
