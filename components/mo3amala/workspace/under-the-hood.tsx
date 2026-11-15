"use client"

// "Under the hood" (right, 320px, muted): how Barry got to his verdict. A collapsible panel
// at 1280px and up (the choice is remembered per browser); a drawer below that.

import { useEffect, useState } from "react"
import { PanelRightClose, PanelRightOpen } from "lucide-react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { fixturesEnabled } from "@/lib/queries/fixture.ts"
import { getHood, type Hood } from "@/lib/queries/hood.ts"
import { useLive } from "../use-case-data"
import { ActivityTab, CostTab, SourcesTab, ThoughtTab } from "./hood-tabs"
import { useT } from "../i18n"
import { useSlidingIndicator } from "./motion"
import type { CaseData } from "./selected-case"

const STORAGE_KEY = "mo3amala.hood.open"
const EMPTY_HOOD: Hood = { runs: [], timeline: [], audit: [] }

/** Panel open/closed, remembered in localStorage (a per-viewer convenience; falls back to open). */
export function useHoodOpen(): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(true)
  useEffect(() => {
    let stored: string | null = null
    try {
      stored = window.localStorage.getItem(STORAGE_KEY)
    } catch {
      // Storage blocked (private window, previews): keep the default.
    }
    if (stored === "0") queueMicrotask(() => setOpen(false))
  }, [])
  const set = (next: boolean) => {
    setOpen(next)
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0")
    } catch {
      // Not remembered; still works for this visit.
    }
  }
  return [open, set]
}

function useHood(caseId: string, isFixture: boolean) {
  return useLive<Hood>(
    (sb) => getHood(sb, caseId),
    () => (fixturesEnabled() && isFixture ? EMPTY_HOOD : null),
    [
      { table: "runs", filter: `case_id=eq.${caseId}` },
      { table: "stage_results", filter: `case_id=eq.${caseId}` },
      { table: "audit_events", filter: `case_id=eq.${caseId}` },
    ],
    `hood-${caseId}`
  )
}

export interface HoodPanelProps {
  data: CaseData
  open: boolean
  onOpenChange: (open: boolean) => void
  drawerOpen: boolean
  onDrawerOpenChange: (open: boolean) => void
}

export function HoodPanel({ data, open, onOpenChange, drawerOpen, onDrawerOpenChange }: HoodPanelProps) {
  const hood = useHood(data.detail.id, Boolean(data.detail.isFixture))
  const { t } = useT()
  return (
    <>
      {/*
        One panel whose width animates between 320px and a 48px rail. The toggle sits at the same
        spot (top, by the divider) open or closed, so it never jumps. The content keeps its full
        width and fades, so nothing reflows while the panel slides.
      */}
      <aside
        aria-label={t.hood.title}
        className={cn(
          "relative hidden shrink-0 overflow-hidden border-s border-line bg-paper-deep transition-[width] duration-300 ease-out xl:flex",
          open ? "w-[320px]" : "w-12"
        )}
      >
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => onOpenChange(!open)}
          aria-expanded={open}
          aria-label={open ? t.hood.collapse : t.hood.open}
          className="absolute start-2 top-4 z-10"
        >
          {open ? <PanelRightClose aria-hidden className="rtl:-scale-x-100" /> : <PanelRightOpen aria-hidden className="rtl:-scale-x-100" />}
        </Button>
        <div
          inert={!open}
          className={cn(
            "flex w-[320px] shrink-0 flex-col transition-opacity ease-out",
            open ? "opacity-100 delay-100 duration-200" : "opacity-0 duration-150"
          )}
        >
          <div className="ps-12 pe-4 pt-4">
            <h2 className="text-sm leading-8 font-semibold text-ink">{t.hood.title}</h2>
            <p className="text-[12px] text-ink-muted">{t.hood.subtitle}</p>
          </div>
          <HoodTabs data={data} hood={hood.state} className="min-h-0 flex-1 px-4 pt-3 pb-4" />
        </div>
      </aside>

      <Sheet open={drawerOpen} onOpenChange={onDrawerOpenChange}>
        <SheetContent className="bg-paper sm:max-w-md xl:hidden">
          <SheetHeader>
            <SheetTitle>{t.hood.title}</SheetTitle>
            <SheetDescription>{t.hood.subtitle}</SheetDescription>
          </SheetHeader>
          <SheetBody>
            <HoodTabs data={data} hood={hood.state} />
          </SheetBody>
        </SheetContent>
      </Sheet>
    </>
  )
}

const TABS = ["thought", "sources", "activity", "cost"] as const

// The triggers' own underline is switched off; one bar slides to the active tab instead.
const TRIGGER = "text-[13px] border-transparent! focus-visible:text-ink"

function HoodTabs({ data, hood, className }: { data: CaseData; hood: ReturnType<typeof useHood>["state"]; className?: string }) {
  const { t, lang } = useT()
  const [tab, setTab] = useState<string>("thought")
  // The language changes the tabs' widths and order, so the underline re-measures on it too.
  const { container: containerRef, indicator: indicatorRef } = useSlidingIndicator<HTMLDivElement, HTMLSpanElement>('[role="tab"][data-state="active"]', "x", [tab, lang])
  return (
    <Tabs value={tab} onValueChange={setTab} className={className}>
      <div ref={containerRef} className="relative">
        <TabsList variant="line" className="w-full gap-3.5" aria-label={t.hood.title}>
          {TABS.map((value) => (
            <TabsTrigger key={value} value={value} className={TRIGGER}>
              {t.hood.tabs[value]}
            </TabsTrigger>
          ))}
        </TabsList>
        <span
          ref={indicatorRef}
          aria-hidden
          className="pointer-events-none absolute bottom-0 left-0 h-0.5 rounded-full bg-ink opacity-0 transition-[transform,width] duration-250 ease-out"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <TabsContent value="thought">
          <ThoughtTab run={data.run} hood={hood} />
        </TabsContent>
        <TabsContent value="sources">
          <SourcesTab brief={data.brief} documents={data.detail.documents} />
        </TabsContent>
        <TabsContent value="activity">
          <ActivityTab hood={hood} />
        </TabsContent>
        <TabsContent value="cost">
          <CostTab hood={hood} />
        </TabsContent>
      </div>
    </Tabs>
  )
}
