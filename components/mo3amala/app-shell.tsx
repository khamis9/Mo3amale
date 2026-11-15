"use client"

import { Suspense, type ReactNode } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { ChevronRight } from "lucide-react"
import { cn } from "cn"
import { BarryAvatar } from "./barry-avatar"
import { UserMenu } from "./user-menu"
import { useApprovals } from "./use-approvals"

export interface Crumb {
  label: string
  href?: string
}

export interface AppShellProps {
  breadcrumbs?: Crumb[]
  children: ReactNode
  /** Constrain content width (default) or let a page go wider. */
  width?: "default" | "wide"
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

const NAV = [
  { label: "Cases", href: "/cases" },
  { label: "Ask Barry", href: "/ask" },
  { label: "Approvals", href: "/approvals" },
  { label: "Eval", href: "/eval" },
] as const

/** Primary navigation: one link per demo page, active state from the current path. */
function MainNav() {
  const pathname = usePathname()
  // Live count of approvals waiting for a decision; silent when signed out or offline.
  const { state } = useApprovals()
  const pending = state.status === "ready" ? state.data.filter((a) => a.status === "pending").length : 0
  return (
    <nav aria-label="Main" className="min-w-0 overflow-x-auto py-1">
      <ul className="flex items-center gap-1 text-sm">
        {NAV.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`)
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-md px-3 whitespace-nowrap transition-colors",
                  active ? "bg-paper/15 font-semibold text-paper" : "text-paper/70 hover:bg-paper/10 hover:text-paper",
                )}
              >
                {item.label}
                {item.href === "/approvals" && pending > 0 && (
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-paper px-1.5 text-xs leading-5 font-semibold text-ink">
                    {pending}
                    <span className="sr-only"> waiting</span>
                  </span>
                )}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

/** Ink top bar (logo, main nav, breadcrumbs, user menu) + content. No sidebar. */
export function AppShell({ breadcrumbs = [], children, width = "default" }: AppShellProps) {
  const container = cn("mx-auto w-full px-6", width === "default" ? "max-w-[1200px]" : "max-w-[1440px]")
  // The bar keeps one width on every page, so the logo and menu don't jump between pages.
  const bar = "mx-auto w-full max-w-[1440px] px-6"
  return (
    <div className="flex min-h-dvh flex-col bg-paper">
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-surface px-3 py-2 text-sm font-semibold text-ink focus:not-sr-only focus:fixed focus:top-3 focus:start-3"
      >
        Skip to content
      </a>
      <header className="on-ink sticky top-0 z-40 bg-ink text-paper">
        <div className={cn(bar, "flex h-14 items-center gap-5")}>
          <Link href="/cases" className="flex shrink-0 rounded-md">
            <Logo tone="paper" />
          </Link>
          {/* usePathname() needs a boundary on dynamic routes. */}
          <Suspense fallback={<div className="min-w-0 flex-1 lg:flex-none" />}>
            <MainNav />
          </Suspense>
          {breadcrumbs.length > 0 && (
            <div className="hidden min-w-0 lg:block">
              <Breadcrumbs items={breadcrumbs} />
            </div>
          )}
          <div className="ms-auto shrink-0">
            <Suspense fallback={<div aria-hidden className="size-9" />}>
              <UserMenu />
            </Suspense>
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className={cn(container, "flex-1 py-10 focus:outline-none")}>
        {children}
      </main>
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
