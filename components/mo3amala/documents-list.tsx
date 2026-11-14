import { CircleCheck, FileText, TriangleAlert } from "lucide-react"
import { documentMark, humanize } from "@/lib/queries/derive.ts"
import type { CheckRow, DocumentRow } from "@/lib/queries/types.ts"

function formatDate(iso: string | null): string {
  if (!iso) return ""
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
}

export interface DocumentsListProps {
  documents: DocumentRow[]
  checks: CheckRow[]
  onOpen: (doc: DocumentRow) => void
}

/** Documents of the case. A small mark shows whether the checks that reference each one passed. */
export function DocumentsList({ documents, checks, onOpen }: DocumentsListProps) {
  return (
    <section aria-labelledby="documents-title">
      <h2 id="documents-title" className="text-base font-semibold text-ink">
        Documents <span className="font-normal text-ink-muted">({documents.length})</span>
      </h2>
      {documents.length === 0 ? (
        <p className="mt-3 text-sm text-ink-muted">No documents have been read yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
          {documents.map((d) => {
            const mark = documentMark(d.id, checks)
            const meta = [d.doc_type ? humanize(d.doc_type) : null, formatDate(d.issue_date), d.page_count ? `${d.page_count} p.` : null].filter(Boolean)
            return (
              <li key={d.id}>
                <button
                  type="button"
                  onClick={() => onOpen(d)}
                  className="flex w-full items-start gap-3 px-3.5 py-3 text-start transition-colors hover:bg-paper"
                >
                  <FileText aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-muted" />
                  <span className="min-w-0 flex-1">
                    <span dir="auto" className="block truncate text-sm font-medium text-ink">
                      {d.normalized_name}
                    </span>
                    <span dir="auto" className="block truncate text-[13px] text-ink-muted">
                      {meta.join(" · ")}
                    </span>
                  </span>
                  {mark === "ok" && (
                    <CircleCheck aria-label="Checks passed" role="img" className="mt-0.5 size-4 shrink-0 text-ok" />
                  )}
                  {mark === "warn" && (
                    <TriangleAlert aria-label="Needs attention" role="img" className="mt-0.5 size-4 shrink-0 text-warn" />
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
