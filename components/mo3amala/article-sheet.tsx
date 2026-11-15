"use client"

import { ExternalLink } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Sheet, SheetBody, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { splitAtCitedText } from "@/lib/queries/brief-rules.ts"
import type { BriefArticle, CitationRow } from "@/lib/queries/brief-types.ts"
import { useT, type Dict } from "./i18n"
import { UnverifiedNote } from "./unverified-note"

function formatDay(iso: string | null, lang: string): string | null {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(lang === "ar" ? "ar-LB-u-nu-latn" : "en-GB", { day: "numeric", month: "short", year: "numeric" })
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

/** How a cited article is named on a chip and in its sheet, in the interface language. */
export function articleLabel(article: BriefArticle | null, t: Dict): { source: string; locator: string } {
  return {
    source: article?.source?.title ?? article?.source_code ?? t.article.library,
    locator: article ? t.article.art(article.article_no) : t.article.article,
  }
}

/** The law article behind a citation: Arabic first, translations below, then where the text came from. */
export function ArticleSheet({ citation, article, onClose }: { citation: CitationRow | null; article: BriefArticle | null; onClose: () => void }) {
  const { t, lang } = useT()
  const { source, locator } = articleLabel(article, t)
  const cited = citation?.cited_text ?? null
  const src = article?.source ?? null
  const url = safeUrl(src?.source_url ?? null)
  const translations: { lang: string; label: string; text: string }[] = []
  if (article?.text_fr) translations.push({ lang: "fr", label: t.article.french, text: article.text_fr })
  if (article?.text_en) translations.push({ lang: "en", label: t.article.english, text: article.text_en })
  const sourceFacts = [
    [t.article.source, src?.title],
    [t.article.number, src?.number],
    [t.article.year, src?.year],
    [t.article.retrieved, formatDay(src?.retrieved_at ?? null, lang)],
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
              <Badge variant="lawyer">{t.article.badge}</Badge>
              {citation && <Badge variant={citation.verified ? "ok" : "warn"}>{citation.verified ? t.citation.verified : t.citation.notVerified}</Badge>}
            </div>
          </SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-6">
          {citation && !citation.verified && (
            <UnverifiedNote>{t.citation.unverifiedArticle}</UnverifiedNote>
          )}
          {!article ? (
            <p className="text-[15px] text-ink-muted">{t.article.notInLibrary}</p>
          ) : (
            <>
              {article.text_ar ? (
                <p dir="rtl" lang="ar" className="text-[17px] leading-8 text-ink">
                  <Highlighted text={article.text_ar} cited={cited} />
                </p>
              ) : (
                <p className="text-[15px] text-ink-muted">{t.article.noArabic}</p>
              )}
              {translations.map((tr) => (
                <section key={tr.lang} aria-label={t.article.translation(tr.label)} className="border-t border-line pt-4">
                  <h3 className="text-[13px] font-semibold text-ink-muted">{t.article.translation(tr.label)}</h3>
                  <p dir="ltr" lang={tr.lang} className="mt-1 text-[15px] leading-7 text-ink">
                    <Highlighted text={tr.text} cited={cited} />
                  </p>
                </section>
              ))}
              <section aria-label={t.article.source} className="rounded-lg bg-paper p-4">
                {sourceFacts.length === 0 ? (
                  <p className="text-sm text-ink-muted">{t.article.noSource}</p>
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
                    {t.article.openSource}
                    <ExternalLink aria-hidden className="size-3.5 rtl:-scale-x-100" />
                    <span className="sr-only">{t.article.newTab}</span>
                  </a>
                )}
              </section>
            </>
          )}
        </SheetBody>
        <SheetFooter>
          <SheetClose asChild>
            <Button variant="outline">{t.common.close}</Button>
          </SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
