"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { CaseAsk } from "./ask-barry"

/** The case workspace chat: the real Ask Barry, scoped to this case. The FAKE sample case has no database row to ask about. */
export function ChatPane({ caseId, isFixture = false }: { caseId: string; isFixture?: boolean }) {
  return (
    <Card data-case-id={caseId} className="h-full">
      <CardHeader>
        <CardTitle>Ask Barry</CardTitle>
        <CardDescription>Questions about this file, answered with the page and article they rest on.</CardDescription>
      </CardHeader>
      <CardContent>
        {isFixture ? <p className="text-sm text-ink-muted">Not available for the FAKE sample case.</p> : <CaseAsk caseId={caseId} />}
      </CardContent>
    </Card>
  )
}
