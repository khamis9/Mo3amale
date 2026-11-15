import type { Metadata } from "next"
import { AppShell } from "@/components/mo3amala/app-shell"
import { EvalView } from "@/components/mo3amala/eval-view"
import { PageHeader } from "@/components/mo3amala/page-header"
import { loadEvalData } from "@/lib/queries/eval.ts"

export const metadata: Metadata = { title: "Evaluation" }

export default function EvalPage() {
  return (
    <AppShell width="wide" breadcrumbs={[{ label: "Evaluation", href: "/eval" }]}>
      <PageHeader title="Evaluation" description="How often Barry gets a case right, when a human was needed, and what it costs." />
      <EvalView data={loadEvalData()} />
    </AppShell>
  )
}
