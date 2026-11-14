import type { ReactNode } from "react"
import Link from "next/link"
import { ChevronRight } from "lucide-react"
import { cn } from "cn"
import { UserMenu } from "./user-menu"

export interface Crumb {
  label: string
  href?: string
}

export interface AppShellProps {
  breadcrumbs?: Crumb[]
  children: ReactNode
  /** Constrain content width (default) or let a page go full width. */
  width?: "default" | "wide"
}

/** Top bar (logo, breadcrumbs, user menu) + content. No sidebar. */
export function AppShell({ breadcrumbs = [], children, width = "default" }: AppShellProps) {
  const container = cn("mx-auto w-full px-6", width === "default" ? "max-w-[1200px]" : "max-w-[1440px]")
  return (
    <div className="flex min-h-dvh flex-col bg-paper">
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-surface px-3 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:top-3 focus:start-3"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-40 border-b border-line bg-paper">
        <div className={cn(container, "flex h-14 items-center gap-5")}>
          <Link href="/cases" className="shrink-0 rounded-md text-[17px] font-semibold tracking-tight text-ink">
            Mo3amala
          </Link>
          {breadcrumbs.length > 0 && <Breadcrumbs items={breadcrumbs} />}
          <div className="ms-auto shrink-0">
            <UserMenu />
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className={cn(container, "flex-1 py-8 focus:outline-none")}>
        {children}
      </main>
    </div>
  )
}

function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1.5 text-sm text-ink-muted">
        <li aria-hidden className="h-4 w-px shrink-0 bg-line" />
        {items.map((item, i) => {
          const last = i === items.length - 1
          return (
            <li key={`${item.label}-${i}`} className="flex min-w-0 items-center gap-1.5">
              {i > 0 && <ChevronRight aria-hidden className="size-3.5 shrink-0 rtl:rotate-180" />}
              {item.href && !last ? (
                <Link href={item.href} dir="auto" className="truncate rounded-sm hover:text-ink">
                  {item.label}
                </Link>
              ) : (
                <span dir="auto" aria-current={last ? "page" : undefined} className={cn("truncate", last && "font-medium text-ink")}>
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
