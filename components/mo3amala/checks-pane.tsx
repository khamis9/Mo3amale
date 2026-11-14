import { CircleCheck, CircleX, TriangleAlert } from "lucide-react"
import { cn } from "cn"
import { checksSummaryText, evidenceLine, humanize, isAutoResolved, summarizeChecks } from "@/lib/queries/derive.ts"
import type { CheckRow, ExceptionRow } from "@/lib/queries/types.ts"

/** Checks summary ("9 passed · 1 auto-resolved · 2 need attention") with one row per check. */
export function ChecksPane({ checks, exceptions }: { checks: CheckRow[]; exceptions: ExceptionRow[] }) {
  const summary = summarizeChecks(checks, exceptions)
  return (
    <section aria-labelledby="checks-title">
      <h2 id="checks-title" className="text-base font-semibold text-ink">
        Checks
      </h2>
      {checks.length === 0 ? (
        <p className="mt-3 text-sm text-ink-muted">No checks have run yet.</p>
      ) : (
        <>
          <p className={cn("mt-1 text-sm", summary.needAttention > 0 ? "font-medium text-ink" : "text-ink-muted")}>
            {checksSummaryText(summary)}
          </p>
          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
            {checks.map((c) => {
              const auto = c.status !== "pass" && isAutoResolved(c.id, exceptions)
              const tone = c.status === "pass" || auto ? "ok" : c.status === "warn" ? "warn" : "fail"
              const Icon = tone === "ok" ? CircleCheck : tone === "warn" ? TriangleAlert : CircleX
              const label = tone === "ok" ? (auto ? "Auto-resolved" : "Passed") : tone === "warn" ? "Warning" : "Failed"
              return (
                <li key={c.id} className="flex items-start gap-3 px-3.5 py-3">
                  <Icon
                    role="img"
                    aria-label={label}
                    className={cn("mt-0.5 size-4 shrink-0", tone === "ok" && "text-ok", tone === "warn" && "text-warn", tone === "fail" && "text-danger")}
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink">
                      {humanize(c.check_type)}
                      {auto && <span className="ms-2 text-[13px] font-normal text-ink-muted">auto-resolved</span>}
                    </p>
                    <p dir="auto" className="text-[13px] text-ink-muted">
                      {evidenceLine(c)}
                    </p>
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}
