import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

/** Placeholder: F3 fills this with Barry's brief. Keep the name and the (caseId) prop. */
export function BriefPane({ caseId }: { caseId: string }) {
  return (
    <Card data-case-id={caseId} className="h-full">
      <CardHeader>
        <CardTitle>Barry&apos;s brief</CardTitle>
        <CardDescription>The summary of this case and the issues that need you will appear here.</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-ink-muted">Not available yet.</p>
      </CardContent>
    </Card>
  )
}
