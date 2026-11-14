"use client"

import { ExternalLink } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Sheet, SheetBody, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { splitAtCitedText } from "@/lib/queries/brief-rules.ts"
import type { BriefArticle, CitationRow } from "@/lib/queries/brief-types.ts"
import { UnverifiedNote } from "./unverified-note"

function formatDay(iso: string | null): string | null {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
}

/** Only http(s) links from the database become clickable. */
function safeUrl(url: string | null): string | null {
  return url && /^https?:\/\//i.test(url) ? url : null
}

/** Article text with the cited span marked, when the span is found in it. */
function Highlighted({ text, cited }: { text: string; cited: string | null }) {
  const parts = splitAtCitedText(text, cited)
  if (!parts) return <>{text}</>
  return (
    <>
      {parts[0]}
      <mark data-cited className="rounded-sm bg-warn-tint box-decoration-clone px-0.5 text-ink">
        {parts[1]}
      </mark>
      {parts[2]}
    </>
  )
}

export function articleLabel(article: BriefArticle | null): { source: string; locator: string } {
  return {
    source: article?.source?.title ?? article?.source_code ?? "Legal library",
    locator: article ? `Art. ${article.article_no}` : "Article",
  }
}

/** The law article behind a citation: Arabic first, translations below, then where the text came from. */
export function ArticleSheet({ citation, article, onClose }: { citation: CitationRow | null; article: BriefArticle | null; onClose: () => void }) {
  const { source, locator } = articleLabel(article)
  const cited = citation?.cited_text ?? null
  const src = article?.source ?? null
  const url = safeUrl(src?.source_url ?? null)
  const translations: { lang: string; label: string; text: string }[] = []
  if (article?.text_fr) translations.push({ lang: "fr", label: "French", text: article.text_fr })
  if (article?.text_en) translations.push({ lang: "en", label: "English", text: article.text_en })
  const sourceFacts = [
    ["Source", src?.title],
    ["Number", src?.number],
    ["Year", src?.year],
    ["Retrieved", formatDay(src?.retrieved_at ?? null)],
  ].filter((row): row is [string, string | number] => row[1] !== null && row[1] !== undefined && row[1] !== "")

  return (
    <Sheet open={citation !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="sm:max-w-xl">
        <SheetHeader>
          <SheetTitle dir="auto">
            {locator} · {source}
          </SheetTitle>
          <SheetDescription asChild>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Badge variant="lawyer">Law article</Badge>
              {citation && <Badge variant={citation.verified ? "ok" : "warn"}>{citation.verified ? "Citation verified" : "Citation not verified"}</Badge>}
            </div>
          </SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-6">
          {citation && !citation.verified && (
            <UnverifiedNote>I couldn&apos;t verify this citation against the article, please check it</UnverifiedNote>
          )}
          {!article ? (
            <p className="text-[15px] text-ink-muted">This article is not in the legal library, so its text cannot be shown.</p>
          ) : (
            <>
              {article.text_ar ? (
                <p dir="rtl" lang="ar" className="text-[17px] leading-8 text-ink">
                  <Highlighted text={article.text_ar} cited={cited} />
                </p>
              ) : (
                <p className="text-[15px] text-ink-muted">No Arabic text is stored for this article.</p>
              )}
              {translations.map((t) => (
                <section key={t.lang} aria-label={`${t.label} translation`} className="border-t border-line pt-4">
                  <h3 className="text-[13px] font-semibold text-ink-muted">{t.label} translation</h3>
                  <p dir="ltr" lang={t.lang} className="mt-1 text-[15px] leading-7 text-ink">
                    <Highlighted text={t.text} cited={cited} />
                  </p>
                </section>
              ))}
              <section aria-label="Source" className="rounded-lg bg-paper p-4">
                {sourceFacts.length === 0 ? (
                  <p className="text-sm text-ink-muted">No source details are stored for this article.</p>
                ) : (
                  <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
                    {sourceFacts.map(([label, value]) => (
                      <div key={label} className="contents">
                        <dt className="text-ink-muted">{label}</dt>
                        <dd dir="auto" className="text-ink">
                          {value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
                {url && (
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-lawyer underline underline-offset-2 hover:no-underline"
                  >
                    Open the source
                    <ExternalLink aria-hidden className="size-3.5" />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                )}
              </section>
            </>
          )}
        </SheetBody>
        <SheetFooter>
          <SheetClose asChild>
            <Button variant="outline">Close</Button>
          </SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
