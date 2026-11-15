"use client"

import type { ComponentProps } from "react"
import Link from "next/link"
import { FileText, Scale } from "lucide-react"
import { cn } from "cn"
import { useT } from "./i18n"

export type CitationKind = "document" | "article"

interface BaseProps {
  kind: CitationKind
  /** Document name or law/code name, e.g. "Sale agreement.pdf" or "Sample Code". */
  source: string
  /** Page or article locator, e.g. "p. 4" or "Art. 12". */
  locator: string
  className?: string
}

type AsLink = BaseProps & { href: string } & Omit<ComponentProps<typeof Link>, "href" | "className" | "children">
type AsButton = BaseProps & { href?: undefined } & Omit<ComponentProps<"button">, "className" | "children">

const chip =
  "inline-flex h-8 max-w-full items-center gap-1.5 rounded-md border border-ink/15 bg-surface ps-2 pe-2.5 text-sm text-ink transition-colors hover:border-ink/45 hover:bg-paper"

function ChipContent({ kind, source, locator }: Omit<BaseProps, "className">) {
  const { t } = useT()
  const Icon = kind === "document" ? FileText : Scale
  return (
    <>
      <Icon aria-hidden className="size-4 shrink-0 text-ink-muted" />
      <span className="sr-only">{kind === "document" ? t.citation.openDocument : t.citation.openArticle} </span>
      <span dir="auto" className="min-w-0 truncate">
        {kind === "article" ? (
          <>
            <span className="font-semibold">{locator}</span>
            <span className="text-ink-muted"> · {source}</span>
          </>
        ) : (
          <>
            <span className="font-medium">{source}</span>
            <span className="text-ink-muted"> · {locator}</span>
          </>
        )}
      </span>
    </>
  )
}

/** A clickable reference to a document page or a law article. Link if `href`, else button. */
export function CitationChip(props: AsLink | AsButton) {
  if (props.href !== undefined) {
    const { kind, source, locator, className, href, ...rest } = props
    return (
      <Link href={href} data-kind={kind} className={cn(chip, className)} {...rest}>
        <ChipContent kind={kind} source={source} locator={locator} />
      </Link>
    )
  }
  const { kind, source, locator, className, ...rest } = props
  return (
    <button type="button" data-kind={kind} className={cn(chip, className)} {...rest}>
      <ChipContent kind={kind} source={source} locator={locator} />
    </button>
  )
}
