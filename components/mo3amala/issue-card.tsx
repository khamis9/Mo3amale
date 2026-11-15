import type { ReactNode } from "react"
import { CircleCheck, OctagonAlert, TriangleAlert } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { cn } from "cn"

export type IssueVariant = "blocking" | "warning" | "resolved"

/**
 * Three levels of urgency, not three colours of the same card:
 *   blocking -> white card, crimson edge, solid icon tile (stops the case; the verdict above
 *               carries the tint, so the page has one alarm, not one per issue)
 *   warning  -> white card, tinted tile (needs a look)
 *   resolved -> recedes into the paper (history)
 * On the tinted card, secondary text is ink at reduced strength, never grey.
 */
const VARIANT: Record<
  IssueVariant,
  { label: string; icon: LucideIcon; card: string; tile: string; label_: string; title: string; body: string }
> = {
  blocking: {
    label: "Blocking",
    icon: OctagonAlert,
    card: "border-line border-s-[3px] border-s-crimson bg-surface",
    tile: "bg-danger text-white",
    label_: "text-danger",
    title: "text-ink",
    body: "text-ink-muted",
  },
  warning: {
    label: "Warning",
    icon: TriangleAlert,
    card: "border-line bg-surface",
    tile: "bg-warn-tint text-warn",
    label_: "text-warn",
    title: "text-ink",
    body: "text-ink-muted",
  },
  resolved: {
    label: "Resolved",
    icon: CircleCheck,
    card: "border-line bg-transparent",
    tile: "bg-ok-tint text-ok",
    label_: "text-ok",
    title: "text-ink-muted",
    body: "text-ink-muted",
  },
}

export interface IssueCardProps {
  variant: IssueVariant
  title: ReactNode
  children?: ReactNode
  /** Slot for CitationChips. */
  chips?: ReactNode
  /** Optional trailing actions (e.g. buttons). */
  actions?: ReactNode
  /** Small meta text next to the variant label, e.g. "Found by Barry". */
  meta?: ReactNode
  /** Replaces the variant label ("Blocking"), e.g. in another interface language. */
  label?: string
  className?: string
}

/**
 * A problem Barry flagged, with its evidence.
 * The card takes its direction from the title (dir="auto" on the article, and the
 * title carries no dir of its own), so an Arabic issue mirrors as a whole: icon,
 * title and status line stay together. Body and meta keep their own dir="auto".
 */
export function IssueCard({ variant, title, children, chips, actions, meta, label, className }: IssueCardProps) {
  const v = VARIANT[variant]
  const Icon = v.icon
  return (
    <article dir="auto" data-variant={variant} className={cn("flex gap-3.5 rounded-lg border p-4", v.card, className)}>
      <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-md", v.tile)}>
        <Icon aria-hidden className="size-[18px]" strokeWidth={2.25} />
      </span>
      <div className="min-w-0 flex-1">
        <h3 className={cn("text-base leading-snug font-semibold", v.title)}>
          {title}
        </h3>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px] leading-5">
          <span className={cn("font-bold", v.label_)}>{label ?? v.label}</span>
          {meta && (
            <>
              <span aria-hidden className={v.body}>
                ·
              </span>
              <span dir="auto" className={v.body}>
                {meta}
              </span>
            </>
          )}
        </p>
        {children && (
          <div dir="auto" className={cn("mt-2 text-sm", v.body)}>
            {children}
          </div>
        )}
        {chips && <div className="mt-3 flex flex-wrap gap-2">{chips}</div>}
        {actions && <div className="mt-4 flex flex-wrap gap-2">{actions}</div>}
      </div>
    </article>
  )
}
