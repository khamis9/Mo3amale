import { Suspense } from "react"
import type { Metadata } from "next"
import { Logo } from "@/components/mo3amala/app-shell"
import { BarryAvatar } from "@/components/mo3amala/barry-avatar"
import { BarryStatusLine } from "@/components/mo3amala/barry-status-line"
import { LoginForm } from "./login-form"

export const metadata: Metadata = { title: "Sign in" }

export default function LoginPage() {
  return (
    <main className="grid min-h-dvh flex-1 bg-paper lg:grid-cols-2">
      {/* Form column */}
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Logo />
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm">
            <h1 className="text-[32px] leading-[1.15] font-bold tracking-[-0.02em] text-ink">Sign in</h1>
            <p className="mt-2 text-base text-ink-muted">Use the email and password from your office account.</p>
            <Suspense>
              <LoginForm />
            </Suspense>
            {/* Barry's line for narrow screens, where his panel is hidden. */}
            <p className="mt-8 flex items-center gap-2 text-sm text-ink-muted lg:hidden">
              <BarryAvatar size="sm" className="size-6" decorative />
              Barry reads every file before you open it.
            </p>
          </div>
        </div>
      </div>

      {/* Barry's panel: soft cedar-green panel. */}
      <aside className="hidden flex-col justify-center border-s border-barry/15 bg-barry-wash px-16 lg:flex">
        <BarryAvatar size="xl" state="idle" />
        <p className="mt-8 max-w-md text-[28px] leading-[1.2] font-bold tracking-[-0.02em] text-ink">
          Barry reads the file first, so you start with the problems, not the paperwork.
        </p>
        <p className="mt-4 max-w-md text-base text-barry">
          Every issue he flags points to the page and the law article it rests on. Nothing is sent or archived
          until you approve it.
        </p>
        <BarryStatusLine className="mt-8 self-start bg-surface">Reading document 3 of 6...</BarryStatusLine>
      </aside>
    </main>
  )
}
