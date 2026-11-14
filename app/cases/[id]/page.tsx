import type { Metadata } from "next"
import { CasePage } from "@/components/mo3amala/case-page"

export const metadata: Metadata = { title: "Case" }

export default async function CaseRoute(props: PageProps<"/cases/[id]">) {
  const { id } = await props.params
  return <CasePage id={id} />
}
