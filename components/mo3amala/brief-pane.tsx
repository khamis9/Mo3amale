"use client"

import { useState, type ReactNode } from "react"
import { BookX, ChevronDown, CircleCheck, OctagonX } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { cn } from "cn"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import type { CaseStatus } from "@/lib/case-status.ts"
import { BRIEF_SHAPE_ERROR } from "@/lib/queries/brief.ts"
import { countIssues, isFactSupported, isRuleVerified, parseBbox } from "@/lib/queries/brief-rules.ts"
import type { BriefDecision, BriefIssue, BriefRoute, BriefView, CitationRow } from "@/lib/queries/brief-types.ts"
import type { DocumentRow } from "@/lib/queries/types.ts"
import { ArticleSheet, articleLabel } from "./article-sheet"
import { BarryAvatar } from "./barry-avatar"
import { BarryStatusLine } from "./barry-status-line"
import { formatUpdated } from "./case-list"
import { CitationChip } from "./citation-chip"
import { DocumentPreviewSheet } from "./document-preview-sheet"
import { IssueCard } from "./issue-card"
import { useT } from "./i18n"
import { UnverifiedNote } from "./unverified-note"
import { useBrief } from "./use-case-data"

export interface BriefPaneProps {
  caseId: string
  /** The case's documents, so a document chip can open the preview. */
  documents?: DocumentRow[]
  /** Tells "Barry is still reading" apart from "no brief was written". */
  caseStatus?: CaseStatus
}

// Plain labels on purpose: asking the client or the lawyer goes through approvals, not through this pane.
export const ROUTE_LABEL: Record<BriefRoute, string> = {
  client: "Ask client",
  lawyer: "Lawyer to review",
  auto: "Resolved by Barry",
}

const STILL_READING: CaseStatus[] = ["QUEUED", "REVIEWING"]

/** Barry's brief: decision, facts, issues with citation chips, next steps. Enforces the citation rule. */
export function BriefPane({ caseId, documents = [], caseStatus }: BriefPaneProps) {
  const { state, retry } = useBrief(caseId)

  return (
    <section aria-labelledby="brief-title" data-case-id={caseId}>
      <h2 id="brief-title" className="text-base font-semibold text-ink">
        Barry&apos;s brief
      </h2>
      <div className="mt-3">
        {state.status === "loading" && <BriefSkeleton />}
        {state.status === "signed-out" && <p className="text-sm text-ink-muted">Sign in to read the brief.</p>}
        {state.status === "error" && state.message === BRIEF_SHAPE_ERROR && <BriefUnfinished />}
        {state.status === "error" && state.message !== BRIEF_SHAPE_ERROR && (
          <div className="flex flex-col items-start gap-3 rounded-lg border border-line bg-surface p-4">
            <p role="alert" className="text-sm text-danger">
              The brief could not be loaded. {state.message}
            </p>
            <Button variant="outline" onClick={retry}>
              Try again
            </Button>
          </div>
        )}
        {state.status === "ready" && !state.data && <NoBrief reading={caseStatus !== undefined && STILL_READING.includes(caseStatus)} />}
        {state.status === "ready" && state.data && <Brief brief={state.data} documents={documents} />}
      </div>
    </section>
  )
}

function BriefSkeleton() {
  return (
    <div role="status" aria-label="Loading the brief" className="space-y-4">
      <Skeleton className="h-24 w-full rounded-lg" />
      <Skeleton className="h-5 w-24" />
      <Skeleton className="h-4 w-11/12" />
      <Skeleton className="h-4 w-4/5" />
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="h-32 w-full rounded-lg" />
      <Skeleton className="h-32 w-full rounded-lg" />
    </div>
  )
}

function NoBrief({ reading }: { reading: boolean }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-line bg-surface p-5">
      <BarryStatusLine active={reading}>{reading ? "Barry is still reading" : "No brief yet"}</BarryStatusLine>
      <p className="text-sm text-ink-muted">
        {reading
          ? "The brief appears here as soon as Barry has gone through the documents."
          : "Barry has not written a brief for this case. It appears here after the next run."}
      </p>
    </div>
  )
}

/** A stored brief that failed validation: never shown, the schema never loosened. Barry can write it again. */
export function BriefUnfinished() {
  const { t } = useT()
  return (
    <div role="status" className="flex items-start gap-3 rounded-lg border border-line bg-surface p-4">
      <BarryAvatar size="md" decorative className="shrink-0" />
      <p className="pt-1 text-sm text-ink">{t.center.unfinished}</p>
    </div>
  )
}

/**
 * Citation chips for one brief plus the document and article sheets they open.
 * Render `sheets` once; call `chips(ids)` wherever citation ids are listed.
 */
