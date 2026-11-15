"use client"

import { Suspense, useState, type ReactNode } from "react"
import Link from "next/link"
import { ChevronRight } from "lucide-react"
import { cn } from "cn"
import { BarryAvatar } from "./barry-avatar"
import { displaySerif } from "./fonts"
import { useT } from "./i18n"
import { UserMenu } from "./user-menu"

export interface Crumb {
  label: string
  href?: string
}

export interface AppShellProps {
  breadcrumbs?: Crumb[]
  children: ReactNode
  /** Constrain content width (default), let a page go wider, or fill the viewport (the workspace). */
  width?: "default" | "wide" | "full"
  /** Barry's live status for the top bar (the workspace passes the selected case's run). */
  status?: ReactNode
  /** Share of Barry's run done (0..1): a thin bar under the top bar. null hides it. */
  progress?: number | null
  /** Controls beside the user menu (the workspace puts its language switch here). */
  actions?: ReactNode
}

/**
 * Logo: Barry's mark on a paper tile (readable on the ink bar) beside the Latin wordmark. `tone` picks the wordmark colour for the surface.
 */
export function Logo({ tone = "ink", className }: { tone?: "ink" | "paper"; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span aria-hidden className="flex size-8 items-center justify-center rounded-md bg-surface ring-1 ring-line">
        <BarryAvatar size="md" decorative className="size-7" />
      </span>
      <span className={cn("text-[17px] font-bold tracking-[-0.01em]", tone === "paper" ? "text-paper" : "text-ink")}>
        Mo3amala
      </span>
    </span>
  )
}

/** Ink top bar (identity, Barry's live status, breadcrumbs, user menu) + content. No nav strip: the workspace is the app. */
export function AppShell({ breadcrumbs = [], children, width = "default", status, progress = null, actions }: AppShellProps) {
  const { t } = useT()
  const full = width === "full"
  const container = cn("mx-auto w-full px-6", width === "default" ? "max-w-[1200px]" : "max-w-[1440px]")
  return (
    <div className={cn("flex flex-col bg-paper", displaySerif.variable, full ? "h-dvh overflow-hidden" : "min-h-dvh")}>
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-surface px-3 py-2 text-sm font-semibold text-ink focus:not-sr-only focus:fixed focus:top-3 focus:start-3"
      >
        {t.shell.skip}
      </a>
      <header className="on-ink sticky top-0 z-40 shrink-0 bg-ink text-paper">
        <div className={cn("flex h-14 w-full items-center gap-5 px-4 md:px-6", !full && "mx-auto max-w-[1440px]")}>
          <Link href="/workspace" className="flex shrink-0 items-center gap-3 rounded-md">
            <Logo tone="paper" />
            <span className="hidden text-sm text-paper/70 sm:inline">· {t.shell.department}</span>
          </Link>
          {status && <div className="hidden min-w-0 flex-1 justify-center md:flex">{status}</div>}
          {!status && breadcrumbs.length > 0 && (
            <div className="hidden min-w-0 lg:block">
              <Breadcrumbs items={breadcrumbs} />
            </div>
          )}
          <div className="ms-auto flex shrink-0 items-center gap-3">
            {actions}
            <Suspense fallback={<div aria-hidden className="size-9" />}>
              <UserMenu />
            </Suspense>
          </div>
        </div>
        <RunProgressBar progress={progress} />
      </header>
      <main
        id="main"
        tabIndex={-1}
        className={cn("focus:outline-none", full ? "flex min-h-0 flex-1" : cn(container, "flex-1 py-10"))}
      >
        {children}
      </main>
    </div>
  )
}

type Bar = { scale: number; visible: boolean }

/**
 * Advances per step while Barry runs. When the run ends it fills to the end and fades out,
 * then resets to empty while invisible, so the next run starts from zero instead of shrinking.
 */
function RunProgressBar({ progress }: { progress: number | null }) {
  const [bar, setBar] = useState<Bar>({ scale: 0, visible: false })
  const [seen, setSeen] = useState<number | null>(null)
  // Adjusting state to a new prop during render (React's documented pattern), not in an effect.
  if (progress !== seen) {
    setSeen(progress)
    if (progress !== null) setBar({ scale: progress, visible: true })
    else if (bar.visible) setBar({ scale: 1, visible: false })
  }
  return (
    <div
      role={progress !== null ? "progressbar" : undefined}
      aria-label={progress !== null ? "Barry's run" : undefined}
      aria-valuemin={progress !== null ? 0 : undefined}
      aria-valuemax={progress !== null ? 100 : undefined}
      aria-valuenow={progress !== null ? Math.round(progress * 100) : undefined}
      aria-hidden={progress === null}
      className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] overflow-hidden"
    >
      <div
        className="h-full origin-left bg-barry-tint transition-[transform,opacity] duration-300 ease-out rtl:origin-right"
        style={{ transform: `scaleX(${bar.scale})`, opacity: bar.visible ? 1 : 0 }}
        onTransitionEnd={(e) => {
          if (e.propertyName === "opacity" && !bar.visible && bar.scale !== 0) setBar({ scale: 0, visible: false })
        }}
      />
    </div>
  )
}

function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1.5 text-sm text-paper/70">
        <li aria-hidden className="me-1.5 h-4 w-px shrink-0 bg-paper/25" />
        {items.map((item, i) => {
          const last = i === items.length - 1
          return (
            <li key={`${item.label}-${i}`} className="flex min-w-0 items-center gap-1.5">
              {i > 0 && <ChevronRight aria-hidden className="size-3.5 shrink-0 text-paper/45 rtl:rotate-180" />}
              {item.href ? (
                <Link
                  href={item.href}
                  dir="auto"
                  aria-current={last ? "page" : undefined}
                  className={cn("truncate rounded-sm transition-colors hover:text-paper", last && "font-semibold text-paper")}
                >
                  {item.label}
                </Link>
              ) : (
                <span dir="auto" aria-current={last ? "page" : undefined} className={cn("truncate", last && "font-semibold text-paper")}>
                  {item.label}
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
