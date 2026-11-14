import type { Metadata } from "next"
import { BarryAvatar } from "@/components/mo3amala/barry-avatar"
import { LoginForm } from "./login-form"

export const metadata: Metadata = { title: "Sign in" }

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh flex-1 items-center justify-center bg-paper px-6 py-12">
      <div className="w-full max-w-sm">
        <p className="mb-8 text-center text-xl font-semibold tracking-tight text-ink">Mo3amala</p>
        <div className="rounded-lg border border-line bg-surface p-6 sm:p-8">
          <h1 className="text-lg font-semibold text-ink">Sign in</h1>
          <p className="mt-1 text-sm text-ink-muted">Use the email and password from your office account.</p>
          <LoginForm />
        </div>
        <p className="mt-6 flex items-center justify-center gap-2 text-sm text-ink-muted">
          <BarryAvatar size="sm" decorative />
          Barry will have your case files read by the time you arrive.
        </p>
      </div>
    </main>
  )
}