export function useCitationChips(brief: BriefView, documents: DocumentRow[]): { chips: (ids: string[]) => ReactNode[] | null; sheets: ReactNode } {
  const { t } = useT()
  const [openId, setOpenId] = useState<string | null>(null)
  const { citations, articles } = brief

  const open = openId ? (citations[openId] ?? null) : null
  const openArticle = open?.kind === "article" ? open : null
  const openDocument = open?.kind === "document" ? open : null

  const documentOf = (c: CitationRow): DocumentRow =>
    documents.find((d) => d.id === c.document_id) ?? {
      id: c.document_id ?? c.id,
      case_id: brief.caseId,
      normalized_name: t.common.document,
      doc_type: null,
      issue_date: null,
      page_count: null,
      storage_path: null,
    }

  const chips = (ids: string[]) => {
    const rows = ids.map((id) => citations[id]).filter((c): c is CitationRow => c !== undefined)
    if (rows.length === 0) return null
    return rows.map((c) => {
      const label =
        c.kind === "article"
          ? articleLabel(c.article_id ? (articles[c.article_id] ?? null) : null, t)
          : { source: documentOf(c).normalized_name, locator: c.page ? t.citation.page(c.page) : t.citation.noPage }
      return (
        <CitationChip
          key={c.id}
          kind={c.kind}
          source={label.source}
          locator={label.locator}
          data-verified={c.verified}
          title={c.verified ? undefined : t.citation.notVerified}
          className={c.verified ? undefined : "border-warn/50"}
          onClick={() => setOpenId(c.id)}
        />
      )
    })
  }

  const sheets = (
    <>
      <ArticleSheet
        citation={openArticle}
        article={openArticle?.article_id ? (articles[openArticle.article_id] ?? null) : null}
        onClose={() => setOpenId(null)}
      />
      <DocumentPreviewSheet
        doc={openDocument ? documentOf(openDocument) : null}
        cited={
          openDocument
            ? { page: openDocument.page, text: openDocument.cited_text, bbox: parseBbox(openDocument.bbox), verified: openDocument.verified }
            : null
        }
        onClose={() => setOpenId(null)}
      />
    </>
  )
  return { chips, sheets }
}

/** What Barry found, the legal statement only under the citation rule, then why it is resolved. */
export function IssueBody({ issue, citations }: { issue: BriefIssue; citations: Record<string, CitationRow> }) {
  const { t } = useT()
  const hasArticle = issue.citations.some((id) => citations[id]?.kind === "article")
  const verified = isRuleVerified(issue, citations)
  return (
    <>
      <p dir="auto">{issue.text}</p>
      {/* The citation rule: a legal statement appears only with a verified article citation. */}
      {(issue.rule || hasArticle) &&
        (verified ? (
          issue.rule && (
            <p dir="auto" data-rule className="mt-2">
              {issue.rule}
            </p>
          )
        ) : (
          <UnverifiedNote className="mt-2" />
        ))}
      {issue.resolution && (
        <p dir="auto" className="mt-2">
          <span className="font-semibold">{t.center.whyResolved} </span>
          {issue.resolution}
        </p>
      )}
    </>
  )
}

