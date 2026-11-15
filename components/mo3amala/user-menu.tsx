"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { FlaskConical, ListChecks, LogOut } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { getBrowserSupabase } from "@/app/_lib/supabase-browser"
import { useT } from "./i18n"
import { useApprovals } from "./use-approvals"

/** Live count of approvals waiting for a decision, across all cases. */
function PendingCount() {
  const { t } = useT()
  const { state } = useApprovals()
  const pending = state.status === "ready" ? state.data.filter((a) => a.status === "pending").length : 0
  if (pending === 0) return null
  return (
    <span className="ms-auto rounded-full bg-ink/[0.07] px-1.5 text-xs leading-5 font-semibold text-ink">
      {pending}
      <span className="sr-only"> {t.user.waiting}</span>
    </span>
  )
}

type Session = { state: "loading" } | { state: "signed-out" } | { state: "signed-in"; email: string }

function initials(email: string) {
  const name = email.split("@")[0] ?? ""
  const parts = name.split(/[._-]+/).filter(Boolean)
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?"
}

export function UserMenu() {
  const { t } = useT()
  const router = useRouter()
  const pathname = usePathname()
  // NEXT_PUBLIC_* values are inlined at build time, so server and client agree.
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  const [session, setSession] = useState<Session>(configured ? { state: "loading" } : { state: "signed-out" })

  useEffect(() => {
    const supabase = getBrowserSupabase()
    if (!supabase) return
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      const email = data.session?.user.email
      setSession(email ? { state: "signed-in", email } : { state: "signed-out" })
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      const email = s?.user.email
      setSession(email ? { state: "signed-in", email } : { state: "signed-out" })
    })
    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [])

  // Every page wears the AppShell, so this is the one place that sends signed-out visitors to
  // /login. The session lives in localStorage, which a server proxy cannot see. The FAKE
  // fixture demo and the public style guide stay open.
  const gated = configured && process.env.NEXT_PUBLIC_DEMO_FIXTURES !== "1" && pathname !== "/design"
  const signedOut = session.state === "signed-out"
  useEffect(() => {
    if (gated && signedOut) {
      const query = typeof window === "undefined" ? "" : window.location.search
      router.replace(`/login?next=${encodeURIComponent(pathname + query)}`)
    }
  }, [gated, signedOut, pathname, router])

  async function signOut() {
    await getBrowserSupabase()?.auth.signOut()
    router.replace("/login")
  }

  if (session.state === "loading") {
    return <div aria-hidden className="size-9 rounded-full bg-paper/10" />
  }

  if (session.state === "signed-out") {
    return (
      <Button asChild variant="outline" size="sm" className="border-paper/30 bg-transparent text-paper hover:border-paper/60 hover:bg-paper/10">
        <Link href="/login">{t.user.signIn}</Link>
      </Button>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="size-9 rounded-full p-1 text-paper hover:bg-paper/10 aria-expanded:bg-paper/10" aria-label={t.user.menu(session.email)}>
          <span
            aria-hidden
            className="flex size-7 items-center justify-center rounded-full bg-lawyer-tint text-[13px] font-semibold text-lawyer"
          >
            {initials(session.email)}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel className="truncate">{session.email}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/approvals">
            <ListChecks aria-hidden />
            {t.user.approvals}
            <PendingCount />
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/eval">
            <FlaskConical aria-hidden />
            {t.user.eval}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={signOut}>
          <LogOut aria-hidden />
          {t.user.signOut}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
