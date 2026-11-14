import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

/** Placeholder: F5 fills this with the Ask Barry chat. Keep the name and the (caseId) prop. */
export function ChatPane({ caseId }: { caseId: string }) {
  return (
    <Card data-case-id={caseId} className="h-full">
      <CardHeader>
        <CardTitle>Ask Barry</CardTitle>
        <CardDescription>Questions about this file, answered with the page and article they rest on.</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-ink-muted">Not available yet.</p>
      </CardContent>
    </Card>
  )
}
