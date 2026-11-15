"use client"

import { useState, type FormEvent } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { CircleAlert, LoaderCircle } from "lucide-react"
import type { AuthError } from "@supabase/supabase-js"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { getBrowserSupabase } from "@/app/_lib/supabase-browser"

type FieldErrors = { email?: string; password?: string }

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function describeAuthError(error: AuthError): string {
  if (error.code === "invalid_credentials") return "That email and password don't match an account. Check both and try again."
  if (error.code === "email_not_confirmed") return "This account's email address hasn't been confirmed yet. Ask your office admin to confirm it."
  if (error.code === "user_banned") return "This account is disabled. Ask your office admin for access."
  if (error.status === 429 || error.code === "over_request_rate_limit")
    return "Too many sign-in attempts. Wait a minute, then try again."
  if (error.name === "AuthRetryableFetchError" || error.status === 0)
    return "Can't reach the sign-in service. Check your internet connection and try again."
  return `Sign-in failed: ${error.message}`
}

/** Only same-site paths: "//host" and "/\\host" would leave the site. */
function safeNext(value: string | null): string {
  return value && value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\") ? value : "/workspace"
}

export function LoginForm() {
  const router = useRouter()
  const next = safeNext(useSearchParams().get("next"))
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setFormError(null)

    const errors: FieldErrors = {}
    if (!email.trim()) errors.email = "Enter your email address."
    else if (!EMAIL_RE.test(email.trim())) errors.email = "Enter a valid email address, like name@office.com."
    if (!password) errors.password = "Enter your password."
    setFieldErrors(errors)
    if (errors.email || errors.password) return

    const supabase = getBrowserSupabase()
    if (!supabase) {
      setFormError(
        "Sign-in isn't set up on this machine: NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are missing from .env.local.",
      )
      return
    }

    setPending(true)
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      if (error) {
        setFormError(describeAuthError(error))
        setPending(false)
        return
      }
      router.replace(next)
    } catch {
      setFormError("Can't reach the sign-in service. Check your internet connection and try again.")
      setPending(false)
    }
  }

  return (
    <form noValidate onSubmit={onSubmit} className="mt-6 flex flex-col gap-5" aria-describedby={formError ? "login-error" : undefined}>
      {formError && (
        <div
          id="login-error"
          role="alert"
          className="flex gap-2.5 rounded-lg border border-danger/25 bg-danger-tint px-3 py-2.5 text-sm text-danger"
        >
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <p>{formError}</p>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          dir="ltr"
          autoComplete="username"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={fieldErrors.email ? true : undefined}
          aria-describedby={fieldErrors.email ? "email-error" : undefined}
          disabled={pending}
        />
        {fieldErrors.email && (
          <p id="email-error" className="text-sm text-danger">
            {fieldErrors.email}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          name="password"
          type="password"
          dir="ltr"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={fieldErrors.password ? true : undefined}
          aria-describedby={fieldErrors.password ? "password-error" : undefined}
          disabled={pending}
        />
        {fieldErrors.password && (
          <p id="password-error" className="text-sm text-danger">
            {fieldErrors.password}
          </p>
        )}
      </div>

      <Button type="submit" size="lg" disabled={pending} className="w-full">
        {pending && <LoaderCircle aria-hidden className="motion-safe:animate-spin" />}
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  )
}
