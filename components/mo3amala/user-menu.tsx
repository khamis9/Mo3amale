"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { LogOut, Palette } from "lucide-react"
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

type Session = { state: "loading" } | { state: "signed-out" } | { state: "signed-in"; email: string }

function initials(email: string) {
  const name = email.split("@")[0] ?? ""
  const parts = name.split(/[._-]+/).filter(Boolean)
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?"
}

export function UserMenu() {
  const router = useRouter()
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
        <Link href="/login">Sign in</Link>
      </Button>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-9 gap-2 rounded-full ps-1 pe-3 text-paper hover:bg-paper/10 aria-expanded:bg-paper/10" aria-label={`Account menu for ${session.email}`}>
          <span
            aria-hidden
            className="flex size-7 items-center justify-center rounded-full bg-lawyer-tint text-[13px] font-semibold text-lawyer"
          >
            {initials(session.email)}
          </span>
          <span className="hidden max-w-44 truncate text-sm font-medium md:inline">{session.email}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel className="truncate">{session.email}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/design">
            <Palette aria-hidden />
            Design system
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={signOut}>
          <LogOut aria-hidden />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
