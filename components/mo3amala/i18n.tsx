"use client"

// Interface language for the workspace: English (default) or Arabic. Strings live in
// i18n-en.ts / i18n-ar.ts. What Barry and the documents say (issue titles, answers, names)
// stays in the language it was written in. Arabic sets <html lang="ar" dir="rtl">.
// Pages without the provider (e.g. /ask, /design) read the default context: English.

import { createContext, useContext, useEffect, useState, type ReactNode } from "react"
import { Languages } from "lucide-react"
import { cn } from "cn"
import { humanize } from "@/lib/queries/derive.ts"
import { ar } from "./i18n-ar"
import { en, type Dict } from "./i18n-en"

export type Lang = "en" | "ar"
export type { Dict }

const DICTS: Record<Lang, Dict> = { en, ar }
const STORAGE_KEY = "mo3amala.lang"

interface LangValue {
  lang: Lang
  t: Dict
  setLang: (lang: Lang) => void
  /** Dates in the interface language (Latin digits in both, as Lebanese offices write them). */
  when: (iso: string) => string
  /** A transaction type's name in the interface language, or as stored when we have no translation. */
  typeName: (name: string) => string
  /** A document kind ("death-record") in the interface language, or humanised. */
  docKind: (kind: string) => string
  /** An audit event type in the interface language, or humanised. */
  eventName: (key: string) => string
}

function formatWhen(iso: string, lang: Lang): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  return d.toLocaleString(lang === "ar" ? "ar-LB-u-nu-latn" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
}

function valueFor(lang: Lang, setLang: (lang: Lang) => void): LangValue {
  const t = DICTS[lang]
  return {
    lang,
    t,
    setLang,
    when: (iso) => formatWhen(iso, lang),
    typeName: (name) => t.typeNames[name] ?? name,
    docKind: (kind) => t.docKinds[kind] ?? humanize(kind),
    eventName: (key) => t.events[key] ?? humanize(key),
  }
}

const LangContext = createContext<LangValue>(valueFor("en", () => {}))

/** The interface language and its strings. English outside a LangProvider. */
export function useT(): LangValue {
  return useContext(LangContext)
}

/** Holds the chosen language (remembered per browser) and mirrors the page for Arabic. */
export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en")

  useEffect(() => {
    let stored: string | null = null
    try {
      stored = window.localStorage.getItem(STORAGE_KEY)
    } catch {
      // Storage blocked: stay in English.
    }
    if (stored === "ar") queueMicrotask(() => setLangState("ar"))
  }, [])

  useEffect(() => {
    const root = document.documentElement
    root.lang = lang
    root.dir = lang === "ar" ? "rtl" : "ltr"
    // Leaving the workspace returns the rest of the app to English, left to right.
    return () => {
      root.lang = "en"
      root.dir = "ltr"
    }
  }, [lang])

  const setLang = (next: Lang) => {
    setLangState(next)
    try {
      window.localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Not remembered; still applies for this visit.
    }
  }

  return <LangContext.Provider value={valueFor(lang, setLang)}>{children}</LangContext.Provider>
}

/** The top-bar switch: shows the other language's name in that language. */
export function LangToggle({ className }: { className?: string }) {
  const { lang, t, setLang } = useT()
  const next: Lang = lang === "en" ? "ar" : "en"
  return (
    <button
      type="button"
      onClick={() => setLang(next)}
      lang={next}
      aria-label={t.shell.switchLabel}
      className={cn(
        "inline-flex h-9 items-center gap-1.5 rounded-lg border border-paper/25 px-3 text-sm font-medium text-paper transition-colors duration-150 ease-out hover:border-paper/50 hover:bg-paper/10",
        className
      )}
    >
      <Languages aria-hidden className="size-4" />
      {t.shell.switchTo}
    </button>
  )
}