function Brief({ brief, documents }: { brief: BriefView; documents: DocumentRow[] }) {
  const [showResolved, setShowResolved] = useState(false)
  const { body, citations } = brief
  const { chips, sheets } = useCitationChips(brief, documents)

  const openIssues = body.issues.filter((i) => i.severity !== "resolved")
  const resolved = body.issues.filter((i) => i.severity === "resolved")

  return (
    <div className="space-y-7">
      <DecisionBanner brief={brief} />

      <section aria-labelledby="brief-facts">
        <h3 id="brief-facts" className="text-sm font-semibold text-ink">
          Facts
        </h3>
        {body.facts.length === 0 ? (
          <p className="mt-2 text-sm text-ink-muted">Barry listed no facts.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
            {body.facts.map((fact) => {
              const factChips = chips(fact.citations)
              return (
                <li key={fact.id} className="px-4 py-3">
                  {isFactSupported(fact, citations) ? (
                    <p dir="auto" className="text-sm text-ink">
                      {fact.text}
                    </p>
                  ) : (
                    <UnverifiedNote />
                  )}
                  {factChips && <div className="mt-2 flex flex-wrap gap-2">{factChips}</div>}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="brief-issues">
        <h3 id="brief-issues" className="text-sm font-semibold text-ink">
          Issues <span className="font-normal text-ink-muted">({openIssues.length})</span>
        </h3>
        {openIssues.length === 0 ? (
          <p className="mt-2 text-sm text-ink-muted">Nothing needs you on this case.</p>
        ) : (
          <div className="mt-2 space-y-3">
            {openIssues.map((issue) => (
              <IssueCard
                key={issue.id}
                variant={issue.severity}
                title={issue.title}
                meta={ROUTE_LABEL[issue.route]}
                chips={chips(issue.citations)}
              >
                <IssueBody issue={issue} citations={citations} />
              </IssueCard>
            ))}
          </div>
        )}

        {resolved.length > 0 && (
          <div className="mt-4">
            <button
              type="button"
              aria-expanded={showResolved}
              aria-controls="brief-resolved"
              onClick={() => setShowResolved((v) => !v)}
              className="flex w-full items-center gap-2 rounded-lg border border-line px-4 py-2.5 text-start text-sm font-semibold text-ink transition-colors hover:bg-paper-deep"
            >
              <CircleCheck aria-hidden className="size-4 shrink-0 text-ok" />
              <span className="flex-1">Resolved by Barry ({resolved.length})</span>
              <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-ink-muted transition-transform", showResolved && "rotate-180")} />
            </button>
            <div id="brief-resolved" hidden={!showResolved} className="mt-3 space-y-3">
              {resolved.map((issue) => (
                <IssueCard key={issue.id} variant="resolved" title={issue.title} meta={ROUTE_LABEL[issue.route]} chips={chips(issue.citations)}>
                  <IssueBody issue={issue} citations={citations} />
                </IssueCard>
              ))}
            </div>
          </div>
        )}
      </section>

      <section aria-labelledby="brief-steps">
        <h3 id="brief-steps" className="text-sm font-semibold text-ink">
          Next steps
        </h3>
        {body.next_steps.length === 0 ? (
          <p className="mt-2 text-sm text-ink-muted">No next steps.</p>
        ) : (
          <ol className="mt-2 space-y-2">
            {body.next_steps.map((step, i) => (
              <li key={i} className="flex gap-3 text-sm text-ink">
                <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-ink/[0.07] text-[13px] font-semibold">
                  {i + 1}
                </span>
                <span dir="auto" className="min-w-0 pt-0.5">
                  {step}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <p className="border-t border-line pt-4 text-[13px] text-ink-muted">Draft for the lawyer&apos;s review, not legal advice.</p>

      {sheets}
    </div>
  )
}

export const DECISION: Record<BriefDecision, { title: string; icon: LucideIcon; card: string; tile: string }> = {
  READY: { title: "Ready", icon: CircleCheck, card: "border-ok/30 bg-ok-tint", tile: "bg-ok text-white" },
  // Crimson is reserved for primary actions and BLOCKED.
  BLOCKED: { title: "Blocked", icon: OctagonX, card: "border-danger/30 bg-danger-tint", tile: "bg-crimson text-white" },
  NO_PLAYBOOK: { title: "No verified playbook for this case type yet", icon: BookX, card: "border-warn/30 bg-warn-tint", tile: "bg-warn text-white" },
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`
}

/** Barry's verdict in one sentence, from the brief's decision and issue counts. */
export function verdictSentence(brief: BriefView): string {
  const counts = countIssues(brief.body)
  if (brief.body.decision === "NO_PLAYBOOK") return "Barry wrote this brief without verified playbook checks, so it carries no Ready or Blocked decision."
  if (brief.body.decision === "BLOCKED") return `${plural(counts.blocking, "blocking issue")} must be cleared before this case can move on.`
  return "Nothing blocks this case."
}

function DecisionBanner({ brief }: { brief: BriefView }) {
  const d = DECISION[brief.body.decision]
  const Icon = d.icon
  const counts = countIssues(brief.body)
  const written = brief.writtenAt ? formatUpdated(brief.writtenAt) : ""
  const summary = verdictSentence(brief)

  return (
    <div data-decision={brief.body.decision} className={cn("flex gap-3.5 rounded-lg border p-4", d.card)}>
      <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-md", d.tile)}>
        <Icon aria-hidden className="size-[18px]" strokeWidth={2.25} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-lg leading-snug font-semibold text-ink">{d.title}</p>
        <p className="mt-0.5 text-sm text-ink/80">{summary}</p>
        <p className="mt-2 flex flex-wrap gap-x-1.5 text-sm font-medium text-ink">
          <span>{counts.blocking} blocking</span>
          <span aria-hidden>·</span>
          <span>{plural(counts.warning, "warning")}</span>
          <span aria-hidden>·</span>
          <span>{counts.resolved} resolved by Barry</span>
        </p>
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-ink/80">
          <span>
            Brief v{brief.version}
            {written && ` · written by Barry ${written}`}
          </span>
          {brief.isFixture && <Badge variant="outline">FAKE demo data</Badge>}
        </p>
      </div>
    </div>
  )
}
