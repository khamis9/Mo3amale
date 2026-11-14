import { Suspense } from "react"
import type { Metadata } from "next"
import { CasePage, CasePageFallback } from "@/components/mo3amala/case-page"

export const metadata: Metadata = { title: "Case" }

type Params = PageProps<"/cases/[id]">["params"]

// The id is only known per request, so it is read inside <Suspense>: the shell and
// skeleton render immediately instead of blocking the whole route (Next 16 cache components).
export default function CaseRoute(props: PageProps<"/cases/[id]">) {
  return (
    <Suspense fallback={<CasePageFallback />}>
      <CaseById params={props.params} />
    </Suspense>
  )
}

async function CaseById({ params }: { params: Params }) {
  const { id } = await params
  return <CasePage id={id} />
}
