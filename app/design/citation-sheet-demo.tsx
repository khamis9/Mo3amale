"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Sheet,
  SheetBody,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { CitationChip } from "@/components/mo3amala/citation-chip"

type Citation = { kind: "document" | "article"; source: string; locator: string; excerpt: string }

const SAMPLES: Citation[] = [
  { kind: "document", source: "Sale agreement.pdf", locator: "p. 4", excerpt: "The seller, Georges El Khoury, signs on 12 March 2026. (Sample excerpt.)" },
  { kind: "article", source: "Sample Code", locator: "Art. 12", excerpt: "A sample article used only to demonstrate citations. Not real law." },
  { kind: "document", source: "عقد البيع.pdf", locator: "ص ٤", excerpt: "يوقّع البائع جورج الخوري بتاريخ ١٢ آذار ٢٠٢٦. (مقتطف نموذجي)" },
  { kind: "article", source: "قانون نموذجي", locator: "المادة ١٢", excerpt: "مادة نموذجية لعرض الاستشهادات فقط. ليست نصاً قانونياً حقيقياً." },
]

/** Clicking a CitationChip opens the Sheet with the cited excerpt. */
export function CitationSheetDemo() {
  const [open, setOpen] = useState<Citation | null>(null)

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {SAMPLES.map((c) => (
          <CitationChip key={c.source + c.locator} kind={c.kind} source={c.source} locator={c.locator} onClick={() => setOpen(c)} />
        ))}
      </div>
      <Sheet open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent>
          <SheetHeader>
            <Badge variant={open?.kind === "article" ? "lawyer" : "neutral"} className="mb-2">
              {open?.kind === "article" ? "Law article" : "Document page"}
            </Badge>
            <SheetTitle dir="auto">
              {open?.kind === "article" ? `${open?.locator} · ${open?.source}` : `${open?.source} · ${open?.locator}`}
            </SheetTitle>
            <SheetDescription>Cited by Barry in a sample issue.</SheetDescription>
          </SheetHeader>
          <SheetBody>
            <blockquote dir="auto" className="border-s-2 border-line-strong ps-4 text-[15px] text-ink">
              {open?.excerpt}
            </blockquote>
          </SheetBody>
          <SheetFooter>
            <SheetClose asChild>
              <Button variant="outline">Close</Button>
            </SheetClose>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  )
}
